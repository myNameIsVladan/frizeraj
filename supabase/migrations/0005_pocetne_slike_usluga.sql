-- Početne slike usluga: statički fajlovi iz public/usluge. Ako Peja otpremi svoju sliku, ona ima prednost.
alter table public.services add column if not exists image_url text;

update public.services set image_url = '/usluge/obicno-sisanje.jpg' where name = 'Obično šišanje' and image_url is null;
update public.services set image_url = '/usluge/fade.jpg' where name = 'Fade' and image_url is null;
update public.services set image_url = '/usluge/brada.jpg' where name = 'Brada' and image_url is null;
update public.services set image_url = '/usluge/sisanje-brada.jpg' where name = 'Šišanje + brada' and image_url is null;
