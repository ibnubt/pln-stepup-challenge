// ============================================================================
// Scoring engine — Program "Naik Tangga"
// 1) rekonstruksi sesi tangga dari raw tap (per gedung)  2) poin per sesi
// Aturan poin per HARI:
//   v1 (sebelum RULES_V2_START): wajib check-in LT1→LT4 + koefisien progresif 1,0–2,0
//   v2 (mulai RULES_V2_START)  : tanpa check-in, tanpa koefisien → lantai × poin dasar
// ============================================================================
import {
  levelIndex,
  stepsForSegment,
  koefFor,
  tierFor,
  buildingOf,
  CARD_FC_OFFSETS,
  CLOCK_FIXES,
  type ClockFix,
  DUP_TAP_SEC,
  DUP_TAP_FROM,
  levelFor,
  IMPACT,
  CHECKPOINT_MIN_IDX,
  CHECKPOINT_MAX_IDX,
  POINTS_UP_PER_FLOOR,
  POINTS_DOWN_PER_FLOOR,
  SEC_PER_FLOOR_MIN,
  SEC_PER_FLOOR_MAX,
  HOLIDAYS,
  personaForStreak,
  isPlnEmployee,
  type Tier,
} from "./config";
import { dateShift, simpleScheme, inPause, periodKeyOf, periodWindow, currentPeriodKey, schedulePhase, type PeriodScheme } from "./utils";

export interface Tap {
  t: string; // "YYYY-MM-DDTHH:mm:ss" (waktu lokal)
  e: string; // employee id
  lvl: string;
  dev: string;
  kind: "stair" | "lift";
  tl?: string; // jam tap TERAKHIR bila beberapa tap ganda di lantai yang sama digabung
}

export interface Employee {
  id: string;
  name: string;
  card: number;
  unit: string;
  persona: string;
  office: string;
  gender: "L" | "P";
  weight: number;
  height: number;
  basement: string | null;
  real: boolean;
}

export interface SessionStep {
  lvl: string; // lantai
  t: string; // waktu tap (HH:mm:ss)
}

export interface Session {
  emp: string;
  date: string; // YYYY-MM-DD
  time: string; // waktu mulai
  hour: number;
  dir: "up" | "down";
  floors: number;
  startLevel: string;
  endLevel: string;
  building: string; // kunci gedung (lihat BUILDINGS di config)
  checkpoint: boolean; // sesi ini melewati SELURUH zona LT1→LT4 (dipakai deteksi check-in harian, aturan v1)
  counted: boolean; // dapat poin (v1: hari itu sudah check-in; v2: selalu)
  koef: number; // pengali poin (v2: selalu 1)
  points: number;
  steps: SessionStep[]; // jejak lantai per tap
}

const ms = (t: string) => new Date(t).getTime();
const dateKey = (t: string) => t.slice(0, 10);

// —— hari libur: weekend (Sabtu/Minggu) atau libur nasional (HOLIDAYS) ——
const isHoliday = (d: string) => {
  const wd = new Date(d + "T00:00:00Z").getUTCDay(); // 0=Min .. 6=Sab
  return wd === 0 || wd === 6 || HOLIDAYS.has(d);
};
// tanggal hari-KERJA berikutnya setelah `d` (lompati semua hari libur)
const nextWorkday = (d: string) => {
  const dt = new Date(d + "T00:00:00Z");
  if (Number.isNaN(dt.getTime())) return d; // tanggal tak valid → jangan lempar
  do {
    dt.setUTCDate(dt.getUTCDate() + 1);
  } while (isHoliday(dt.toISOString().slice(0, 10)));
  return dt.toISOString().slice(0, 10);
};

function groupBy<T>(arr: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of arr) {
    const k = key(x);
    (m.get(k) ?? m.set(k, []).get(k)!).push(x);
  }
  return m;
}

