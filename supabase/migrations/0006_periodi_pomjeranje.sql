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
