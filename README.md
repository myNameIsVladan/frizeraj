# Frizeraj · zakazivanje termina

Sajt za zakazivanje kod Frizeraj by Peja (Nikšić). Telefon na prvom mjestu: mušterija izabere dan, vrijeme, upiše ime i broj, i gotovo.

- `/`: samo forma za zakazivanje (frizer i usluga iz padajućih izbora, usluge sa slikama, dan, vrijeme, napomena); bez naloga vodi na prijavu
- `/prijava`: prijava ili pravljenje naloga (posle se vraća na izabrani termin)
- `/profil`: podaci o nalogu, predstojeći termini i istorija (6 mjeseci) sa statusima, otkazivanje, podsjetnik u kalendar
- `/admin`: Pejin panel (termini po danima, ručno zakazivanje, radno vrijeme, neradni dani)

Sve radi na besplatnim planovima: **Vercel** (sajt), **Supabase** (baza), **Resend** (mejl), **Telegram** bot, **Google kalendar**.

## Lokalno

```powershell
pnpm install
pnpm dev
```

Bez `.env.local` aplikacija radi u **demo režimu**: podaci su u memoriji (nestanu kad se server ugasi), admin lozinka je `peja`, obavještenja se ne šalju.

## Postavljanje (jednom)

### 1. Supabase (baza)
1. Napravi projekat na supabase.com (region: Frankfurt).
2. Najlakše: SQL Editor → nalijepi cijeli `supabase/sve-migracije.sql` i pokreni jednom (isprobano na čistoj bazi). Ili pokreni redom `supabase/migrations/0001_init.sql`, pa `0002_customers.sql` (nalozi mušterija), pa `0003_frizeri_usluge_statusi.sql` (frizeri, usluge, statusi, blokiranje), pa `0004_cijene_slike_rucno_blokiranje.sql` (cijene i slike, ručno blokiranje), pa `0005_pocetne_slike_usluga.sql` (početne fotografije usluga), pa `0006_periodi_pomjeranje.sql` (više perioda u danu, pomjeranje, razlog otkazivanja), pa `0007_potvrda_mejla.sql` (potvrda mejla), pa `0008_prava_service_role.sql` (prava za serversku ulogu; novi Supabase projekti ih ne daju sami).
3. Project Settings → API: kopiraj **Project URL** u `SUPABASE_URL` i **service_role** ključ u `SUPABASE_SERVICE_ROLE_KEY`.
   Service ključ ide samo na server (Vercel env), nikad u kod ni u browser.

> Besplatan Supabase projekat se pauzira posle 7 dana bez ikakvog prometa. Svako zakazivanje ili otvaranje admina računa se kao promet, pa kod aktivnog salona ovo nije problem.

### 2. Admin
- `ADMIN_PASSWORD`: Pejina lozinka za `/admin`.
- `SESSION_SECRET`: dug nasumičan tekst (32+ znaka).

### 3. Mejl
Mejl se koristi za potvrdu naloga mušterija i za obavještenja Peji. Dva načina, SMTP ima prednost ako su oba podešena:

**A) Gmail (besplatno, bez domena)**
1. Na Gmail nalogu uključi dvostepenu potvrdu (2FA).
2. Otvori myaccount.google.com/apppasswords i napravi „lozinku za aplikaciju“ (16 znakova; razmaci se ignorišu).
3. U okruženju: `SMTP_USER` (adresa), `SMTP_PASS` (ta lozinka), `NOTIFY_EMAIL` (adresa za obavještenja). `SMTP_HOST` (`smtp.gmail.com`) i `SMTP_PORT` (`465`) su već podrazumijevani, a pošiljalac je „Frizeraj <adresa>“ (`MAIL_FROM` je opcija).
4. Gmail dozvoljava do 500 poruka dnevno, što je za berbernicu više nego dovoljno. Poslate poruke se vide u „Sent“ folderu tog naloga, a odgovori mušterija stižu u njegov inbox.