/** Rekonstruksi sesi tangga dari deretan tap (1 pegawai, sudah urut waktu). */
function detectSessions(stairTaps: Tap[]): Omit<Session, "koef" | "points" | "counted">[] {
  const out: Omit<Session, "koef" | "points" | "counted">[] = [];
  let i = 0;
  while (i < stairTaps.length) {
    const run: Tap[] = [stairTaps[i]];
    let dir = 0;
    let j = i + 1;
    while (j < stairTaps.length) {
      const prev = stairTaps[j - 1];
      const now = stairTaps[j];
      const di = levelIndex(now.lvl) - levelIndex(prev.lvl);
      const gap = (ms(now.t) - ms(prev.tl ?? prev.t)) / 1000; // jeda dari tap terakhir di lantai sebelumnya
      const stepOk = Math.abs(di) === 1 && gap >= SEC_PER_FLOOR_MIN && gap <= SEC_PER_FLOOR_MAX;
      const dirOk = dir === 0 || Math.sign(di) === dir;
      if (stepOk && dirOk) {
        if (dir === 0) dir = Math.sign(di);
        run.push(now);
        j++;
      } else break;
    }
    if (run.length >= 2) {
      const startLevel = run[0].lvl;
      const endLevel = run[run.length - 1].lvl;
      const si = levelIndex(startLevel);
      const ei = levelIndex(endLevel);
      const lo = Math.min(si, ei);
      const hi = Math.max(si, ei);
      // check-in: HANYA sesi NAIK yang melewati SELURUH zona LT1→LT4 (tapping 1-2-3-4).
      // Turun (4→1) TIDAK dianggap check-in. Sekadar menyentuh tepi (mis. B1→LT1) tak cukup.
      const checkpoint = dir > 0 && lo <= CHECKPOINT_MIN_IDX && hi >= CHECKPOINT_MAX_IDX;
      out.push({
        emp: run[0].e,
        date: dateKey(run[0].t),
        time: run[0].t,
        hour: new Date(run[0].t).getHours(),
        dir: dir > 0 ? "up" : "down",
        floors: run.length - 1,
        startLevel,
        endLevel,
        building: buildingOf(run[0].dev),
        checkpoint,
        steps: run.map((r) => ({ lvl: r.lvl, t: r.t.slice(11, 19) })),
      });
      // Titik balik: bila tap berikutnya = ±1 lantai, gap valid, TAPI arah berlawanan
      // (mis. naik ke LT4 lalu turun), puncak DIBAGI ke sesi berikutnya agar segmen turun
      // terhitung penuh (LT4→LT1, bukan LT3→LT1) walau puncak hanya di-tap sekali.
      let nextI = j;
      if (j < stairTaps.length) {
        const prev = stairTaps[j - 1];
        const now = stairTaps[j];
        const di = levelIndex(now.lvl) - levelIndex(prev.lvl);
        const gap = (ms(now.t) - ms(prev.tl ?? prev.t)) / 1000; // jeda dari tap terakhir di lantai sebelumnya
        if (Math.abs(di) === 1 && gap >= SEC_PER_FLOOR_MIN && gap <= SEC_PER_FLOOR_MAX && Math.sign(di) !== dir) {
          nextI = j - 1; // bagikan tap puncak
        }
      }
      i = nextI;
    } else {
      i += 1;
    }
  }
  return out;
}

/**
 * Skoring 1 pegawai dalam 1 hari (sesi dari semua gedung digabung).
 * ATURAN v2 (v2 = true): semua sesi dihitung, poin = lantai × poin dasar (naik 100, turun 50).
 * ATURAN v1 — CHECK-IN: pegawai harus melewati SELURUH zona LT1→LT4 dalam satu sesi
 * (tap 1-2-3-4 atau sebaliknya) minimal sekali hari itu agar memenuhi syarat.
 * Setelah check-in, SEMUA sesi tangga hari itu dapat poin (termasuk gerakan antar-lantai
 * atas seperti LT7→LT9). Koefisien progresif per-trip.
 */
function scoreDay(daySessions: Omit<Session, "koef" | "points" | "counted">[], v2 = false): Session[] {
  const sorted = [...daySessions].sort((a, b) => (a.time < b.time ? -1 : 1));
  if (v2) {
    return sorted.map((s) => ({
      ...s,
      counted: true,
      koef: 1,
      points: s.floors * (s.dir === "up" ? POINTS_UP_PER_FLOOR : POINTS_DOWN_PER_FLOOR),
    }));
  }
  const checkedIn = sorted.some((s) => s.checkpoint); // sudah tap checkpoint LT1-4 hari ini?
  let cumUp = 0; // akumulasi lantai NAIK hari itu
  const scored: Session[] = [];
  for (const s of sorted) {
    if (!checkedIn) {
      scored.push({ ...s, counted: false, koef: 0, points: 0 }); // belum check-in → tak dapat poin
      continue;
    }
    if (s.dir === "up") {
      const koef = koefFor(cumUp + s.floors);
      const points = s.floors * POINTS_UP_PER_FLOOR * koef;
      cumUp += s.floors;
      scored.push({ ...s, counted: true, koef, points: Math.round(points) });
    } else {
      const koef = koefFor(cumUp);
      const points = s.floors * POINTS_DOWN_PER_FLOOR * koef;
      scored.push({ ...s, counted: true, koef, points: Math.round(points) });
    }
  }
  return scored;
}

/**
 * Gabungkan tap ganda: tap di lantai yang sama dengan jeda <= DUP_TAP_SEC dari tap sebelumnya
 * (urutan waktu, satu gedung) menjadi satu tap; jam tap terakhir disimpan di `tl` untuk hitung jeda.
 */
export function collapseDuplicateTaps(taps: Tap[], windowSec = DUP_TAP_SEC): Tap[] {
  const out: Tap[] = [];
  for (const t of taps) {
    const last = out[out.length - 1];
    if (last && last.lvl === t.lvl && (ms(t.t) - ms(last.tl ?? last.t)) / 1000 <= windowSec) {
      last.tl = t.t;
      continue;
    }
    out.push({ ...t });
  }
  return out;
}

/** Sesi 1 pegawai dalam 1 hari: deteksi PER GEDUNG, lalu diskor bersama (check-in/koef v1 lintas gedung). */
function scoreEmpDay(dayTaps: Tap[], v2: boolean, dedupe = false): Session[] {
  const raw: Omit<Session, "koef" | "points" | "counted">[] = [];
  for (const [, bts] of groupBy(dayTaps, (t) => buildingOf(t.dev))) {
    raw.push(...detectSessions(dedupe ? collapseDuplicateTaps(bts) : bts));
  }
  return scoreDay(raw, v2);
}

