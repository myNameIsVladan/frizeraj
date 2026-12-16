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
