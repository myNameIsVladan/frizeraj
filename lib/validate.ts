import { z } from "zod";
import { isDay, isTime, toMin } from "./time";

const day = z.string().refine(isDay, "Neispravan datum.");
const time = z.string().refine(isTime, "Neispravno vrijeme.");
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const note = z
  .string()
  .max(300, "Napomena je preduga.")
  .transform((s) => clean(s) || null)
  .nullish()
  .transform((v) => v ?? null);

export const phoneRe = /^\+?[0-9][0-9 ()/-]{5,24}$/;
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = z.string().regex(uuidRe, "Neispravan zapis.");
const optId = id.nullish().transform((v) => v ?? null);

const firstName = z.string().transform(clean).pipe(z.string().min(2, "Upiši ime.").max(40, "Ime je predugo."));
const lastName = z.string().transform(clean).pipe(z.string().min(2, "Upiši prezime.").max(40, "Prezime je predugo."));
const phone = z.string().transform(clean).pipe(z.string().regex(phoneRe, "Upiši ispravan broj telefona."));

/* ---------- mušterija ---------- */

// Ime, mejl i telefon dolaze iz naloga prijavljene mušterije, ne iz forme.
export const webBookingSchema = z.object({
  day,
  time,
  barberId: optId,
  serviceId: optId,
  note,
  website: z.string().max(0).optional(), // zamka za botove
});

const emailNorm = z.string().transform((s) => s.trim().toLowerCase());

export const registerSchema = z.object({
  first_name: firstName,
  last_name: lastName,
  email: emailNorm.pipe(z.email("Upiši ispravan mejl.").max(120, "Mejl je predug.")),
  phone,
  password: z.string().min(8, "Lozinka mora imati najmanje 8 znakova.").max(72, "Lozinka je predugačka."),
  website: z.string().max(0).optional(),
});

export const loginSchema = z.object({
  email: emailNorm.pipe(z.string().min(3, "Upiši mejl.").max(120)),
  password: z.string().min(1, "Upiši lozinku.").max(72),
});

export const profileSchema = z.object({ first_name: firstName, last_name: lastName, phone });

/* ---------- admin ---------- */

export const adminBookingSchema = z.object({
  day,
  time,
  minutes: z.coerce.number().int().min(5).max(480),
  /** Peja je vidio ko se pomjera i potvrdio. */
  confirmShift: z.boolean().optional(),
  barberId: optId,
  serviceId: optId,
  name: z.string().transform(clean).pipe(z.string().min(2, "Upiši ime.").max(80)),
  phone: z
    .string()
    .transform(clean)
    .refine((s) => s === "" || phoneRe.test(s), "Neispravan broj telefona.")
    .transform((s) => s || null)
    .nullish()
    .transform((v) => v ?? null),
  note,
  force: z.boolean().optional(),
});

const hhmm = z.string().refine(isTime);
const hhmmOrNull = z
  .string()
  .nullish()
  .transform((v) => v || null)
  .refine((v) => v === null || isTime(v));

/** Jedan period rada (od-do), npr. 09:00-11:00. Dan može imati do 6 perioda. */
const windowSchema = z
  .object({ start: hhmm, end: hhmm })
  .refine((w) => toMin(w.end) > toMin(w.start), "Kraj perioda mora biti poslije početka.");
export const windowsSchema = z.array(windowSchema).max(6, "Najviše 6 perioda u danu.");

/** Sedmično radno vrijeme jednog frizera: za svaki dan lista perioda. */
export const scheduleSchema = z.object({
  barberId: id,
  weekly: z
    .array(
      z.object({
        weekday: z.number().int().min(0).max(6),
        is_open: z.boolean(),
        windows: windowsSchema,
      }),
    )
    .length(7),
});

/** Opšta pravila salona. */
export const settingsSchema = z.object({
  settings: z.object({
    slot_minutes: z.coerce.number().int().min(10).max(180),
    horizon_days: z.coerce.number().int().min(1).max(120),
    min_notice_minutes: z.coerce.number().int().min(0).max(2880),
    cancel_notice_minutes: z.coerce.number().int().min(0).max(10080),
    noshow_flag_after: z.coerce.number().int().min(0).max(10),
    cancel_flag_after: z.coerce.number().int().min(0).max(10),
  }),
});

export const overrideSchema = z.object({
  barberId: id,
  day,
  is_closed: z.boolean(),
  windows: windowsSchema.optional().transform((v) => v ?? []),
  note: note,
});

/** Grupno otvaranje, zatvaranje ili vraćanje na redovni raspored za izabrane datume. */
export const openDaysSchema = z.object({
  barberId: id,
  days: z.array(day).min(1, "Izaberi bar jedan dan.").max(120, "Najviše 120 dana odjednom."),
  mode: z.enum(["open", "close", "reset"]),
  windows: windowsSchema.optional(),
  cancelBookings: z.boolean().optional(),
  reason: z
    .string()
    .max(200, "Razlog je predug.")
    .transform((v) => clean(v) || null)
    .nullish()
    .transform((v) => v ?? null),
});

export const moveSchema = z.object({ id, day, time, force: z.boolean().optional() });

export const extendSchema = z.object({
  id,
  minutes: z.number().int().min(5, "Najmanje 5 minuta.").max(240, "Najviše 4 sata."),
  preview: z.boolean().optional(),
});

export const serviceSchema = z.object({
  id: id.optional(),
  name: z.string().transform(clean).pipe(z.string().min(2, "Naziv je prekratak.").max(60, "Naziv je predug.")),
  price_eur: z.number().min(0, "Cijena ne može biti negativna.").max(999).nullable(),
  active: z.boolean().optional(),
});

export const barberSchema = z.object({
  id: id.optional(),
  name: z.string().transform(clean).pipe(z.string().min(2, "Ime je prekratko.").max(40, "Ime je predugo.")),
  active: z.boolean().optional(),
  /** Trajanje termina ovog frizera u minutama; null = opšte podešavanje. */
  slot_minutes: z.number().int().min(10).max(180).nullable().optional(),
  /** Koliko dana unaprijed se dani otvaraju sami po redovnom rasporedu (0 = samo ručno otvoreni). */
  auto_days_ahead: z.number().int().min(0).max(120).optional(),
});

/** Usluga za jednog frizera: uključena i sopstvena cijena (null = opšta). */
export const barberServiceSchema = z.object({
  barberId: id,
  serviceId: id,
  enabled: z.boolean(),
  price_eur: z.number().min(0, "Cijena ne može biti negativna.").max(999).nullable(),
});

/** Referentna slika usluge: JPEG ili WebP, smanjena u browseru prije slanja. */
export const imageSchema = z.object({
  id,
  data: z
    .string()
    .regex(/^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/, "Slika mora biti JPEG ili WebP.")
    .max(450_000, "Slika je prevelika."),
});

export const blockSchema = z.object({
  id,
  blocked: z.boolean(),
  reason: z
    .string()
    .max(200)
    .transform((s) => clean(s) || null)
    .nullish()
    .transform((v) => v ?? null),
});

export const customerIdSchema = z.object({ id });

export const statusSchema = z.object({ id, status: z.enum(["no_show", "confirmed"]) });

export const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Neispravni podaci.";
