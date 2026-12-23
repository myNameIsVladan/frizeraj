-- Frizeraj: sve migracije redom (0001 do 0008) u jednom fajlu.
-- Za novu, praznu bazu: nalijepi cijeli sadržaj u Supabase → SQL Editor i pokreni jednom.

-- ===== migrations/0001_init.sql =====
-- Frizeraj: zakazivanje termina
-- Sav pristup bazi ide sa servera (service role), pa je RLS uključen bez javnih pravila.

create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  slot_minutes int not null default 30 check (slot_minutes between 10 and 180),
  horizon_days int not null default 30 check (horizon_days between 1 and 120),
  min_notice_minutes int not null default 60 check (min_notice_minutes between 0 and 2880),
  timezone text not null default 'Europe/Podgorica'
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

-- Radno vrijeme po danima u sedmici (0 = nedjelja ... 6 = subota)
create table if not exists public.weekly_hours (
  weekday int primary key check (weekday between 0 and 6),
  is_open boolean not null default true,
  start_time time not null default '09:00',
  end_time time not null default '20:00',
  break_start time,
  break_end time
);
insert into public.weekly_hours (weekday, is_open, start_time, end_time) values
  (0, false, '09:00', '14:00'),
  (1, true, '09:00', '20:00'),
  (2, true, '09:00', '20:00'),
  (3, true, '09:00', '20:00'),
  (4, true, '09:00', '20:00'),
  (5, true, '09:00', '20:00'),
  (6, true, '09:00', '16:00')
on conflict (weekday) do nothing;

-- Izuzeci za pojedinačne datume: neradni dan ili drugačije radno vrijeme
create table if not exists public.day_overrides (
  day date primary key,
  is_closed boolean not null default true,
  start_time time,
  end_time time,
  note text
);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  name text not null check (char_length(name) between 2 and 80),
  -- telefon je obavezan za zakazivanje sa sajta, a kod ručnog unosa (admin) može izostati
  phone text check (phone is null or char_length(phone) between 6 and 30),
  note text check (note is null or char_length(note) <= 300),
  source text not null default 'web' check (source in ('web', 'admin')),
  status text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
  gcal_event_id text,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

-- Isti početak termina ne može biti zakazan dvaput
create unique index if not exists bookings_unique_start
  on public.bookings (starts_at) where status = 'confirmed';
create index if not exists bookings_starts_at on public.bookings (starts_at);

alter table public.settings enable row level security;
alter table public.weekly_hours enable row level security;
alter table public.day_overrides enable row level security;
alter table public.bookings enable row level security;

-- ===== migrations/0002_customers.sql =====
-- Nalozi mušterija: zakazivanje je moguće samo uz prijavu.
-- Lozinka se čuva samo kao hash (scrypt), nikad u čistom tekstu.

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  first_name text not null check (char_length(first_name) between 2 and 40),
  last_name text not null check (char_length(last_name) between 2 and 40),
  email text not null check (char_length(email) between 5 and 120),
  phone text not null check (char_length(phone) between 6 and 30),
  password_hash text not null,
  created_at timestamptz not null default now()
);

create unique index if not exists customers_email_key on public.customers (lower(email));

alter table public.customers enable row level security;

alter table public.bookings
  add column if not exists customer_id uuid references public.customers (id) on delete set null,
  add column if not exists email text;

create index if not exists bookings_customer on public.bookings (customer_id, starts_at);

-- ===== migrations/0003_frizeri_usluge_statusi.sql =====
-- Frizeri, usluge, statusi termina, blokiranje naloga.
-- Pokreće se posle 0001 i 0002. Postojeći podaci se vezuju za frizera "Peja".

