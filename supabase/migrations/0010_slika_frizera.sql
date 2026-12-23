-- Slika frizera (kao slika usluge): odvojena tabela + brojač verzije na frizeru.
alter table public.barbers add column if not exists image_version int not null default 0;

create table if not exists public.barber_images (
  barber_id uuid primary key references public.barbers (id) on delete cascade,
  data text not null check (char_length(data) < 600000)
);
alter table public.barber_images enable row level security;
grant select, insert, update, delete on public.barber_images to service_role;
revoke all on public.barber_images from anon, authenticated;
