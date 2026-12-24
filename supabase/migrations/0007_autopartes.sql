-- 0007 · Refaccionarias (autopartes)
-- Cada pieza puede guardar a qué vehículos le queda, sus números equivalentes y su garantía.
-- Es una sola columna opcional: las empresas que no son refaccionaria no la usan.
-- Se puede correr más de una vez sin problema.

alter table public.productos add column if not exists autoparte jsonb;

comment on column public.productos.autoparte is
  'Refaccionarias: {"aplicaciones":[{"marca","modelo","desde","hasta","motor"}],"equivalencias":[...],"garantiaDias":90,"garantiaKm":10000}';

-- Búsqueda por vehículo en catálogos grandes
create index if not exists productos_autoparte_idx on public.productos using gin (autoparte jsonb_path_ops);
