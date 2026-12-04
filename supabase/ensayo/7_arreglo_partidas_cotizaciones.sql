-- 99 ERP · Arreglo: partidas de cotizaciones del sistema anterior
-- La migración tomaba "partidas" aunque viniera vacía y dejaba fuera "items".
-- Solo agrega partidas a las cotizaciones que no tienen ninguna. Se puede correr más de una vez.
do $$
declare e uuid; n int;
begin
  select id into e from empresas where politicas->>'origen' = 'aquaplus-erp' limit 1;
  if e is null then raise exception 'No encontré la empresa migrada'; end if;

  with fuente as (
    select q.id,
      case
        when jsonb_typeof(q.partidas) = 'array' and jsonb_array_length(q.partidas) > 0 then q.partidas
        when jsonb_typeof(q.items) = 'array' and jsonb_array_length(q.items) > 0 then q.items
        when jsonb_typeof(q.partidas) = 'string' and left(q.partidas #>> '{}', 1) = '[' then (q.partidas #>> '{}')::jsonb
        when jsonb_typeof(q.items) = 'string' and left(q.items #>> '{}', 1) = '[' then (q.items #>> '{}')::jsonb
        else '[]'::jsonb
      end as arr
    from legado.cotizaciones q
    join cotizaciones c on c.id = q.id and c.empresa_id = e
    where not exists (select 1 from cotizacion_partidas p where p.cotizacion_id = q.id)
  )
  insert into cotizacion_partidas (empresa_id, cotizacion_id, producto_id, sku, nombre, cantidad, unidad, precio_unitario, descuento, importe)
  select e, f.id,
         (select p.id from productos p where p.empresa_id = e and p.id = migracion.uuid_o_nulo(coalesce(i ->> 'producto_id', i ->> 'id'))),
         i ->> 'sku', coalesce(i ->> 'nombre', i ->> 'descripcion', 'Partida'), coalesce(migracion.num(i, 'cantidad'), 1),
         coalesce(i ->> 'unidad_medida', i ->> 'unidad'),
         coalesce(migracion.num(i, 'precio_unitario', 'precioVenta', 'precio'), 0),
         case when coalesce(migracion.num(i, 'valorDescPartida'), 0) > 0
              then jsonb_build_object('type', case when i ->> 'tipoDescPartida' = 'porcentaje' then '%' else '$' end, 'value', migracion.num(i, 'valorDescPartida')) end,
         coalesce(migracion.num(i, 'subtotal', 'importe'),
                  coalesce(migracion.num(i, 'cantidad'), 1) * coalesce(migracion.num(i, 'precio_unitario', 'precioVenta', 'precio'), 0))
  from fuente f
  cross join lateral jsonb_array_elements(f.arr) i
  where jsonb_typeof(i) = 'object';
  get diagnostics n = row_count;
  raise notice 'Partidas agregadas: %', n;
end $$;

-- Resultado
select count(*) as cotizaciones,
       count(*) filter (where exists (select 1 from cotizacion_partidas p where p.cotizacion_id = c.id)) as con_partidas,
       count(*) filter (where not exists (select 1 from cotizacion_partidas p where p.cotizacion_id = c.id)) as sin_partidas,
       (select count(*) from cotizacion_partidas) as partidas_totales
from cotizaciones c;
