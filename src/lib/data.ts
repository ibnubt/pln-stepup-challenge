import tapsRaw from "@/data/taps.json";
import employeesRaw from "@/data/employees.json";
import { computeScores, computeRangeRecap, resolveCardAliases, applyClockFixes, type Tap, type Employee } from "./scoring";
import { periodScheme, rulesV2Start } from "./schedule";

// Sumber data:
//   default        → JSON demo (src/data/*.json) — statis, tanpa DB
//   DATA_SOURCE=db → PostgreSQL (tabel taps/employees) via src/lib/db.ts
//
// Cache: JSON di-cache selamanya (statis); mode DB pakai TTL pendek agar
// dashboard ikut update saat worker sync menambah tap baru (near-realtime).
const IS_DB = process.env.DATA_SOURCE === "db";
const TTL_MS = IS_DB ? Number(process.env.DASHBOARD_TTL_SEC || 10) * 1000 : Infinity;

// cache data mentah (TTL) + cache skor per-bulan (dihitung ulang saat data mentah refresh)
let rawCache: { at: number; taps: Tap[]; employees: Employee[] } | null = null;
const scoreCache = new Map<string, { rawAt: number; result: ReturnType<typeof computeScores> }>();

async function loadRaw() {
  if (rawCache && Date.now() - rawCache.at < TTL_MS) return rawCache;
  let taps: Tap[];
  let employees: Employee[];
  if (IS_DB) {
    try {
      const { loadFromDb } = await import("./db");
      ({ taps, employees } = await loadFromDb());
    } catch (e) {
      // DB error (mis. koneksi penuh/transien) → sajikan data terakhir bila ada,
      // jangan bikin halaman crash ("server-side exception").
      if (rawCache) return rawCache;
      throw e;
    }
  } else {
    taps = tapsRaw as Tap[];
    employees = employeesRaw as Employee[];
  }
  taps = resolveCardAliases(taps, employees); // pulihkan tap reader salah format kartu (L9 Tengah)
  taps = applyClockFixes(taps, process.env.CLOCK_FIX_UNTIL); // jam reader GD 1 LT1/2/3/7 tertinggal 12 jam
  rawCache = { at: Date.now(), taps, employees };
  return rawCache;
}

/** month = "YYYY-MM" (opsional). Default: bulan berjalan. */
export async function getScores(month?: string) {
  const raw = await loadRaw();
  const key = month || "current";
  const cached = scoreCache.get(key);
  if (cached && cached.rawAt === raw.at) return cached.result; // valid selama data mentah belum refresh
  const result = computeScores(raw.taps, raw.employees, {
    month,
    programStart: process.env.PROGRAM_START,
    resetDay: Number(process.env.RESET_DAY) || 1,
    scheme: periodScheme(), // jeda 23-31 Des 2026, periode bulanan mulai 1 Jan 2027 (lihat schedule.ts)
    rulesV2Start: rulesV2Start() ?? undefined,
  });
  scoreCache.set(key, { rawAt: raw.at, result });
  return result;
}

/** Rekap per pegawai untuk rentang tanggal [from,to] (YYYY-MM-DD, inklusif) — untuk export. */
export async function getRecap(from: string, to: string) {
  const raw = await loadRaw();
  return computeRangeRecap(raw.taps, raw.employees, {
    from,
    to,
    programStart: process.env.PROGRAM_START,
    rulesV2Start: rulesV2Start() ?? undefined,
    scheme: periodScheme(),
  });
}
