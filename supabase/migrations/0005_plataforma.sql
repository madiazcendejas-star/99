-- =====================================================================
-- 99 ERP · Plataforma para vender a nuevas empresas
--   1. Registro con prueba gratis: una persona crea su cuenta y su empresa
--      (14 días de prueba). Cada usuario puede crear una sola empresa.
--   2. Estado de la empresa (plan, días de prueba, suspendida). Una empresa
--      vencida o suspendida puede consultar y exportar, pero no registrar cambios.
--   3. Panel del dueño de la plataforma: ve todas las empresas (solo su ficha
--      y cuánto usan, nunca sus datos) y les cambia plan, prueba o estado.
-- Se puede correr más de una vez. No cambia nada para empresas que ya operan:
-- una empresa sin fecha de prueba nunca vence.
--
-- Para nombrar al dueño de la plataforma (una sola vez, en el SQL Editor):
--   insert into app.duenos (user_id) select id from auth.users where email = 'tu@correo.com';
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Dueño de la plataforma y datos de la suscripción en cada empresa
-- ---------------------------------------------------------------------
create table if not exists app.duenos (user_id uuid primary key references auth.users(id) on delete cascade);
revoke all on app.duenos from public, anon, authenticated;

create or replace function app.es_dueno()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from app.duenos d where d.user_id = auth.uid());
$$;

alter table public.empresas add column if not exists prueba_hasta timestamptz;
alter table public.empresas add column if not exists suspendida_motivo text;
alter table public.empresas add column if not exists ultimo_acceso timestamptz;
alter table public.empresas add column if not exists origen text not null default 'alta manual';
alter table public.empresas add column if not exists creada_por uuid references auth.users(id) on delete set null;
-- Lo que la persona contó al registrarse (giro, sucursales, cómo nos conoció…)
alter table public.empresas add column if not exists registro jsonb not null default '{}'::jsonb;
-- Notas internas del dueño de la plataforma: en una tabla aparte que el cliente no puede leer
create table if not exists app.notas_empresa (
  empresa_id uuid primary key references public.empresas(id) on delete cascade,
  notas text,
  actualizado_en timestamptz not null default now()
);
revoke all on app.notas_empresa from public, anon, authenticated;

-- Planes posibles (precio al mes + IVA): plan99 $99, basico $349, profesional $790, empresarial $1,490.
-- "piloto" y "cortesia" no pagan; "prueba" vence en prueba_hasta.
alter table public.empresas drop constraint if exists empresas_plan_valido;
alter table public.empresas add constraint empresas_plan_valido
  check (plan in ('prueba', 'plan99', 'basico', 'profesional', 'empresarial', 'piloto', 'cortesia'));

-- El administrador edita los datos de su empresa, pero no su plan, prueba o estado:
-- eso solo lo cambia el dueño de la plataforma (o el SQL Editor, donde no hay usuario de la app).
create or replace function app.proteger_suscripcion()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not app.es_dueno() and (
       new.plan is distinct from old.plan or new.prueba_hasta is distinct from old.prueba_hasta
       or new.activa is distinct from old.activa or new.suspendida_motivo is distinct from old.suspendida_motivo
       or new.origen is distinct from old.origen or new.creada_por is distinct from old.creada_por) then
    raise exception 'El plan y el estado de la cuenta solo los cambia 99 ERP';
  end if;
  return new;
end;
$$;
drop trigger if exists proteger_suscripcion on public.empresas;
create trigger proteger_suscripcion before update on public.empresas
for each row execute function app.proteger_suscripcion();

-- ---------------------------------------------------------------------
-- 2. ¿La empresa puede registrar cambios?
-- ---------------------------------------------------------------------
create or replace function app.empresa_vigente(p_empresa uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select e.activa and (e.plan <> 'prueba' or e.prueba_hasta is null or e.prueba_hasta > now())
    from empresas e where e.id = p_empresa
  ), false);
$$;