/** RULES_V2_START "YYYY-MM-DD" → tanggal valid atau null (null = semua hari pakai aturan v1). */
export function normalizeRulesStart(raw?: string): string | null {
  const d = (raw || "").trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}
const isV2Day = (date: string, v2Start: string | null) => !!v2Start && date >= v2Start;

export interface DayStat {
  date: string;
  upFloors: number;
  downFloors: number;
  points: number;
  tier: Tier;
  stairTrips: number;
  liftTrips: number;
  checkedIn: boolean; // sudah tap checkpoint LT1-4 hari itu
  v2: boolean; // hari ini memakai aturan v2 (tanpa check-in & koefisien)
}

export interface EmployeeStat {
  emp: Employee;
  isPln: boolean; // true = Pegawai PLN, false = Non-Pegawai (TAD/ICON/dll) — dari kolom unit
  totalPoints: number;
  upFloors: number;
  downFloors: number;
  upFloorsRaw: number; // termasuk sesi TANPA check-in (untuk tampilan "naik" abu-abu)
  downFloorsRaw: number;
  stairTripsRaw: number;
  activeDays: number;
  avgPointsPerDay: number;
  avgUpFloorsPerDay: number;
  avgDownFloorsPerDay: number;
  bestDayPoints: number;
  stairTrips: number;
  liftTrips: number;
  stairShare: number; // 0..1 (tangga / total trip vertikal)
  currentStreak: number;
  longestStreak: number;
  persona: string; // kebiasaan dari streak hari-kerja terpanjang (champion/regular/occasional/rare)
  tier: Tier; // berdasarkan rata2 lantai naik/hari
  live: { floors: number; koef: number; color: string; emoji: string } | null; // sesi berjalan (tap terakhir ≤ ~2 mnt) → badge kedip
  days: DayStat[];
  sessions: Session[]; // seluruh sesi (untuk detail + jejak lantai)
}

export interface HourStat {
  hour: number;
  points: number;
  upFloors: number;
  downFloors: number;
  stairTrips: number;
}

export interface ScoreResult {
  sessions: Session[];
  employeeStats: EmployeeStat[];
  byDate: DayStat[];
  today: string;
  month: string; // kunci siklus yang ditampilkan "YYYY-MM" (bulan tempat siklus dimulai)
  periodStart: string; // tanggal mulai periode "YYYY-MM-DD" (inklusif)
  periodEnd: string; // tanggal akhir periode "YYYY-MM-DD" (inklusif)
  resetDay: number; // hari reset siklus skema lama (1 = bulan kalender)
  scheme: PeriodScheme; // skema periode bertahap (jeda + periode baru)
  phase: "pre" | "pause" | "normal"; // tahap jadwal hari ini (untuk pengumuman di kiosk)
  availableMonths: string[]; // siklus yg ada datanya (untuk filter historis), terbaru dulu
  rules: "v1" | "v2"; // aturan poin periode ini (v2 bila periode memuat hari ≥ RULES_V2_START)
  rulesV2Start: string | null; // tanggal mulai aturan v2 (null = belum diaktifkan)
  todayHourly: HourStat[];
  floorHeat: { building: string; level: string; stair: number; lift: number }[];
  hourly: { hour: number; up: number; down: number }[];
  floorByDate: { building: string; level: string; date: string; stair: number; lift: number }[]; // untuk filter tanggal heatmap
  hourlyByDate: { date: string; hour: number; up: number; down: number }[]; // untuk filter tanggal distribusi jam
  kpi: {
    activeEmployees: number;
    activeEmployeesPln: number; // partisipan aktif Pegawai PLN
    activeEmployeesNon: number; // partisipan aktif Non-Pegawai
    totalEmployees: number;
    participation: number;
    upFloors: number;
    downFloors: number;
    stairSteps: number; // konversi lantai berpoin → total anak tangga (naik+turun)
    totalPoints: number;
    stairTrips: number;
    liftTrips: number;
    stairShare: number;
    // ---- Dampak lift (kapasitas 800 kg) ----
    liftPersonTripsAvoided: number; // orang-perjalanan naik via tangga
    liftRidesAvoided: number; // ≈ orang-trip / kapasitas (10 pax)
    liftLoadAvoidedKgFloor: number; // beban (kg·lantai) tak dibebankan ke lift
    // ---- Energi & emisi lift yang tidak terpakai ----
    energyKwhAvoided: number;
    co2KgAvoided: number;
    // ---- Kalori ----
    caloriesUp: number;
    caloriesDown: number;
    calories: number;
  };
}

