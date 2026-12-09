-- Configuración segura de la tabla de sincronización de Control de Diezmos
-- Ejecutar en Supabase → SQL Editor. Mantiene RLS activado.

create table if not exists public.diezmos_data (
  user_id    uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  key        text        not null check (key in ('records','rates','settings')),
  data       jsonb       not null,
  version    bigint      not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

alter table public.diezmos_data enable row level security;

-- Hacer el script reutilizable sin errores por políticas ya existentes.
drop policy if exists "leer lo propio" on public.diezmos_data;
drop policy if exists "insertar lo propio" on public.diezmos_data;
drop policy if exists "editar lo propio" on public.diezmos_data;
drop policy if exists "borrar lo propio" on public.diezmos_data;

create policy "leer lo propio" on public.diezmos_data
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "insertar lo propio" on public.diezmos_data
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "editar lo propio" on public.diezmos_data
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "borrar lo propio" on public.diezmos_data
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Permisos SQL para la aplicación. RLS sigue limitando cada usuario a sus filas.
grant select, insert, update, delete on table public.diezmos_data to authenticated;

-- Solo necesario para la comprobación técnica de GitHub Actions.
-- No se crea ninguna política RLS para anon, por lo que no puede leer registros.
grant select on table public.diezmos_data to anon;

create or replace function public.diezmos_data_version()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists diezmos_data_version on public.diezmos_data;
create trigger diezmos_data_version
before update on public.diezmos_data
for each row execute function public.diezmos_data_version();
