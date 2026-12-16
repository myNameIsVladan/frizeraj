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