**B) Resend (kad bude sopstveni domen)**
1. Nalog na resend.com, dodaj i potvrdi domen (DNS zapisi), pa API Keys → napravi ključ.
2. U okruženju: `RESEND_API_KEY`, `RESEND_FROM` (npr. `Frizeraj <potvrda@tvojdomen>`) i `NOTIFY_EMAIL`. Bez potvrđenog domena Resend šalje samo vlasniku naloga.

### 4. Telegram
1. U Telegramu otvori @BotFather → `/newbot` → dobijaš token u `TELEGRAM_BOT_TOKEN`.
2. Peja pošalje bilo koju poruku svom botu.
3. Otvori `https://api.telegram.org/bot<TOKEN>/getUpdates` i iz odgovora uzmi `chat.id` u `TELEGRAM_CHAT_ID`.

### 5. Google kalendar
1. console.cloud.google.com → novi projekat → uključi **Google Calendar API**.
2. IAM → Service Accounts → napravi nalog → Keys → Add key → JSON.
3. Iz JSON-a: `client_email` u `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `private_key` u `GOOGLE_PRIVATE_KEY` (cijeli, sa `\n`).
4. U Pejinom Google kalendaru: Podešavanja kalendara → Dijeli sa određenim osobama → dodaj `client_email` sa dozvolom **Unošenje izmjena u događaje**.
5. `GOOGLE_CALENDAR_ID`: Pejin gmail (za glavni kalendar) ili ID iz „Integracija kalendara“.

Svaki termin (sa sajta i ručni) upisuje se u kalendar; otkazani se brišu iz kalendara.

### 6. Vercel
1. Postavi kod na GitHub i uvezi repozitorijum na vercel.com (Framework: Next.js).
2. Settings → Environment Variables: unesi sve iz `.env.example`.
3. Deploy. Domen se dodaje kasnije u Settings → Domains.

U adminu, kartica **Raspored** → Obavještenja pokazuje šta je podešeno.

## Kako radi

- **Radno vrijeme**: svaki dan ima jedan ili više perioda (npr. 09–11 i 15–17), a ne samo „od–do“. Ima dva sloja: (1) redovni sedmični šablon po frizeru i (2) dani koje Peja sam otvori ili zatvori.
- **Otvaranje dana** (tab Frizeri → Otvori dane): kalendar u kojem Peja dodirom izabere bilo koje datume (jedan, tri ili cijeli mjesec), podesi periode i otvori ih, zatvori ih ili ih vrati na redovno. Uz to je podešavanje „dani se sami otvaraju po redovnom rasporedu“: 0 = samo dani koje Peja otvori, ili 1/2/3/7/14/30/60 dana unaprijed. Dan koji je Peja sam podesio uvijek važi.
- **Iskrsne mu nešto**: uz svaki termin su dugmad Pomjeri, Otkaži i Javi. Otkazivanje traži razlog (vidi ga i mušterija u profilu), pomjeranje nudi slobodne sate i upozorava na preklapanje. Cijeli dan se zatvara sa otkazivanjem svih termina odjednom. Posle svake takve akcije ponudi se javljanje mušteriji: poziv, WhatsApp ili mejl, sa gotovom porukom koju može da izmijeni. Mušterija u profilu vidi „Otkazao frizer“ sa razlogom, odnosno „Pomjeren“ sa starim vremenom. Pomjeranje se prenosi i u Google kalendar.
- **Ručno zakazivanje** iz admina: za one koji pišu porukom ili zovu, i za naknadni upis. Vrijeme i trajanje su slobodni, može i van rasporeda; ako se preklapa sa postojećim, panel pita.
- **Potvrda mejla**: poslije pravljenja naloga stiže mejl sa linkom (važi 48 sati). Dok mejl nije potvrđen, nalog ne može da zakazuje; sajt to objašnjava i nudi ponovno slanje (najviše jednom u minutu). Traži `RESEND_API_KEY`, a da bi mejl stizao svima, u Resend-u treba potvrditi sopstveni domen i postaviti `RESEND_FROM`. Bez Resend-a, samo u lokalnom demo režimu, nalozi su odmah potvrđeni.
- **Nalozi mušterija**: zakazivanje je samo za prijavljene (ime, prezime, mejl, telefon, lozinka; lozinka se čuva samo kao hash). Podaci iz naloga idu u termin, pa Peja u adminu, mejlu i Telegramu vidi ime, telefon, mejl, frizera i uslugu. Najviše 3 aktivna termina po nalogu.
- **Frizeri**: Peja je podrazumijevani frizer. U adminu (tab Frizeri) Peja dodaje frizera i za svakog posebno podešava: ime i da li je na sajtu, trajanje termina, koje usluge radi i po kojoj cijeni, radno vrijeme i neradne dane. Sve se odmah vidi na sajtu: mušterija prvo bira frizera, pa vidi samo njegove usluge i cijene i njegove termine.
- **Usluge**: spisak (Obično šišanje, Fade, Brada, Šišanje + brada) uređuje se u tabu Opšte: naziv, opšta cijena, aktivna ili ne, i referentna slika frizure. Početne fotografije su besplatne (Unsplash licenca), u `public/usluge`, izvori u `public/usluge/IZVORI.md`. Peja ih može zamijeniti svojom: slika se bira iz galerije telefona, smanji se u browseru i čuva u bazi. Mušterija bira uslugu iz padajućeg izbora sa slikama. Svi termini su iste dužine (osim što frizer može imati svoju).
- **Statusi termina** (profil mušterije): Zakazano, Završeno, Otkazano, Otkazao frizer, Nije došao. Istorija se čuva 6 mjeseci, starije se brišu same.
- **Otkazivanje**: mušterija može sama do roka koji Peja podesi (podrazumijevano 2 h prije), termin se oslobađa, briše se iz Google kalendara i Peja dobija mejl i Telegram. Kasnije dugme nestaje i piše da pozove.
- **Nizovi otkazivanja i nedolazaka**: blokiranje je uvijek ručno. Kad neko otkaže 2 puta zaredom (ili se 2 puta zaredom ne pojavi), Peja dobija mejl i Telegram upozorenje i sam odlučuje; nalog blokira u tabu Mušterije. Blokirani nalog ne može da zakazuje dok ga Peja ne odblokira. Granice se podešavaju u tabu Opšte, a dolazak prekida niz. Pejino otkazivanje se ne računa mušteriji u minus. Opciono `SITE_URL` u okruženju dodaje link ka adminu u upozorenjima.
- **Podsjetnik**: poslije zakazivanja i u profilu postoji link za Google kalendar i .ics fajl (iPhone, Outlook) sa podsjetnicima dan i sat ranije.
- **Pregled po danima** (tab Pregled): za svaki dan, razdvojeno po frizerima, vidi se ko je došao i zarada. Ništa se ne knjiži ručno: termin se računa kao završen čim prođe, a zarada je zbir cijena završenih termina (cijena usluge za tog frizera, upisana u trenutku zakazivanja). Ako se neko nije pojavio, Peja naknadno označi „Nije došao“ i termin ispada iz zarade. Uz dan se prikazuje i zarada za mjesec, po frizeru i ukupno.
- **Vrijeme je svuda u 24 časa** (izbor sati i minuta, bez AM/PM), bez obzira na jezik telefona.
- **Dvostruko zakazivanje** je spriječeno i u bazi (jedinstven početak termina).
- Mejl i Telegram stižu za zakazivanja sa sajta; ručni unos ide samo u Google kalendar.

## Provjere

```powershell
pnpm test
pnpm build
```

## Planirano (još nije urađeno)

- **Pregled „Svi frizeri“** u tabu Termini: jedan dan, kolona za svakog frizera, da se vidi ko je gdje bez prebacivanja.
- **Posebne prijave po frizeru**: svaki frizer vidi samo svoje termine, a Peja sve. Sada postoji jedna zajednička admin lozinka.
- **Automatska obavještenja mušteriji** (potvrda zakazivanja, otkazan ili pomjeren termin, podsjetnik prije termina), najlakše mejlom preko Resend-a kad se poveže sopstveni domen. Do tada Peja javlja ručno dugmadima Javi (poziv, WhatsApp, mejl).
- Obnavljanje zaboravljene lozinke (traži slanje mejlova).
