-- Dane otvara samo Peja: nema automatskog otvaranja po redovnom rasporedu.
alter table public.barbers alter column auto_days_ahead set default 0;
update public.barbers set auto_days_ahead = 0;