// Streak = hari-KERJA aktif berturut-turut. Hari libur (weekend/nasional) TIDAK
// dihitung & tidak memutus streak (mis. aktif Jumat lalu Senin = tetap nyambung).
function streaks(dates: string[]): { current: number; longest: number } {
  const uniq = Array.from(new Set(dates))
    .filter((d) => !isHoliday(d)) // aktivitas di hari libur tak dihitung
    .sort();
  if (!uniq.length) return { current: 0, longest: 0 };
  let longest = 1;
  let run = 1;
  for (let i = 1; i < uniq.length; i++) {
    run = nextWorkday(uniq[i - 1]) === uniq[i] ? run + 1 : 1; // hari-kerja berturut?
    longest = Math.max(longest, run);
  }
  return { current: run, longest };
}

const isNamed = (e: Employee) => {
  const n = (e.name || "").trim();
  return n !== "" && n !== String(e.id).trim();
};

/**
 * Pulihkan tap dari reader yang salah format kartu (lihat CARD_FC_OFFSETS): pegawai TANPA nama
 * ber-id angka N dipetakan ke pegawai BERNAMA yang kartunya N − offset. Bila satu kartu dimiliki
 * >1 id (identitas ganda), pilih id dengan tap terakhir paling baru. Mengembalikan array tap baru.
 */
export function resolveCardAliases(taps: Tap[], employees: Employee[]): Tap[] {
  const byCard = new Map<number, string[]>();
  for (const e of employees) {
    if (!isNamed(e) || !e.card) continue;
    (byCard.get(e.card) ?? byCard.set(e.card, []).get(e.card)!).push(e.id);
  }
  const lastTap = new Map<string, string>();
  for (const t of taps) if ((lastTap.get(t.e) ?? "") < t.t) lastTap.set(t.e, t.t);
  const alias = new Map<string, string>();
  for (const e of employees) {
    if (isNamed(e) || !/^\d+$/.test(String(e.id))) continue;
    const n = Number(e.id);
    for (const off of CARD_FC_OFFSETS) {
      const cands = byCard.get(n - off);
      if (!cands?.length) continue;
      alias.set(e.id, cands.reduce((a, b) => ((lastTap.get(b) ?? "") > (lastTap.get(a) ?? "") ? b : a)));
      break;
    }
  }
  if (!alias.size) return taps;
  return taps.map((t) => (alias.has(t.e) ? { ...t, e: alias.get(t.e)! } : t));
}

/**
 * Koreksi jam reader yang salah (lihat CLOCK_FIXES): jam tap dari reader terdaftar digeser
 * `offsetHours` bila jam tercatat di [from, until). `untilOverride` ("YYYY-MM-DD HH:MM") menimpa
 * `until` semua aturan (dari env CLOCK_FIX_UNTIL, diisi setelah vendor membetulkan jam).
 */
export function applyClockFixes(taps: Tap[], untilOverride?: string, fixes: ClockFix[] = CLOCK_FIXES): Tap[] {
  const until = normalizeEpoch(untilOverride);
  const rules = fixes.map((f) => ({ ...f, devices: new Set(f.devices), until: until ?? f.until }));
  if (!rules.length) return taps;
  return taps.map((t) => {
    for (const r of rules) {
      if (!r.devices.has(t.dev) || t.t < r.from || (r.until && t.t >= r.until)) continue;
      const shifted = new Date(Date.parse(`${t.t}Z`) + r.offsetHours * 3600 * 1000).toISOString().slice(0, 19);
      return { ...t, t: shifted };
    }
    return t;
  });
}

/**
 * Normalisasi PROGRAM_START ("2026-07-22" | "2026-07-22 23:30" | "...T23:30:00")
 * → "YYYY-MM-DDTHH:mm:ss" agar bisa dibandingkan string dgn tap.t (format sama).
 * Return null bila kosong/format tanggal tak valid (aman: tanpa filter, tidak sembunyikan apa pun).
 */
export function normalizeEpoch(raw?: string): string | null {
  if (!raw || !raw.trim()) return null;
  const [d, tm = "00:00:00"] = raw.trim().replace(" ", "T").split("T");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const [hh = "00", mm = "00", ss = "00"] = tm.split(":");
  return `${d}T${hh.padStart(2, "0")}:${mm.padStart(2, "0")}:${ss.padStart(2, "0")}`;
}

