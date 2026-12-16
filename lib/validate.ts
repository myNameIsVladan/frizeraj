import { z } from "zod";
import { isDay, isTime } from "./time";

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

// Ime, mejl i telefon dolaze iz naloga prijavljene mušterije, ne iz forme.
export const webBookingSchema = z.object({
  day,
  time,
  note,
  website: z.string().max(0).optional(), // zamka za botove
});

const emailNorm = z.string().transform((s) => s.trim().toLowerCase());

export const registerSchema = z.object({
  first_name: z.string().transform(clean).pipe(z.string().min(2, "Upiši ime.").max(40, "Ime je predugo.")),
  last_name: z.string().transform(clean).pipe(z.string().min(2, "Upiši prezime.").max(40, "Prezime je predugo.")),
  email: emailNorm.pipe(z.email("Upiši ispravan mejl.").max(120, "Mejl je predug.")),
  phone: z.string().transform(clean).pipe(z.string().regex(phoneRe, "Upiši ispravan broj telefona.")),
  password: z
    .string()
    .min(8, "Lozinka mora imati najmanje 8 znakova.")
    .max(72, "Lozinka je predugačka."),
  website: z.string().max(0).optional(),
});

export const loginSchema = z.object({
  email: emailNorm.pipe(z.string().min(3, "Upiši mejl.").max(120)),
  password: z.string().min(1, "Upiši lozinku.").max(72),
});

export const adminBookingSchema = z.object({
  day,
  time,
  minutes: z.coerce.number().int().min(5).max(480),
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

export const scheduleSchema = z.object({
  settings: z.object({
    slot_minutes: z.coerce.number().int().min(10).max(180),
    horizon_days: z.coerce.number().int().min(1).max(120),
    min_notice_minutes: z.coerce.number().int().min(0).max(2880),
  }),
  weekly: z
    .array(
      z.object({
        weekday: z.number().int().min(0).max(6),
        is_open: z.boolean(),
        start_time: hhmm,
        end_time: hhmm,
        break_start: hhmmOrNull,
        break_end: hhmmOrNull,
      }),
    )
    .length(7),
});

export const overrideSchema = z.object({
  day,
  is_closed: z.boolean(),
  start_time: hhmmOrNull,
  end_time: hhmmOrNull,
  note: note,
});

export const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Neispravni podaci.";
