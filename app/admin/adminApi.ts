export type AdminBarber = { id: string; name: string; active: boolean; sort: number; slot_minutes: number | null };
export type AdminService = {
  id: string;
  name: string;
  price_eur: number | null;
  active: boolean;
  sort: number;
  image_version: number;
  image_url: string | null;
};

export type BarberServiceRow = { barber_id: string; service_id: string; enabled: boolean; price_eur: number | null };

export type Override = {
  day: string;
  is_closed: boolean;
  start_time: string | null;
  end_time: string | null;
  note: string | null;
};

export type Weekly = {
  weekday: number;
  is_open: boolean;
  start_time: string;
  end_time: string;
  break_start: string | null;
  break_end: string | null;
};

export type AdminSettings = {
  slot_minutes: number;
  horizon_days: number;
  min_notice_minutes: number;
  cancel_notice_minutes: number;
  noshow_flag_after: number;
  cancel_flag_after: number;
};

export type Schedule = {
  settings: AdminSettings;
  barbers: AdminBarber[];
  services: AdminService[];
  barberServices: BarberServiceRow[];
  barberId: string;
  weekly: Weekly[];
  overrides: Override[];
  integrations: { email: boolean; telegram: boolean; gcal: boolean };
  demo: boolean;
};

export async function api<T = unknown>(
  url: string,
  init?: RequestInit,
): Promise<{ ok: boolean; status: number; data: T }> {
  const r = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    cache: "no-store",
  });
  if (r.status === 401) location.reload();
  const data = (await r.json().catch(() => ({}))) as T;
  return { ok: r.ok, status: r.status, data };
}

export const euro = (n: number | null) => (n === null ? "" : n % 1 === 0 ? `${n} €` : `${n.toFixed(2)} €`);

/** Smanji sliku u browseru (najduža strana 720 px) i vrati JPEG data URL ispod ograničenja servera. */
export async function imageToDataUrl(file: File, max = 720): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  for (const q of [0.82, 0.7, 0.58, 0.45]) {
    const url = c.toDataURL("image/jpeg", q);
    if (url.length < 440_000) return url;
  }
  throw new Error("Slika je prevelika, probaj manju.");
}