export function computeScores(
  taps: Tap[],
  employees: Employee[],
  // month = kunci siklus "YYYY-MM" (default: siklus berjalan); programStart = cutoff reset;
  // resetDay = hari mulai siklus tiap bulan (1 = bulan kalender, mis. 23 = 23→22 bln berikutnya)
  // scheme = skema periode bertahap (menimpa resetDay): jeda + periode baru dgn reset berbeda
  // rulesV2Start = tanggal mulai aturan v2 (tanpa check-in & koefisien); kosong = aturan v1
  opts?: { month?: string; programStart?: string; resetDay?: number; scheme?: PeriodScheme; rulesV2Start?: string }
): ScoreResult {
  const v2Start = normalizeRulesStart(opts?.rulesV2Start);
  // RESET cutoff: abaikan tap sebelum PROGRAM_START. Data lama TETAP di DB, hanya
  // disembunyikan dari seluruh perhitungan (KPI, leaderboard, peta, daftar bulan).
  const epoch = normalizeEpoch(opts?.programStart);
  if (epoch) taps = taps.filter((t) => t.t >= epoch);
  // Kartu tak dikenal ("Unknown card"): tak punya identitas — nama KOSONG, atau nama = nomor
  // kartu (= id). Abaikan seluruh tap-nya → tak dihitung / tak tampil di leaderboard, KPI, peta.
  const namedIds = new Set(
    employees
      .filter((e) => {
        const n = (e.name || "").trim();
        return n !== "" && n !== String(e.id).trim();
      })
      .map((e) => e.id)
  );
  taps = taps.filter((t) => namedIds.has(t.e));
  // PERIODE = siklus menurut skema: sebelum `newStart` reset tiap `resetDay` (mis. 23 → 22 bln
  // berikutnya), sejak `newStart` reset tiap `newResetDay`. Masa JEDA tidak dihitung sama sekali.
  const resetDay = Math.min(28, Math.max(1, Math.floor(opts?.resetDay || 1)));
  const scheme = opts?.scheme ?? simpleScheme(resetDay);
  taps = taps.filter((t) => !inPause(dateKey(t.t), scheme));
  const nowWibM = new Date(Date.now() + 7 * 3600 * 1000);
  const todayStr = `${nowWibM.getUTCFullYear()}-${String(nowWibM.getUTCMonth() + 1).padStart(2, "0")}-${String(nowWibM.getUTCDate()).padStart(2, "0")}`;
  // saat jeda, "periode berjalan" = periode terakhir sebelum jeda (hasil akhir dibekukan)
  const currentCycle = currentPeriodKey(todayStr, scheme);
  const targetMonth = opts?.month || currentCycle; // "kunci" siklus (bulan tempat siklus dimulai)
  const { start: periodStart, end: periodEnd } = periodWindow(targetMonth, scheme);
  // "sekarang" dalam jam WIB (naive-as-UTC) untuk deteksi sesi berjalan
  const nowMsWib = Date.now() + 7 * 3600 * 1000;
  const LIVE_WINDOW_MS = 120 * 1000; // tap terakhir ≤ 2 menit → dianggap sesi sedang berjalan
  // daftar siklus yg ADA datanya (untuk dropdown historis), terbaru dulu
  const availableMonths = Array.from(new Set(taps.filter((t) => t.kind === "stair").map((t) => periodKeyOf(dateKey(t.t), scheme)))).sort().reverse();
  // batasi seluruh perhitungan ke PERIODE (siklus) terpilih
  const monthTaps = taps.filter((t) => { const d = dateKey(t.t); return d >= periodStart && d <= periodEnd; });
  const stairTaps = monthTaps.filter((t) => t.kind === "stair");
  const liftTaps = monthTaps.filter((t) => t.kind === "lift");

  // --- sesi per pegawai per hari ---
  const allSessions: Session[] = [];
  const byEmp = groupBy(stairTaps, (t) => t.e);
  for (const [, ts] of byEmp) {
    const sorted = [...ts].sort((a, b) => (a.t < b.t ? -1 : 1));
    const byDay = groupBy(sorted, (t) => dateKey(t.t));
    for (const [date, dts] of byDay) {
      allSessions.push(...scoreEmpDay(dts, isV2Day(date, v2Start), date >= DUP_TAP_FROM));
    }
  }

  // lift trips per emp per day
  const liftByEmpDay = new Map<string, number>();
  for (const t of liftTaps) {
    const k = `${t.e}|${dateKey(t.t)}`;
    liftByEmpDay.set(k, (liftByEmpDay.get(k) ?? 0) + 1);
  }

  // --- agregasi per pegawai ---
  const employeeStats: EmployeeStat[] = [];
  const sessByEmp = groupBy(allSessions, (s) => s.emp);
  for (const emp of employees) {
    const allEmpSess = sessByEmp.get(emp.id) ?? [];
    // Pegawai tanpa satu pun sesi tangga (mis. tap tunggal yg tak jadi perjalanan)
    // → JANGAN tampilkan baris kosong. Baris muncul begitu ada sesi nyata.
    if (allEmpSess.length === 0) continue;
    const sess = allEmpSess.filter((s) => s.counted);
    const byDay = groupBy(sess, (s) => s.date);
    const days: DayStat[] = [];
    for (const [date, ds] of byDay) {
      const up = ds.filter((s) => s.dir === "up").reduce((a, s) => a + s.floors, 0);
      const down = ds.filter((s) => s.dir === "down").reduce((a, s) => a + s.floors, 0);
      const points = ds.reduce((a, s) => a + s.points, 0);
      days.push({
        date,
        upFloors: up,
        downFloors: down,
        points,
        tier: tierFor(up),
        stairTrips: ds.length,
        liftTrips: liftByEmpDay.get(`${emp.id}|${date}`) ?? 0,
        checkedIn: true, // hari yang muncul di sini pasti sudah check-in (atau aturan v2)
        v2: isV2Day(date, v2Start),
      });
    }
    days.sort((a, b) => (a.date < b.date ? -1 : 1));
    const totalPoints = days.reduce((a, d) => a + d.points, 0);
    const upFloors = days.reduce((a, d) => a + d.upFloors, 0);
    const downFloors = days.reduce((a, d) => a + d.downFloors, 0);
    const stairTrips = sess.length;
    // metrik "raw" = seluruh sesi termasuk yang tanpa check-in (0 poin) — untuk tampilan
    const upFloorsRaw = allEmpSess.filter((s) => s.dir === "up").reduce((a, s) => a + s.floors, 0);
    const downFloorsRaw = allEmpSess.filter((s) => s.dir === "down").reduce((a, s) => a + s.floors, 0);
    const stairTripsRaw = allEmpSess.length;
    const liftTrips = days.reduce((a, d) => a + d.liftTrips, 0);
    const activeDays = days.length;
    const { current, longest } = streaks(days.map((d) => d.date));
    const avgUp = activeDays ? upFloors / activeDays : 0;
    const avgDown = activeDays ? downFloors / activeDays : 0;
    // sesi berjalan: sesi terbaru dgn tap terakhir ≤ 2 menit dari sekarang → badge kedip
    let live: EmployeeStat["live"] = null;
    const lastSess = [...allEmpSess].sort((a, b) => (a.time < b.time ? -1 : 1)).pop();
    if (lastSess && lastSess.steps.length) {
      const lt = lastSess.steps[lastSess.steps.length - 1].t; // "HH:mm:ss"
      const lastMs = Date.parse(`${lastSess.date}T${lt}Z`);
      const age = nowMsWib - lastMs;
      if (age >= 0 && age <= LIVE_WINDOW_MS) {
        const tr = tierFor(lastSess.floors); // ambang: Bronze@6 · Silver@11 · Gold@16 · dst
        live = { floors: lastSess.floors, koef: tr.koef, color: tr.color, emoji: tr.emoji };
      }
    }
    employeeStats.push({
      emp,
      isPln: isPlnEmployee(emp.unit),
      live,
      totalPoints,
      upFloors,
      downFloors,
      upFloorsRaw,
      downFloorsRaw,
      stairTripsRaw,
      activeDays,
      avgPointsPerDay: activeDays ? Math.round(totalPoints / activeDays) : 0,
      avgUpFloorsPerDay: Math.round(avgUp * 10) / 10,
      avgDownFloorsPerDay: Math.round(avgDown * 10) / 10,
      bestDayPoints: days.reduce((a, d) => Math.max(a, d.points), 0),
      stairTrips,
      liftTrips,
      stairShare: stairTrips + liftTrips ? stairTrips / (stairTrips + liftTrips) : 0,
      currentStreak: current,
      longestStreak: longest,
      persona: personaForStreak(longest), // dari streak hari-kerja terpanjang
      tier: levelFor(avgUp, activeDays),
      days,
      sessions: allEmpSess.slice().sort((a, b) => (a.time < b.time ? -1 : 1)),
    });
  }
  employeeStats.sort((a, b) => b.totalPoints - a.totalPoints);

  // --- tren harian BULAN BERJALAN (org-wide) ---
  const nowWib = new Date(Date.now() + 7 * 3600 * 1000); // WIB = UTC+7
  const dateMap = new Map<string, DayStat>();
  for (const s of allSessions) {
    if (!s.counted) continue;
    const d = dateMap.get(s.date) ?? {
      date: s.date,
      upFloors: 0,
      downFloors: 0,
      points: 0,
      tier: tierFor(0),
      stairTrips: 0,
      liftTrips: 0,
      checkedIn: true,
      v2: isV2Day(s.date, v2Start),
    };
    if (s.dir === "up") d.upFloors += s.floors;
    else d.downFloors += s.floors;
    d.points += s.points;
    d.stairTrips += 1;
    dateMap.set(s.date, d);
  }
  for (const t of liftTaps) {
    const d = dateMap.get(dateKey(t.t));
    if (d) d.liftTrips += 1;
  }
  // rangka penuh: tiap tanggal dalam PERIODE (siklus); hari tanpa data → nilai 0
  const byDate: DayStat[] = [];
  for (let date = periodStart; date <= periodEnd; date = dateShift(date, 1)) {
    byDate.push(
      dateMap.get(date) ?? {
        date,
        upFloors: 0,
        downFloors: 0,
        points: 0,
        tier: tierFor(0),
        stairTrips: 0,
        liftTrips: 0,
        checkedIn: false,
        v2: isV2Day(date, v2Start),
      }
    );
  }

  // --- heatmap lantai (traversal tangga vs lift per level) ---
  const heat = new Map<string, { building: string; level: string; stair: number; lift: number }>();
  for (const t of taps) {
    const building = buildingOf(t.dev);
    const key = `${building}|${t.lvl}`;
    const h = heat.get(key) ?? { building, level: t.lvl, stair: 0, lift: 0 };
    if (t.kind === "stair") h.stair += 1;
    else h.lift += 1;
    heat.set(key, h);
  }
  const floorHeat = Array.from(heat.values());

  // heatmap per (lantai, tanggal) — untuk filter interval tanggal di komponen
  const fbdMap = new Map<string, { building: string; level: string; date: string; stair: number; lift: number }>();
  for (const t of monthTaps) {
    const date = dateKey(t.t);
    const building = buildingOf(t.dev);
    const key = `${building}|${t.lvl}|${date}`;
    const e = fbdMap.get(key) ?? { building, level: t.lvl, date, stair: 0, lift: 0 };
    if (t.kind === "stair") e.stair += 1;
    else e.lift += 1;
    fbdMap.set(key, e);
  }
  const floorByDate = Array.from(fbdMap.values());

  // distribusi jam per (tanggal, jam) — untuk filter interval tanggal
  const hbdMap = new Map<string, { date: string; hour: number; up: number; down: number }>();
  for (const s of allSessions) {
    if (!s.counted) continue;
    const key = `${s.date}|${s.hour}`;
    const e = hbdMap.get(key) ?? { date: s.date, hour: s.hour, up: 0, down: 0 };
    if (s.dir === "up") e.up += 1;
    else e.down += 1;
    hbdMap.set(key, e);
  }
  const hourlyByDate = Array.from(hbdMap.values());

  // --- distribusi jam: trip tangga NAIK vs TURUN per jam ---
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, up: 0, down: 0 }));
  for (const s of allSessions) {
    if (!s.counted) continue;
    if (s.dir === "up") hourly[s.hour].up += 1;
    else hourly[s.hour].down += 1;
  }

  // --- HARI INI: ikut tanggal KALENDER (WIB), bukan hari data terakhir ---
  // (kalau belum ada tap hari ini, chart "Hari Ini" tampil kosong dgn tanggal hari ini)
  const today = `${nowWib.getUTCFullYear()}-${String(nowWib.getUTCMonth() + 1).padStart(2, "0")}-${String(nowWib.getUTCDate()).padStart(2, "0")}`;
  const todayHourly: HourStat[] = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    points: 0,
    upFloors: 0,
    downFloors: 0,
    stairTrips: 0,
  }));
  for (const s of allSessions) {
    if (!s.counted || s.date !== today) continue;
    const b = todayHourly[s.hour];
    b.points += s.points;
    if (s.dir === "up") b.upFloors += s.floors;
    else b.downFloors += s.floors;
    b.stairTrips += 1;
  }

  // --- KPI + dampak (berbobot berat badan tiap pegawai) ---
  const bwOf = (_id: string) => IMPACT.avgBodyWeightKg; // berat tetap 60 kg (tanpa bedakan gender)
  const counted = allSessions.filter((s) => s.counted);
  const qualUp = counted.filter((s) => s.dir === "up");
  const upFloors = qualUp.reduce((a, s) => a + s.floors, 0);
  const downFloors = counted
    .filter((s) => s.dir === "down")
    .reduce((a, s) => a + s.floors, 0);
  // Anak tangga: jumlah undakan tiap segmen antar-lantai yang dilewati (dari jejak `steps`),
  // bukan lantai×angka tetap — basement (B2/B1) lebih pendek dari lantai atas.
  let stairSteps = 0;
  for (const s of counted) {
    for (let k = 1; k < s.steps.length; k++) {
      const lo = Math.min(levelIndex(s.steps[k - 1].lvl), levelIndex(s.steps[k].lvl));
      stairSteps += stepsForSegment(lo, s.building);
    }
  }

  let loadKgFloor = 0;
  let calUp = 0;
  let calDn = 0;
  for (const s of counted) {
    const bw = bwOf(s.emp);
    loadKgFloor += s.floors * bw; // beban fisik dipindah (ton·lantai) — info
    if (s.dir === "up") calUp += s.floors * bw * IMPACT.kcalPerKgFloorUp;
    else calDn += s.floors * bw * IMPACT.kcalPerKgFloorDown;
  }
  // Emisi (ISO 25745-2): tiap sesi tangga = 1 perjalanan lift dihindari
  const liftTripsAvoided = counted.length;
  const energyKwh = (liftTripsAvoided * IMPACT.liftWhPerTrip) / 1000;
  const co2Kg = energyKwh * IMPACT.gridEfKgPerKwh;

  const totalPoints = employeeStats.reduce((a, e) => a + e.totalPoints, 0);
  const stairTrips = counted.length;
  const liftTrips = liftTaps.length;
  const activeList = employeeStats.filter((e) => e.activeDays > 0);
  const activeEmployees = activeList.length;
  const activeEmployeesPln = activeList.filter((e) => e.isPln).length;
  const activeEmployeesNon = activeEmployees - activeEmployeesPln;

  return {
    sessions: allSessions,
    employeeStats,
    byDate,
    today,
    month: targetMonth,
    periodStart,
    periodEnd,
    resetDay: scheme.resetDay,
    scheme,
    phase: schedulePhase(todayStr, scheme),
    availableMonths,
    rules: isV2Day(periodEnd, v2Start) ? "v2" : "v1",
    rulesV2Start: v2Start,
    todayHourly,
    floorHeat,
    hourly,
    floorByDate,
    hourlyByDate,
    kpi: {
      activeEmployees,
      activeEmployeesPln,
      activeEmployeesNon,
      totalEmployees: employeeStats.length, // hanya pegawai dgn sesi nyata (tanpa baris kosong)
      participation: employeeStats.length ? activeEmployees / employeeStats.length : 0,
      upFloors,
      downFloors,
      stairSteps,
      totalPoints,
      stairTrips,
      liftTrips,
      stairShare: stairTrips + liftTrips ? stairTrips / (stairTrips + liftTrips) : 0,
      liftPersonTripsAvoided: liftTripsAvoided,
      liftRidesAvoided: liftTripsAvoided,
      liftLoadAvoidedKgFloor: Math.round(loadKgFloor),
      energyKwhAvoided: Math.round(energyKwh * 100) / 100,
      co2KgAvoided: Math.round(co2Kg * 100) / 100,
      caloriesUp: Math.round(calUp),
      caloriesDown: Math.round(calDn),
      calories: Math.round(calUp + calDn),
    },
  };
}