create table if not exists public.barbers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 40),
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
insert into public.barbers (id, name, sort)
values ('00000000-0000-0000-0000-0000000000a1', 'Peja', 0)
on conflict (id) do nothing;

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 60),
  price_eur numeric(6, 2) check (price_eur is null or price_eur >= 0),
  active boolean not null default true,
  sort int not null default 0
);
insert into public.services (name, sort)
select v.n, v.s
from (values ('Šišanje', 1), ('Fade', 2), ('Brada', 3), ('Šišanje + brada', 4)) as v(n, s)
where not exists (select 1 from public.services);

-- Radno vrijeme i izuzeci su sada po frizeru
alter table public.weekly_hours add column if not exists barber_id uuid references public.barbers (id) on delete cascade;
update public.weekly_hours set barber_id = '00000000-0000-0000-0000-0000000000a1' where barber_id is null;
alter table public.weekly_hours alter column barber_id set not null;
alter table public.weekly_hours drop constraint if exists weekly_hours_pkey;
alter table public.weekly_hours add primary key (barber_id, weekday);

alter table public.day_overrides add column if not exists barber_id uuid references public.barbers (id) on delete cascade;
update public.day_overrides set barber_id = '00000000-0000-0000-0000-0000000000a1' where barber_id is null;
alter table public.day_overrides alter column barber_id set not null;
alter table public.day_overrides drop constraint if exists day_overrides_pkey;
alter table public.day_overrides add primary key (barber_id, day);

-- Termini: frizer, usluga (ime se kopira da ostane i ako se usluga obriše), ko je otkazao, nedolazak
alter table public.bookings
  add column if not exists barber_id uuid references public.barbers (id),
  add column if not exists service_id uuid references public.services (id) on delete set null,
  add column if not exists service_name text,
  add column if not exists cancelled_by text check (cancelled_by in ('customer', 'admin')),
  add column if not exists cancelled_at timestamptz;
update public.bookings set barber_id = '00000000-0000-0000-0000-0000000000a1' where barber_id is null;
alter table public.bookings alter column barber_id set not null;
update public.bookings set cancelled_by = 'admin' where status = 'cancelled' and cancelled_by is null;

alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings
  add constraint bookings_status_check check (status in ('confirmed', 'cancelled', 'no_show'));

-- Isti frizer ne može imati dva termina sa istim početkom
drop index if exists public.bookings_unique_start;
create unique index if not exists bookings_unique_start
  on public.bookings (barber_id, starts_at) where status = 'confirmed';

-- Pravila: rok za otkazivanje, nedolasci, nizovi otkazivanja
alter table public.settings
  add column if not exists cancel_notice_minutes int not null default 120 check (cancel_notice_minutes between 0 and 10080),
  add column if not exists noshow_block_after int not null default 2 check (noshow_block_after between 0 and 10),
  add column if not exists cancel_flag_after int not null default 2 check (cancel_flag_after between 0 and 10);

-- Blokiranje naloga
alter table public.customers
  add column if not exists blocked boolean not null default false,
  add column if not exists blocked_reason text,
  add column if not exists blocked_at timestamptz;

alter table public.barbers enable row level security;
alter table public.services enable row level security;

-- ===== migrations/0004_cijene_slike_rucno_blokiranje.sql =====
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

-- ===== migrations/0005_pocetne_slike_usluga.sql =====
-- Početne slike usluga: statički fajlovi iz public/usluge. Ako Peja otpremi svoju sliku, ona ima prednost.
alter table public.services add column if not exists image_url text;

update public.services set image_url = '/usluge/obicno-sisanje.jpg' where name = 'Obično šišanje' and image_url is null;
update public.services set image_url = '/usluge/fade.jpg' where name = 'Fade' and image_url is null;
update public.services set image_url = '/usluge/brada.jpg' where name = 'Brada' and image_url is null;
update public.services set image_url = '/usluge/sisanje-brada.jpg' where name = 'Šišanje + brada' and image_url is null;

-- ===== migrations/0006_periodi_pomjeranje.sql =====
-- Više perioda u danu, automatsko otvaranje N dana unaprijed, pomjeranje i razlog otkazivanja.
-- Pokreće se posle 0005.

