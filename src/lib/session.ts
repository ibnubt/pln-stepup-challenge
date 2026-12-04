// ============================================================================
// Sesi login (SERVER/EDGE SAJA — jangan di-import dari komponen client).
// Kredensial dibaca dari env (ADMIN_USER, ADMIN_PASSWORD) dan diperiksa di server.
// Cookie sesi = "<kedaluwarsa>.<HMAC-SHA256>" ditandatangani AUTH_SECRET → tidak bisa dipalsukan
// tanpa secret. Cookie HttpOnly (tak terbaca JavaScript halaman). Web Crypto → jalan di
// middleware (edge) maupun route handler (node).
// ============================================================================

export const SESSION_COOKIE = "wellness_session";
export const SESSION_MAX_AGE = 60 * 60 * 8; // 8 jam

export function adminUser(): string {
  return (process.env.ADMIN_USER || "admin").trim();
}
/** Bila ADMIN_PASSWORD belum diisi, pakai password lama agar tidak terkunci saat update (ganti di .env!). */
export function adminPassword(): string {
  return process.env.ADMIN_PASSWORD || "pln2026";
}
export const usingDefaultPassword = () => !process.env.ADMIN_PASSWORD;

function secret(): string {
  // Tanpa AUTH_SECRET, secret diturunkan dari kredensial → ganti password = semua sesi lama batal.
  return process.env.AUTH_SECRET || `wellness-session:${adminUser()}:${adminPassword()}`;
}

const enc = new TextEncoder();

async function sign(payload: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(payload)));
  let bin = "";
  for (const b of sig) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Bandingkan dua string tanpa berhenti di karakter pertama yang beda. */
export function safeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export async function createSessionToken(): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE;
  return `${exp}.${await sign(`v1.${exp}`)}`;
}

export async function verifySessionToken(token: string | undefined | null): Promise<boolean> {
  if (!token) return false;
  const [expStr, sig] = token.split(".");
  const exp = Number(expStr);
  if (!sig || !Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  return safeEqual(sig, await sign(`v1.${exp}`));
}

export function credentialsOk(username: string, password: string): boolean {
  // keduanya selalu dibandingkan (tanpa short-circuit) agar waktu respons tak membocorkan mana yang salah
  const u = safeEqual(username.trim(), adminUser());
  const p = safeEqual(password, adminPassword());
  return u && p;
}
