-- Pega TODO este archivo en Supabase → SQL Editor → New query → Run

create table if not exists public.diezmos_data (
  user_id    uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  key        text        not null check (key in ('records','rates','settings')),
  data       jsonb       not null,
  version    bigint      not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- Seguridad: cada usuario solo puede ver y modificar SUS filas
alter table public.diezmos_data enable row level security;

create policy "leer lo propio"     on public.diezmos_data for select to authenticated using ((select auth.uid()) = user_id);
create policy "insertar lo propio" on public.diezmos_data for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "editar lo propio"   on public.diezmos_data for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "borrar lo propio"   on public.diezmos_data for delete to authenticated using ((select auth.uid()) = user_id);

-- Control de versiones (detecta cambios hechos desde otro dispositivo)
create or replace function public.diezmos_data_version()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;

create trigger diezmos_data_version
before update on public.diezmos_data
for each row execute function public.diezmos_data_version();
