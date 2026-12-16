import "server-only";

const v = (k: string) => (process.env[k] ?? "").trim();

export const config = {
  supabaseUrl: v("SUPABASE_URL") || v("NEXT_PUBLIC_SUPABASE_URL"),
  supabaseKey: v("SUPABASE_SERVICE_ROLE_KEY"),
  adminPassword: v("ADMIN_PASSWORD"),
  sessionSecret: v("SESSION_SECRET"),
  resendKey: v("RESEND_API_KEY"),
  resendFrom: v("RESEND_FROM") || "Frizeraj <onboarding@resend.dev>",
  // SMTP (npr. Gmail): SMTP_USER je adresa, SMTP_PASS je "lozinka za aplikaciju" (razmaci se ignorišu)
  smtpHost: v("SMTP_HOST") || "smtp.gmail.com",
  smtpPort: Number(v("SMTP_PORT")) || 465,
  smtpUser: v("SMTP_USER"),
  smtpPass: v("SMTP_PASS").replace(/\s+/g, ""),
  mailFrom: v("MAIL_FROM"),
  notifyEmail: v("NOTIFY_EMAIL"),
  telegramToken: v("TELEGRAM_BOT_TOKEN"),
  telegramChatId: v("TELEGRAM_CHAT_ID"),
  googleEmail: v("GOOGLE_SERVICE_ACCOUNT_EMAIL"),
  googleKey: v("GOOGLE_PRIVATE_KEY").replace(/\\n/g, "\n"),
  googleCalendarId: v("GOOGLE_CALENDAR_ID"),
};

/**
 * Bez Supabase podataka aplikacija radi u demo režimu (podaci u memoriji, poznata admin lozinka),
 * ali SAMO van produkcije. Na Vercelu, ako ključevi nedostaju, sajt prijavi grešku umjesto da
 * se otvori sa javno poznatom lozinkom.
 */
export const isDemo = (!config.supabaseUrl || !config.supabaseKey) && process.env.NODE_ENV !== "production";

export const missingConfig = !config.supabaseUrl || !config.supabaseKey;

/** U demo režimu admin lozinka je "peja"; u produkciji mora biti postavljena. */
export const adminPassword = config.adminPassword || (isDemo ? "peja" : "");
export const sessionSecret =
  config.sessionSecret || (isDemo ? "demo-tajna-samo-za-lokalni-rad-1234567890" : "");
