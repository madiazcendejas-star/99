-- 99 ERP · 0003 Operación diaria en modo conectado
--
-- Ventas, cobros, caja, cotizaciones, órdenes de surtido, rutas, compras,
-- devoluciones, apartados, pedidos especiales, monedero, bancos y nómina se
-- guardan como documentos (uno por registro, con la misma forma que usa la app).
-- Los datos migrados del sistema anterior siguen en sus tablas; cuando un
-- registro migrado cambia, su versión nueva se guarda aquí y tiene prioridad.
--
-- Se corre una sola vez, después de 0001 y 0002. Se puede volver a correr.

create table if not exists public.documentos (
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  coleccion text not null,
  id text not null,
  datos jsonb not null,
  eliminado boolean not null default false,
  actualizado_en timestamptz not null default clock_timestamp(),
  actualizado_por uuid default auth.uid(),
  primary key (empresa_id, coleccion, id)
);
create index if not exists documentos_cambios on public.documentos (empresa_id, actualizado_en);

-- La hora de cambio la pone la base (no el reloj de cada equipo)
create or replace function app.marcar_documento()
returns trigger language plpgsql as $$
begin
  new.actualizado_en := clock_timestamp();
  new.actualizado_por := auth.uid();
  return new;
end;
$$;
drop trigger if exists marcar on public.documentos;
create trigger marcar before insert or update on public.documentos
for each row execute function app.marcar_documento();

drop trigger if exists bitacora on public.documentos;
create trigger bitacora after update on public.documentos
for each row execute function app.registrar_bitacora();

alter table public.documentos enable row level security;
drop policy if exists miembros on public.documentos;
drop policy if exists leer on public.documentos;
drop policy if exists escribir on public.documentos;
drop policy if exists cambiar on public.documentos;
-- Nómina y anticipos solo los ve y cambia un administrador
create policy leer on public.documentos for select to authenticated
  using (app.es_miembro(empresa_id) and (coleccion not in ('nomina', 'anticipos') or app.es_admin(empresa_id)));
create policy escribir on public.documentos for insert to authenticated
  with check (app.es_miembro(empresa_id) and (coleccion not in ('nomina', 'anticipos') or app.es_admin(empresa_id)));
create policy cambiar on public.documentos for update to authenticated
  using (app.es_miembro(empresa_id) and (coleccion not in ('nomina', 'anticipos') or app.es_admin(empresa_id)))
  with check (app.es_miembro(empresa_id) and (coleccion not in ('nomina', 'anticipos') or app.es_admin(empresa_id)));
-- No se borran: se marcan como eliminados
grant select, insert, update on public.documentos to authenticated;

-- Folio consecutivo que no se repite entre cajas o equipos.
-- p_minimo: el folio más alto que ya conoce el equipo (por si hay folios
-- migrados que la tabla de folios todavía no tiene).
create or replace function public.reservar_folio(p_empresa uuid, p_serie text, p_minimo integer default 0)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not app.es_miembro(p_empresa) then raise exception 'Sin acceso a la empresa'; end if;
  insert into folios (empresa_id, serie, ultimo) values (p_empresa, p_serie, greatest(coalesce(p_minimo, 0), 0) + 1)
  on conflict (empresa_id, serie) do update set ultimo = greatest(folios.ultimo, coalesce(p_minimo, 0)) + 1
  returning ultimo into n;
  return n;
end;
$$;
grant execute on function public.reservar_folio(uuid, text, integer) to authenticated;

-- Kardex: si un equipo sin internet manda otra vez el mismo movimiento (mismo id),
-- no se vuelve a mover la existencia.
create or replace function app.aplicar_movimiento()
returns trigger language plpgsql as $$
declare actual numeric;
begin
  if exists (select 1 from inventario_movimientos where id = new.id) then
    return null;
  end if;
  if new.afecta_apartado then
    update productos set apartado = greatest(0, apartado + new.cantidad), actualizado_en = now()
    where id = new.producto_id and empresa_id = new.empresa_id
    returning existencia into actual;
    new.existencia_anterior := actual;
    new.existencia_nueva := actual;
  else
    select existencia into actual from productos
    where id = new.producto_id and empresa_id = new.empresa_id for update;
    if actual is null then raise exception 'El producto no pertenece a la empresa'; end if;
    new.existencia_anterior := actual;
    new.existencia_nueva := actual + new.cantidad;
    update productos set existencia = new.existencia_nueva, actualizado_en = now() where id = new.producto_id;
  end if;
  return new;
end;
$$;
