-- 99 ERP · 0004 Autorizaciones del administrador
--
-- Cuando alguien que no es administrador quiere cancelar una nota de venta, una orden de
-- surtido o una cotización, se crea una solicitud con un código de 6 dígitos. El código solo
-- lo ven los administradores (en su campana de avisos dentro de 99); se lo dictan a quien lo
-- pidió y con él se completa la cancelación. Nadie más puede leer los códigos.
--
-- Se corre una vez, después de 0003. Se puede volver a correr.

create table if not exists public.autorizaciones (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  accion text not null,          -- "Cancelar venta", "Cancelar orden", "Cancelar cotización"
  folio text not null,
  motivo text not null,
  solicitante_id uuid default auth.uid(),
  solicitante_nombre text not null,
  codigo text not null,
  intentos integer not null default 0,
  estado text not null default 'Pendiente' check (estado in ('Pendiente', 'Usada', 'Rechazada')),
  creado_en timestamptz not null default now(),
  resuelto_por text,
  resuelto_en timestamptz
);
create index if not exists autorizaciones_pendientes on public.autorizaciones (empresa_id, estado, creado_en);

-- Sin acceso directo a la tabla: todo pasa por las funciones de abajo
alter table public.autorizaciones enable row level security;
revoke all on public.autorizaciones from anon, authenticated;

-- Pedir autorización (cualquier colaborador activo de la empresa)
create or replace function public.solicitar_autorizacion(p_empresa uuid, p_accion text, p_folio text, p_motivo text, p_nombre text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not app.es_miembro(p_empresa) then raise exception 'Sin acceso a la empresa'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribe el motivo'; end if;
  insert into autorizaciones (empresa_id, accion, folio, motivo, solicitante_nombre, codigo)
  values (p_empresa, p_accion, p_folio, trim(p_motivo), coalesce(nullif(trim(p_nombre), ''), 'Colaborador'),
          lpad((floor(random() * 1000000))::int::text, 6, '0'))
  returning id into v_id;
  return v_id;
end;
$$;

-- Solicitudes pendientes de las últimas 24 horas, con su código (solo administradores)
create or replace function public.autorizaciones_pendientes(p_empresa uuid)
returns table (id uuid, accion text, folio text, motivo text, solicitante_nombre text, codigo text, creado_en timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not app.es_admin(p_empresa) then return; end if;
  return query
    select a.id, a.accion, a.folio, a.motivo, a.solicitante_nombre, a.codigo, a.creado_en
    from autorizaciones a
    where a.empresa_id = p_empresa and a.estado = 'Pendiente' and a.creado_en > now() - interval '24 hours'
    order by a.creado_en desc;
end;
$$;

-- Usar el código: lo valida quien pidió la autorización. 5 intentos fallidos la cancelan.
-- Regresa 'ok', 'incorrecto', 'rechazada' o 'vencida'.
create or replace function public.usar_autorizacion(p_id uuid, p_codigo text)
returns text language plpgsql security definer set search_path = public as $$
declare a autorizaciones;
begin
  select * into a from autorizaciones where id = p_id for update;
  if a.id is null or not app.es_miembro(a.empresa_id) then raise exception 'Solicitud no encontrada'; end if;
  if a.estado = 'Rechazada' then return 'rechazada'; end if;
  if a.estado <> 'Pendiente' or a.creado_en < now() - interval '24 hours' then return 'vencida'; end if;
  if a.codigo = trim(p_codigo) then
    update autorizaciones set estado = 'Usada', resuelto_en = now() where id = p_id;
    return 'ok';
  end if;
  update autorizaciones set intentos = intentos + 1,
    estado = case when intentos + 1 >= 5 then 'Rechazada' else estado end,
    resuelto_por = case when intentos + 1 >= 5 then 'Demasiados intentos' else resuelto_por end
  where id = p_id;
  return 'incorrecto';
end;
$$;

-- Rechazar una solicitud (solo administradores)
create or replace function public.rechazar_autorizacion(p_id uuid, p_nombre text)
returns void language plpgsql security definer set search_path = public as $$
declare v_empresa uuid;
begin
  select empresa_id into v_empresa from autorizaciones where id = p_id;
  if v_empresa is null or not app.es_admin(v_empresa) then raise exception 'Solo un administrador puede rechazar'; end if;
  update autorizaciones set estado = 'Rechazada', resuelto_por = p_nombre, resuelto_en = now()
  where id = p_id and estado = 'Pendiente';
end;
$$;

grant execute on function public.solicitar_autorizacion(uuid, text, text, text, text) to authenticated;
grant execute on function public.autorizaciones_pendientes(uuid) to authenticated;
grant execute on function public.usar_autorizacion(uuid, text) to authenticated;
grant execute on function public.rechazar_autorizacion(uuid, text) to authenticated;
