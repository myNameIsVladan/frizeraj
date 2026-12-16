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
