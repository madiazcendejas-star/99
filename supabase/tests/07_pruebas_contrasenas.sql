-- Pruebas de 0006 (contraseñas). Ejecutar en PostgreSQL local después de 00, 0001, 0005 y 0006,
-- y de 06_pruebas_plataforma.sql (usa sus empresas y usuarios).
\set ON_ERROR_STOP 0
\pset footer off
-- En local, auth.users no trae la columna de contraseña de Supabase: se agrega para la prueba
alter table auth.users add column if not exists encrypted_password text;
alter table auth.users add column if not exists updated_at timestamptz;
create extension if not exists pgcrypto with schema extensions;
update auth.users set encrypted_password = extensions.crypt('vieja123', extensions.gen_salt('bf')) where email = 'vendedor@ferre-uno.mx';

set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false);
select id as pepe from colaboradores where correo = 'vendedor@ferre-uno.mx' \gset
select id as laura from colaboradores where correo = 'duena@ferre-uno.mx' \gset
\echo '1) La administradora le pone contraseña nueva a Pepe (esperado sin error):'
select public.restablecer_contrasena(:'pepe', 'nueva1234');
\echo '2) Contraseña cambiada y marca para cambiarla al entrar (esperado t | t):'
reset role;
select (u.encrypted_password = extensions.crypt('nueva1234', u.encrypted_password)) as nueva_ok, c.cambiar_contrasena
from auth.users u join colaboradores c on c.user_id = u.id where u.email = 'vendedor@ferre-uno.mx';
set role authenticated;
\echo '3) Contraseña corta (esperado ERROR 8 caracteres):'
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false);
select public.restablecer_contrasena(:'pepe', '123');
\echo '4) Su propia contraseña por aquí (esperado ERROR desde tu perfil):'
select public.restablecer_contrasena(:'laura', 'otra12345');
\echo '5) Pepe (no administrador) intenta cambiar la de Laura (esperado ERROR solo el administrador):'
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false);
select public.restablecer_contrasena(:'laura', 'hackeo1234');
\echo '6) El administrador de otra empresa intenta cambiar la de Pepe (esperado ERROR solo el administrador):'
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false);
select public.restablecer_contrasena(:'pepe', 'hackeo1234');
\echo '7) Pepe cambia la suya y avisa: se quita la marca (esperado f):'
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false);
select public.contrasena_cambiada();
select cambiar_contrasena from colaboradores where correo = 'vendedor@ferre-uno.mx';
reset role;
