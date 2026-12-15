-- Pruebas de la plataforma (0005). Ejecutar en PostgreSQL local después de
-- 00_simular_supabase.sql y de las migraciones 0001 a 0005. Cada paso indica el resultado esperado.
\set ON_ERROR_STOP 0
\pset footer off
insert into auth.users (id, email) values
  ('a1111111-1111-1111-1111-111111111111','duena@ferre-uno.mx'),
  ('b2222222-2222-2222-2222-222222222222','dueno@ferre-dos.mx'),
  ('c3333333-3333-3333-3333-333333333333','miguel@99erp.mx'),
  ('d4444444-4444-4444-4444-444444444444','vendedor@ferre-uno.mx');
insert into auth.users (id, email, email_confirmed_at) values ('e5555555-5555-5555-5555-555555555555','sinconfirmar@x.mx', null);
insert into app.duenos values ('c3333333-3333-3333-3333-333333333333');

set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false);
select public.registrar_empresa('Ferretería Uno','Laura Pérez','55 1111 2222','Toluca','{"giro":"Ferretería"}') as uno \gset
\echo '1) Empresa registrada en prueba de 14 días, vigente (esperado prueba | 14 | t):'
select (e->>'plan') plan, (e->>'dias_restantes') dias, (e->>'vigente') vigente from (select public.estado_empresa(:'uno') e) x;
\echo '2) Registrar una segunda empresa con el mismo usuario (esperado ERROR ya pertenece):'
select public.registrar_empresa('Otra de Laura','Laura');
\echo '3) Usuario sin correo confirmado (esperado ERROR confirma tu correo):'
select set_config('request.jwt.claim.sub','e5555555-5555-5555-5555-555555555555',false);
select public.registrar_empresa('Sin confirmar','X');

select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false);
select public.registrar_empresa('Ferretería Dos','Jorge') as dos \gset
insert into productos (empresa_id, sku, nombre) values (:'dos','DOS-1','Producto de Dos');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false);
insert into productos (empresa_id, sku, nombre) values (:'uno','UNO-1','Producto de Uno');
insert into documentos (empresa_id, coleccion, id, datos) values (:'uno','ventas','V-0001','{"total":100}');
\echo '4) Uno ve sus productos y no los de Dos (esperado 1 | 0):'
select (select count(*) from productos where empresa_id=:'uno') propios, (select count(*) from productos where empresa_id=:'dos') ajenos;
\echo '5) Uno intenta escribir en Dos (esperado ERROR RLS):'
insert into productos (empresa_id, sku, nombre) values (:'dos','HACK','x');
\echo '6) La administradora intenta alargar su prueba o cambiar su plan (esperado ERROR solo los cambia 99 ERP):'
update empresas set prueba_hasta = now() + interval '1 year' where id = :'uno';
update empresas set plan = 'empresarial' where id = :'uno';
\echo '7) Pero sí puede editar los datos de su empresa (esperado UPDATE 1):'
update empresas set rfc = 'FUN200101AB1' where id = :'uno';
\echo '8) Un cliente no puede abrir el panel del dueño (esperado ERROR solo el dueño):'
select count(*) from public.plataforma_empresas();

-- Vence la prueba de Uno (como si pasaran los 14 días)
reset role;
select set_config('request.jwt.claim.sub','',false);
update empresas set prueba_hasta = now() - interval '1 day' where id = :'uno';
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false);
\echo '9) Prueba vencida: no vigente, con motivo (esperado f | Terminó tu prueba gratis):'
select (e->>'vigente') vigente, (e->>'motivo') motivo from (select public.estado_empresa(:'uno') e) x;
\echo '10) Vencida: sigue viendo sus datos (esperado 1 | 1):'
select (select count(*) from productos where empresa_id=:'uno') productos, (select count(*) from documentos where empresa_id=:'uno') documentos;
\echo '11) Vencida: no puede agregar productos ni documentos (esperado 2 ERROR RLS):'
insert into productos (empresa_id, sku, nombre) values (:'uno','UNO-2','Nuevo');
insert into documentos (empresa_id, coleccion, id, datos) values (:'uno','ventas','V-0002','{}');
\echo '12) Vencida: no puede cambiar lo que ya existe (esperado UPDATE 0):'
update productos set nombre = 'Cambiado' where empresa_id = :'uno';
\echo '13) Dos no se ve afectado (esperado INSERT 0 1):'
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false);
insert into productos (empresa_id, sku, nombre) values (:'dos','DOS-2','Otro de Dos');

-- El dueño de la plataforma
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false);
\echo '14) El dueño ve las dos empresas con su administrador y uso (esperado 2 filas):'
select nombre, plan, admin_correo, usuarios, productos, documentos_30d from public.plataforma_empresas() order by nombre;
\echo '15) El dueño no ve los datos de los clientes directamente (esperado 0):'
select count(*) from productos;
\echo '16) El dueño activa el plan Básico de Uno con una nota (esperado basico | t):'
select public.plataforma_actualizar_empresa(:'uno', 'basico', null, null, null, 'Pagó diciembre por transferencia');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false);
select (e->>'plan') plan, (e->>'vigente') vigente from (select public.estado_empresa(:'uno') e) x;
\echo '17) Con plan activo ya puede volver a escribir (esperado INSERT 0 1):'
insert into productos (empresa_id, sku, nombre) values (:'uno','UNO-3','Ya pagó');
\echo '18) El cliente no puede leer las notas internas (esperado ERROR permiso):'
select * from app.notas_empresa;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false);
\echo '19) El dueño suspende a Dos (esperado f | Falta de pago):'
select public.plataforma_actualizar_empresa(:'dos', null, null, false, 'Falta de pago');
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false);
select (e->>'vigente') vigente, (e->>'motivo') motivo from (select public.estado_empresa(:'dos') e) x;
\echo '20) Un colaborador que la administradora da de alta entra a su empresa (esperado 1):'
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false);
insert into colaboradores (empresa_id, nombre, correo, rol_id) select :'uno', 'Pepe Vendedor', 'vendedor@ferre-uno.mx', id from roles where empresa_id=:'uno' and nombre='Vendedor';
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false);
select public.reclamar_acceso();
\echo '21) Ese colaborador ya no puede registrar otra empresa propia (esperado ERROR ya pertenece):'
select public.registrar_empresa('La de Pepe','Pepe');
reset role;
