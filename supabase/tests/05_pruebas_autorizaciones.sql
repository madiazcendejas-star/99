\set ON_ERROR_STOP 0
\pset footer off
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select id as aquaplus from empresas where nombre_comercial='Aquaplus' \gset
-- Ana (vendedora) pide autorización
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
select public.solicitar_autorizacion(:'aquaplus','Cancelar venta','V-0040','Cliente ya no lo quiere','Ana') as sol \gset
\echo 'A) Ana no puede leer la tabla (esperado ERROR permiso):'
select codigo from autorizaciones;
\echo 'B) Ana no ve códigos pendientes (esperado 0 filas):'
select count(*) from public.autorizaciones_pendientes(:'aquaplus');
-- Carlos (admin) ve el código
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select codigo from public.autorizaciones_pendientes(:'aquaplus') where id=:'sol' \gset
\echo 'C) Admin ve 1 pendiente con código de 6 dígitos:'
select count(*), max(length(codigo)) from public.autorizaciones_pendientes(:'aquaplus');
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
\echo 'D) Código incorrecto (esperado incorrecto), correcto (ok), reutilizar (vencida):'
select public.usar_autorizacion(:'sol','000000x'); select public.usar_autorizacion(:'sol', :'codigo'); select public.usar_autorizacion(:'sol', :'codigo');
-- Otra empresa
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false);
\echo 'E) Otra empresa intenta usar la solicitud (esperado ERROR):'
select public.usar_autorizacion(:'sol','123456');
-- Rechazo y 5 intentos
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
select public.solicitar_autorizacion(:'aquaplus','Cancelar orden','OS-0009','Duplicada','Ana') as sol2 \gset
\echo 'F) Ana intenta rechazar (esperado ERROR):'
select public.rechazar_autorizacion(:'sol2','Ana');
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select public.rechazar_autorizacion(:'sol2','Carlos');
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
\echo 'G) Tras rechazo (esperado rechazada):'
select public.usar_autorizacion(:'sol2','123456');
select public.solicitar_autorizacion(:'aquaplus','Cancelar cotización','C-0003','Error','Ana') as sol3 \gset
select public.usar_autorizacion(:'sol3','a'),public.usar_autorizacion(:'sol3','b'),public.usar_autorizacion(:'sol3','c'),public.usar_autorizacion(:'sol3','d'),public.usar_autorizacion(:'sol3','e');
\echo 'H) Después de 5 intentos (esperado rechazada):'
select public.usar_autorizacion(:'sol3','f');
reset role;