create or replace function app.puede_escribir(p_empresa uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select app.es_miembro(p_empresa) and app.empresa_vigente(p_empresa);
$$;
grant execute on function app.empresa_vigente(uuid), app.puede_escribir(uuid) to authenticated;

-- Las tablas de operación: leer siempre (para consultar y exportar); escribir solo si está vigente
do $$
declare t text;
begin
  foreach t in array array[
    'categorias', 'listas_precio', 'proveedores', 'productos', 'producto_precios', 'kits', 'kit_componentes',
    'clientes', 'monedero_movimientos', 'cotizaciones', 'cotizacion_partidas',
    'caja_sesiones', 'ventas', 'venta_partidas', 'venta_pagos', 'caja_movimientos', 'rutas', 'ruta_paradas',
    'ordenes_surtido', 'compras', 'compra_partidas', 'pagos_proveedor', 'devoluciones', 'cuentas_bancarias',
    'terminales', 'movimientos_bancarios', 'prospectos', 'folios'
  ] loop
    execute format('drop policy if exists miembros on public.%I', t);
    execute format('drop policy if exists leer on public.%I', t);
    execute format('drop policy if exists agregar on public.%I', t);
    execute format('drop policy if exists cambiar on public.%I', t);
    execute format('drop policy if exists borrar on public.%I', t);
    execute format('create policy leer on public.%I for select to authenticated using (app.es_miembro(empresa_id))', t);
    execute format('create policy agregar on public.%I for insert to authenticated with check (app.puede_escribir(empresa_id))', t);
    execute format('create policy cambiar on public.%I for update to authenticated using (app.puede_escribir(empresa_id)) with check (app.puede_escribir(empresa_id))', t);
    execute format('create policy borrar on public.%I for delete to authenticated using (app.puede_escribir(empresa_id))', t);
  end loop;
end $$;
-- El formulario de la página web sigue pudiendo registrar prospectos sin sesión
drop policy if exists formulario_web on public.prospectos;
create policy formulario_web on public.prospectos for insert to anon with check (true);

-- Kardex: solo se agregan movimientos, y solo si la empresa está vigente
drop policy if exists agregar on public.inventario_movimientos;
create policy agregar on public.inventario_movimientos for insert to authenticated with check (app.puede_escribir(empresa_id));

-- Documentos (ventas, caja, rutas, chat…): igual que 0003, más la vigencia al escribir
do $$ begin
  if to_regclass('public.documentos') is not null then
    drop policy if exists escribir on public.documentos;
    drop policy if exists cambiar on public.documentos;
    create policy escribir on public.documentos for insert to authenticated
      with check (app.puede_escribir(empresa_id) and (coleccion not in ('nomina', 'anticipos') or app.es_admin(empresa_id)));
    create policy cambiar on public.documentos for update to authenticated
      using (app.puede_escribir(empresa_id) and (coleccion not in ('nomina', 'anticipos') or app.es_admin(empresa_id)))
      with check (app.puede_escribir(empresa_id) and (coleccion not in ('nomina', 'anticipos') or app.es_admin(empresa_id)));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 3. Registro con prueba gratis
-- ---------------------------------------------------------------------
create or replace function public.registrar_empresa(
  p_nombre text, p_nombre_admin text, p_telefono text default null, p_ciudad text default null,
  p_registro jsonb default '{}'::jsonb, p_dias_prueba integer default 14
) returns uuid language plpgsql security definer set search_path = public as $$
declare e uuid; admin_rol uuid; correo text; confirmado timestamptz;
begin
  if auth.uid() is null then raise exception 'Inicia sesión para crear tu empresa'; end if;
  if coalesce(btrim(p_nombre), '') = '' or coalesce(btrim(p_nombre_admin), '') = '' then
    raise exception 'Escribe el nombre de tu negocio y tu nombre';
  end if;
  select u.email, u.email_confirmed_at into correo, confirmado from auth.users u where u.id = auth.uid();
  if confirmado is null then raise exception 'Confirma tu correo antes de crear tu empresa'; end if;
  -- Una empresa por persona (el dueño de la plataforma puede crear las que necesite)
  if not app.es_dueno() and (
       exists (select 1 from colaboradores c where c.user_id = auth.uid() and c.estado = 'Activo')
       or exists (select 1 from empresas x where x.creada_por = auth.uid())) then
    raise exception 'Tu usuario ya pertenece a una empresa';
  end if;
  insert into empresas (nombre_comercial, telefono, ciudad, correo, plan, prueba_hasta, origen, creada_por, registro, politicas)
  values (btrim(p_nombre), nullif(btrim(p_telefono), ''), nullif(btrim(p_ciudad), ''), correo, 'prueba',
          now() + make_interval(days => least(greatest(coalesce(p_dias_prueba, 14), 1), 30)),
          'registro', auth.uid(), coalesce(p_registro, '{}'::jsonb), jsonb_build_object('alta', now()))
  returning id into e;
  admin_rol := app.preparar_empresa(e);
  insert into colaboradores (empresa_id, user_id, nombre, puesto, area, rol_id, correo, telefono)
  values (e, auth.uid(), btrim(p_nombre_admin), 'Administrador', 'Administración', admin_rol, correo, nullif(btrim(p_telefono), ''));
  return e;
end;
$$;
revoke execute on function public.registrar_empresa(text, text, text, text, jsonb, integer) from anon, public;
grant execute on function public.registrar_empresa(text, text, text, text, jsonb, integer) to authenticated;

-- La función anterior de 0001 queda con la misma regla de una empresa por persona
create or replace function public.crear_empresa(p_nombre text, p_nombre_admin text)
returns uuid language plpgsql security definer set search_path = public as $$
declare e uuid; admin_rol uuid;
begin
  if auth.uid() is null then raise exception 'Inicia sesión para crear una empresa'; end if;
  if not app.es_dueno() and (
       exists (select 1 from colaboradores c where c.user_id = auth.uid() and c.estado = 'Activo')
       or exists (select 1 from empresas x where x.creada_por = auth.uid())) then
    raise exception 'Tu usuario ya pertenece a una empresa';
  end if;
  insert into empresas (nombre_comercial, creada_por, origen) values (p_nombre, auth.uid(), 'registro') returning id into e;
  admin_rol := app.preparar_empresa(e);
  insert into colaboradores (empresa_id, user_id, nombre, puesto, area, rol_id, correo)
  select e, auth.uid(), p_nombre_admin, 'Administrador', 'Administración', admin_rol, u.email
  from auth.users u where u.id = auth.uid();
  return e;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Estado de la empresa (lo consulta la app al entrar; anota el último acceso)
-- ---------------------------------------------------------------------
create or replace function public.estado_empresa(p_empresa uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e empresas; r jsonb;
begin
  if not app.es_miembro(p_empresa) then raise exception 'Sin acceso a esa empresa'; end if;
  update empresas set ultimo_acceso = now()
  where id = p_empresa and (ultimo_acceso is null or ultimo_acceso < now() - interval '10 minutes');
  select * into e from empresas where id = p_empresa;
  r := jsonb_build_object(
    'plan', e.plan,
    'activa', e.activa,
    'prueba_hasta', e.prueba_hasta,
    'dias_restantes', case when e.plan = 'prueba' and e.prueba_hasta is not null
                           then greatest(0, ceil(extract(epoch from (e.prueba_hasta - now())) / 86400))::int end,
    'vigente', app.empresa_vigente(p_empresa),
    'motivo', case when not e.activa then coalesce(e.suspendida_motivo, 'Cuenta suspendida')
                   when e.plan = 'prueba' and e.prueba_hasta is not null and e.prueba_hasta <= now() then 'Terminó tu prueba gratis' end,
    'origen', e.origen,
    'es_dueno', app.es_dueno()
  );
  return r;
end;
$$;
revoke execute on function public.estado_empresa(uuid) from anon, public;
grant execute on function public.estado_empresa(uuid) to authenticated;

-- ¿El usuario que entra es el dueño de la plataforma? (aunque no tenga empresa)
create or replace function public.soy_dueno_plataforma()
returns boolean language sql stable security definer set search_path = public as $$ select app.es_dueno(); $$;
revoke execute on function public.soy_dueno_plataforma() from anon, public;
grant execute on function public.soy_dueno_plataforma() to authenticated;

-- ---------------------------------------------------------------------
-- 5. Panel del dueño de la plataforma
-- ---------------------------------------------------------------------
create or replace function public.plataforma_empresas()
returns table (
  id uuid, nombre text, plan text, activa boolean, prueba_hasta timestamptz, suspendida_motivo text,
  creado_en timestamptz, ultimo_acceso timestamptz, origen text, ciudad text, telefono text, correo text,
  registro jsonb, notas text, admin_nombre text, admin_correo text,
  usuarios bigint, productos bigint, clientes bigint, documentos_30d bigint, ultimo_movimiento timestamptz
) language plpgsql stable security definer set search_path = public as $$
begin
  if not app.es_dueno() then raise exception 'Solo el dueño de la plataforma'; end if;
  return query
  select e.id, e.nombre_comercial, e.plan, e.activa, e.prueba_hasta, e.suspendida_motivo,
         e.creado_en, e.ultimo_acceso, e.origen, e.ciudad, e.telefono, e.correo, e.registro,
         (select n.notas from app.notas_empresa n where n.empresa_id = e.id),
         (select c.nombre from colaboradores c join roles r on r.id = c.rol_id
           where c.empresa_id = e.id and r.nombre = 'Administrador' and c.estado = 'Activo' order by c.creado_en limit 1),
         (select c.correo from colaboradores c join roles r on r.id = c.rol_id
           where c.empresa_id = e.id and r.nombre = 'Administrador' and c.estado = 'Activo' order by c.creado_en limit 1),
         (select count(*) from colaboradores c where c.empresa_id = e.id and c.user_id is not null and c.estado = 'Activo'),
         (select count(*) from productos p where p.empresa_id = e.id),
         (select count(*) from clientes c where c.empresa_id = e.id),
         case when to_regclass('public.documentos') is null then 0::bigint
              else (select count(*) from documentos d where d.empresa_id = e.id and d.actualizado_en > now() - interval '30 days') end,
         case when to_regclass('public.documentos') is null then null
              else (select max(d.actualizado_en) from documentos d where d.empresa_id = e.id) end
  from empresas e
  order by e.creado_en desc;
end;
$$;
revoke execute on function public.plataforma_empresas() from anon, public;
grant execute on function public.plataforma_empresas() to authenticated;

create or replace function public.plataforma_actualizar_empresa(
  p_empresa uuid, p_plan text default null, p_prueba_hasta timestamptz default null,
  p_activa boolean default null, p_motivo text default null, p_notas text default null
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.es_dueno() then raise exception 'Solo el dueño de la plataforma'; end if;
  update empresas set
    plan = coalesce(p_plan, plan),
    prueba_hasta = coalesce(p_prueba_hasta, prueba_hasta),
    activa = coalesce(p_activa, activa),
    suspendida_motivo = case when p_activa is true then null when p_activa is false then coalesce(p_motivo, suspendida_motivo) else suspendida_motivo end
  where id = p_empresa;
  if not found then raise exception 'No existe esa empresa'; end if;
  if p_notas is not null then
    insert into app.notas_empresa (empresa_id, notas) values (p_empresa, p_notas)
    on conflict (empresa_id) do update set notas = excluded.notas, actualizado_en = now();
  end if;
end;
$$;
revoke execute on function public.plataforma_actualizar_empresa(uuid, text, timestamptz, boolean, text, text) from anon, public;
grant execute on function public.plataforma_actualizar_empresa(uuid, text, timestamptz, boolean, text, text) to authenticated;
