export type AdminBarber = { id: string; name: string; active: boolean; sort: number };
export type AdminService = { id: string; name: string; price_eur: number | null; active: boolean; sort: number };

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
  noshow_block_after: number;
  cancel_flag_after: number;
};

export type Schedule = {
  settings: AdminSettings;
  barbers: AdminBarber[];
  services: AdminService[];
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
