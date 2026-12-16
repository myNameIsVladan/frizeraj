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