-- Radno vrijeme je lista perioda, npr. [{"start":"09:00","end":"11:00"},{"start":"15:00","end":"17:00"}]
alter table public.weekly_hours add column if not exists windows jsonb;
alter table public.day_overrides add column if not exists windows jsonb;

update public.weekly_hours set windows =
  case
    when break_start is not null and break_end is not null
         and break_start > start_time and break_end < end_time and break_end > break_start
      then jsonb_build_array(
        jsonb_build_object('start', to_char(start_time, 'HH24:MI'), 'end', to_char(break_start, 'HH24:MI')),
        jsonb_build_object('start', to_char(break_end, 'HH24:MI'), 'end', to_char(end_time, 'HH24:MI')))
    else jsonb_build_array(jsonb_build_object('start', to_char(start_time, 'HH24:MI'), 'end', to_char(end_time, 'HH24:MI')))
  end
where windows is null;

update public.day_overrides set windows =
  case
    when is_closed or start_time is null or end_time is null then '[]'::jsonb
    else jsonb_build_array(jsonb_build_object('start', to_char(start_time, 'HH24:MI'), 'end', to_char(end_time, 'HH24:MI')))
  end
where windows is null;

alter table public.weekly_hours alter column windows set not null;
alter table public.weekly_hours alter column windows set default '[]'::jsonb;
alter table public.day_overrides alter column windows set not null;
alter table public.day_overrides alter column windows set default '[]'::jsonb;

-- Stare kolone više ne moraju da se popunjavaju (ostaju radi istorije)
alter table public.weekly_hours alter column start_time drop not null;
alter table public.weekly_hours alter column end_time drop not null;

-- Koliko dana unaprijed se dani otvaraju automatski po redovnom rasporedu (0 = samo dani koje Peja sam otvori)
alter table public.barbers
  add column if not exists auto_days_ahead int not null default 30 check (auto_days_ahead between 0 and 120);

-- Pomjeranje i razlog otkazivanja
alter table public.bookings
  add column if not exists moved_from timestamptz,
  add column if not exists moved_at timestamptz,
  add column if not exists cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 200);

-- ===== migrations/0007_potvrda_mejla.sql =====
-- Potvrda mejla pri pravljenju naloga: bez potvrđenog mejla nalog ne može da zakazuje.
-- U bazi se čuva samo hash tokena iz linka, nikad sam token.

alter table public.customers
  add column if not exists email_verified boolean not null default false,
  add column if not exists verify_token_hash text,
  add column if not exists verify_expires_at timestamptz,
  add column if not exists verify_sent_at timestamptz;

-- Nalozi koji su već postojali prije ove migracije ostaju aktivni
update public.customers set email_verified = true where email_verified = false and verify_token_hash is null;

create index if not exists customers_verify_hash on public.customers (verify_token_hash) where verify_token_hash is not null;


-- ===== migrations/0008_prava_service_role.sql =====
-- Novi Supabase projekti ne daju prava nad novim tabelama automatski.
-- Samo serverska uloga (service_role) smije da čita i piše; javne uloge nemaju pristup.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- isto za tabele koje se naprave kasnije migracijama
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
-- Dane otvara samo Peja: nema automatskog otvaranja po redovnom rasporedu.
alter table public.barbers alter column auto_days_ahead set default 0;
update public.barbers set auto_days_ahead = 0;

-- ===== migrations/0010_slika_frizera.sql =====
-- Slika frizera (kao slika usluge): odvojena tabela + brojač verzije na frizeru.
alter table public.barbers add column if not exists image_version int not null default 0;

create table if not exists public.barber_images (
  barber_id uuid primary key references public.barbers (id) on delete cascade,
  data text not null check (char_length(data) < 600000)
);
alter table public.barber_images enable row level security;
grant select, insert, update, delete on public.barber_images to service_role;
revoke all on public.barber_images from anon, authenticated;
