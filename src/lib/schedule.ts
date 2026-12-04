// ============================================================================
// Jadwal program (server-side): skema periode + tanggal mulai aturan poin v2.
// Nilai bawaan = keputusan program (Des 2026); bisa ditimpa lewat .env:
//   PAUSE_START=2026-12-23      mulai jeda: tap tidak dihitung, layar menampilkan hasil akhir
//   NEW_PERIOD_START=2027-01-01 periode baru dimulai; sejak itu reset tiap NEW_RESET_DAY
//   NEW_RESET_DAY=1             1 = bulan kalender
//   RULES_V2_START=             kosong = sama dengan NEW_PERIOD_START
// Isi "off" untuk menonaktifkan PAUSE_START / NEW_PERIOD_START / RULES_V2_START.
// ============================================================================
import type { PeriodScheme } from "./utils";

export const DEFAULT_PAUSE_START = "2026-12-23";
export const DEFAULT_NEW_PERIOD_START = "2027-01-01";
export const DEFAULT_NEW_RESET_DAY = 1;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const clampDay = (n: number) => Math.min(28, Math.max(1, Math.floor(n)));

function envDate(raw: string | undefined, fallback: string | null): string | null {
  const v = (raw || "").trim();
  if (v.toLowerCase() === "off") return null;
  return DATE.test(v) ? v : fallback;
}

export function periodScheme(): PeriodScheme {
  return {
    resetDay: clampDay(Number(process.env.RESET_DAY) || 1),
    pauseStart: envDate(process.env.PAUSE_START, DEFAULT_PAUSE_START),
    newStart: envDate(process.env.NEW_PERIOD_START, DEFAULT_NEW_PERIOD_START),
    newResetDay: clampDay(Number(process.env.NEW_RESET_DAY) || DEFAULT_NEW_RESET_DAY),
  };
}

/** Tanggal mulai aturan poin v2 (tanpa check-in & koefisien). Default = awal periode baru. */
export function rulesV2Start(): string | null {
  return envDate(process.env.RULES_V2_START, periodScheme().newStart);
}

/** Tanggal hari ini (WIB) "YYYY-MM-DD". */
export function todayWib(): string {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}