// ============================================================================
// REKAP per pegawai untuk RENTANG TANGGAL bebas (untuk export). Memakai ulang
// deteksi sesi & skoring per-hari yang sama dgn dashboard → angka konsisten.
// ============================================================================
export interface RecapRow {
  rank: number;
  name: string;
  unit: string;
  status: "Pegawai PLN" | "Non-Pegawai";
  activeDays: number;
  upFloors: number;
  downFloors: number;
  stairSteps: number;
  points: number;
  longestStreak: number;
  liftAvoided: number;
  stairTrips: number;
}

/** from/to = "YYYY-MM-DD" (inklusif). programStart = cutoff reset (opsional). */
export function computeRangeRecap(
  taps: Tap[],
  employees: Employee[],
  opts: { from: string; to: string; programStart?: string; rulesV2Start?: string; scheme?: PeriodScheme }
): { rows: RecapRow[]; from: string; to: string; totals: { participants: number; upFloors: number; downFloors: number; stairSteps: number; points: number; liftAvoided: number } } {
  const epoch = normalizeEpoch(opts.programStart);
  if (epoch) taps = taps.filter((t) => t.t >= epoch);
  const v2Start = normalizeRulesStart(opts.rulesV2Start);
  // masa jeda tidak dihitung (sama dengan dashboard)
  if (opts.scheme) {
    const sc = opts.scheme;
    taps = taps.filter((t) => !inPause(dateKey(t.t), sc));
  }
  // buang kartu tak dikenal (nama kosong / nama = id)
  const namedIds = new Set(
    employees.filter((e) => {
      const n = (e.name || "").trim();
      return n !== "" && n !== String(e.id).trim();
    }).map((e) => e.id)
  );
  const { from, to } = opts;
  const inRange = (t: Tap) => {
    const d = dateKey(t.t);
    return d >= from && d <= to;
  };
  const stair = taps.filter((t) => t.kind === "stair" && namedIds.has(t.e) && inRange(t));
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const rows: RecapRow[] = [];
  for (const [id, ts] of groupBy(stair, (t) => t.e)) {
    const emp = empMap.get(id);
    if (!emp) continue;
    const sorted = [...ts].sort((a, b) => (a.t < b.t ? -1 : 1));
    const sessions: Session[] = [];
    for (const [date, dts] of groupBy(sorted, (t) => dateKey(t.t))) {
      sessions.push(...scoreEmpDay(dts, isV2Day(date, v2Start), date >= DUP_TAP_FROM));
    }
    if (sessions.length === 0) continue;
    const counted = sessions.filter((s) => s.counted);
    const upFloors = counted.filter((s) => s.dir === "up").reduce((a, s) => a + s.floors, 0);
    const downFloors = counted.filter((s) => s.dir === "down").reduce((a, s) => a + s.floors, 0);
    const points = counted.reduce((a, s) => a + s.points, 0);
    let steps = 0;
    for (const s of counted)
      for (let k = 1; k < s.steps.length; k++)
        steps += stepsForSegment(Math.min(levelIndex(s.steps[k - 1].lvl), levelIndex(s.steps[k].lvl)), s.building);
    const activeDates = [...new Set(counted.map((s) => s.date))];
    const { longest } = streaks(activeDates);
    rows.push({
      rank: 0,
      name: (emp.name || "").trim() || id,
      unit: (emp.unit || "").trim() || "-",
      status: isPlnEmployee(emp.unit) ? "Pegawai PLN" : "Non-Pegawai",
      activeDays: activeDates.length,
      upFloors,
      downFloors,
      stairSteps: steps,
      points,
      longestStreak: longest,
      liftAvoided: counted.length,
      stairTrips: counted.length,
    });
  }
  rows.sort((a, b) => b.points - a.points || b.stairSteps - a.stairSteps || a.name.localeCompare(b.name));
  rows.forEach((r, i) => (r.rank = i + 1));
  const totals = rows.reduce(
    (t, r) => ({
      participants: t.participants + 1,
      upFloors: t.upFloors + r.upFloors,
      downFloors: t.downFloors + r.downFloors,
      stairSteps: t.stairSteps + r.stairSteps,
      points: t.points + r.points,
      liftAvoided: t.liftAvoided + r.liftAvoided,
    }),
    { participants: 0, upFloors: 0, downFloors: 0, stairSteps: 0, points: 0, liftAvoided: 0 }
  );
  return { rows, from, to, totals };
}
