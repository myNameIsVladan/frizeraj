-- Slike usluga, cijene i termini po frizeru, ručno blokiranje (upozorenje umjesto automatske blokade).
-- Pokreće se posle 0003.

-- Blokiranje je uvijek ručno: broj nedolazaka zaredom samo šalje upozorenje Peji.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'settings' and column_name = 'noshow_block_after'
  ) then
    alter table public.settings rename column noshow_block_after to noshow_flag_after;
  end if;
end $$;

-- Svaki frizer može imati svoje trajanje termina (prazno = opšte podešavanje)
alter table public.barbers
  add column if not exists slot_minutes int check (slot_minutes is null or slot_minutes between 10 and 180);

-- Usluge: slika (referentna frizura) se čuva posebno da ne opterećuje spiskove
alter table public.services add column if not exists image_version int not null default 0;

create table if not exists public.service_images (
  service_id uuid primary key references public.services (id) on delete cascade,
  data text not null check (char_length(data) < 600000)
);

-- Usluge i cijene po frizeru: uključena/isključena i sopstvena cijena (prazno = opšta cijena usluge)
create table if not exists public.barber_services (
  barber_id uuid not null references public.barbers (id) on delete cascade,
  service_id uuid not null references public.services (id) on delete cascade,
  enabled boolean not null default true,
  price_eur numeric(6, 2) check (price_eur is null or price_eur >= 0),
  primary key (barber_id, service_id)
);

-- Cijena u trenutku zakazivanja
alter table public.bookings add column if not exists service_price numeric(6, 2);

update public.services set name = 'Obično šišanje' where name = 'Šišanje';

alter table public.service_images enable row level security;
alter table public.barber_services enable row level security;
