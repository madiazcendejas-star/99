-- =====================================================================
-- 99 ERP · Contraseñas sin correos
--   1. El administrador pone una contraseña nueva a un colaborador de su empresa
--      (por ejemplo, si la olvidó). Se cierran sus sesiones abiertas y, al entrar,
--      el sistema le pide cambiarla por una suya.
--   2. El colaborador avisa que ya la cambió (se quita la marca).
-- Se puede correr más de una vez.
-- =====================================================================

alter table public.colaboradores add column if not exists cambiar_contrasena boolean not null default false;
grant select (cambiar_contrasena) on public.colaboradores to authenticated;

create or replace function public.restablecer_contrasena(p_colaborador uuid, p_contrasena text)
returns void language plpgsql security definer set search_path = public, extensions, auth as $$
declare c colaboradores;
begin
  if auth.uid() is null then raise exception 'Inicia sesión primero'; end if;
  select * into c from colaboradores where id = p_colaborador;
  if c.id is null or not app.es_admin(c.empresa_id) then
    raise exception 'Solo el administrador de la empresa puede restablecer contraseñas';
  end if;
  if c.user_id is null then
    raise exception 'Todavía no tiene usuario: que entre una vez con "¿Es tu primera vez? Crea tu contraseña" usando su correo';
  end if;
  if c.user_id = auth.uid() then
    raise exception 'Tu propia contraseña cámbiala desde tu perfil';
  end if;
  if length(coalesce(p_contrasena, '')) < 8 then
    raise exception 'La contraseña debe tener al menos 8 caracteres';
  end if;
  update auth.users
     set encrypted_password = crypt(p_contrasena, gen_salt('bf')),
         email_confirmed_at = coalesce(email_confirmed_at, now()),
         updated_at = now()
   where id = c.user_id;
  -- Cierra las sesiones que tenga abiertas en otros equipos
  if to_regclass('auth.refresh_tokens') is not null then
    execute 'delete from auth.refresh_tokens where user_id::text = $1' using c.user_id::text;
  end if;
  if to_regclass('auth.sessions') is not null then
    execute 'delete from auth.sessions where user_id = $1' using c.user_id;
  end if;
  update colaboradores set cambiar_contrasena = true where id = c.id;
end;
$$;
revoke execute on function public.restablecer_contrasena(uuid, text) from anon, public;
grant execute on function public.restablecer_contrasena(uuid, text) to authenticated;

create or replace function public.contrasena_cambiada()
returns void language sql security definer set search_path = public as $$
  update colaboradores set cambiar_contrasena = false where user_id = auth.uid();
$$;
revoke execute on function public.contrasena_cambiada() from anon, public;
grant execute on function public.contrasena_cambiada() to authenticated;
