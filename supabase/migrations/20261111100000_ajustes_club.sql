-- Ajustes del club editables desde el panel (nombre, temporada, colores, contacto, enlaces de la federación…)
-- y escudos de los rivales. Lo que no esté en "data" sale de los valores por defecto de src/data/club.ts.

create table public.club_settings (
  id int primary key default 1 check (id = 1), -- una sola fila
  data jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
insert into public.club_settings (id) values (1) on conflict do nothing;

alter table public.club_settings enable row level security;
create policy "lectura pública" on public.club_settings for select to anon, authenticated using (true);
create policy "admin modifica" on public.club_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.club_settings to anon, authenticated;
grant update on public.club_settings to authenticated;

-- Escudo subido para un rival, por su nombre tal cual sale en la web (manda sobre los incluidos en /public/escudos)
create table public.rival_crests (
  name text primary key,
  path text not null -- ruta dentro del bucket "club"
);

alter table public.rival_crests enable row level security;
create policy "lectura pública" on public.rival_crests for select to anon, authenticated using (true);
create policy "admin inserta" on public.rival_crests for insert to authenticated with check (public.is_admin());
create policy "admin modifica" on public.rival_crests for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin borra" on public.rival_crests for delete to authenticated using (public.is_admin());
grant select on public.rival_crests to anon, authenticated;
grant insert, update, delete on public.rival_crests to authenticated;

-- Bucket público para el escudo del club, la foto del campo y los escudos de rivales
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('club', 'club', true, 2097152, array['image/webp', 'image/png', 'image/jpeg', 'image/svg+xml'])
on conflict do nothing;

create policy "admin sube imágenes del club" on storage.objects
  for insert to authenticated with check (bucket_id = 'club' and public.is_admin());
create policy "admin cambia imágenes del club" on storage.objects
  for update to authenticated using (bucket_id = 'club' and public.is_admin());
create policy "admin borra imágenes del club" on storage.objects
  for delete to authenticated using (bucket_id = 'club' and public.is_admin());
