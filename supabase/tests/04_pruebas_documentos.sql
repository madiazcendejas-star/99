-- Pruebas de 0003 (documentos y folios). Correr después de 00, 0001, 0002, 0003 y 01_pruebas_rls.sql.
\set ON_ERROR_STOP 0
\pset footer off
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select id as aquaplus from empresas where nombre_comercial='Aquaplus' \gset
insert into documentos (empresa_id, coleccion, id, datos) values (:'aquaplus','ventas','V-170','{"id":"V-170","amount":250}');
insert into documentos (empresa_id, coleccion, id, datos) values (:'aquaplus','nomina','N-1','{"total":9000}');
insert into documentos (empresa_id, coleccion, id, datos) values (:'aquaplus','ventas','V-170','{"id":"V-170","amount":300}')
  on conflict (empresa_id, coleccion, id) do update set datos = excluded.datos, eliminado = excluded.eliminado;
\echo 'A) Venta guardada y actualizada (esperado 300, actualizado_por = Carlos):'
select datos->>'amount' monto, actualizado_por from documentos where id='V-170';
\echo 'B) Folio que no se repite: mínimo 169 y luego otro (esperado 170, 171):'
select public.reservar_folio(:'aquaplus','V-APP',169) a; select public.reservar_folio(:'aquaplus','V-APP',0) b;
-- Ana (vendedora) de la misma empresa
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
\echo 'C) Ana ve la venta y no ve la nómina (esperado ventas 1, nomina 0):'
select coleccion, count(*) from documentos group by coleccion order by 1;
\echo 'D) Ana intenta guardar nómina (esperado ERROR RLS):'
insert into documentos (empresa_id, coleccion, id, datos) values (:'aquaplus','nomina','N-2','{}');
\echo 'E) Ana no puede borrar documentos (esperado ERROR permiso):'
delete from documentos where id='V-170';
-- Usuario de otra empresa
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false);
\echo 'F) Otra empresa ve documentos de Aquaplus (esperado 0):'
select count(*) from documentos where empresa_id=:'aquaplus';
\echo 'G) Otra empresa intenta escribir en Aquaplus (esperado ERROR RLS):'
insert into documentos (empresa_id, coleccion, id, datos) values (:'aquaplus','ventas','X','{}');
\echo 'H) Otra empresa intenta reservar folio de Aquaplus (esperado ERROR Sin acceso):'
select public.reservar_folio(:'aquaplus','V',0);
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
insert into inventario_movimientos (id, empresa_id, producto_id, tipo, cantidad, referencia) select 'aaaaaaaa-0000-0000-0000-000000000001', :'aquaplus', id, 'Salida', -2, 'V-171' from productos where sku='TIN-1100' and empresa_id=:'aquaplus';
insert into inventario_movimientos (id, empresa_id, producto_id, tipo, cantidad, referencia) select 'aaaaaaaa-0000-0000-0000-000000000001', :'aquaplus', id, 'Salida', -2, 'V-171' from productos where sku='TIN-1100' and empresa_id=:'aquaplus';
\echo 'I) Mismo movimiento mandado dos veces descuenta una sola vez (esperado existencia 5, 1 movimiento):'
select existencia, (select count(*) from inventario_movimientos where referencia='V-171') movs from productos where sku='TIN-1100' and empresa_id=:'aquaplus';
reset role;
