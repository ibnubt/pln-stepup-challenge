// ============================================================================
// Model gedung PLN Pusat + parameter program "Naik Tangga"
// Sumber lantai: Door Config Report.csv (159 reader, mencakup B2..LT15).
// ============================================================================

/** Urutan level dari bawah ke atas (18 level: B2,B1,LT1..LT16). Index dipakai untuk hitung jumlah lantai. */
export const LEVELS = [
  "B2", "B1", "LT1", "LT2", "LT3", "LT4", "LT5", "LT6", "LT7", "LT8",
  "LT9", "LT10", "LT11", "LT12", "LT13", "LT14", "LT15", "LT16",
] as const;

export type Level = (typeof LEVELS)[number];

export const LEVEL_LABEL: Record<Level, string> = {
  B2: "Basement 2",
  B1: "Basement 1",
  LT1: "Lantai 1 (Dasar)",
  LT2: "Lantai 2",
  LT3: "Lantai 3",
  LT4: "Lantai 4",
  LT5: "Lantai 5",
  LT6: "Lantai 6",
  LT7: "Lantai 7",
  LT8: "Lantai 8",
  LT9: "Lantai 9",
  LT10: "Lantai 10",
  LT11: "Lantai 11",
  LT12: "Lantai 12",
  LT13: "Lantai 13",
  LT14: "Lantai 14",
  LT15: "Lantai 15",
  LT16: "Lantai 16",
};

export const levelIndex = (l: Level | string) => LEVELS.indexOf(l as Level);

// ---- Alias nomor kartu (reader salah format) ----
// Sejak 23 Nov 2026 reader "L9 Tangga Darurat Tengah" mengirim nomor kartu yang masih bercampur
// facility code 57 (nomor = kartu asli + 57 × 65536), sehingga tak cocok ke identitas mana pun.
// Saat data dibaca, kartu tanpa nama bernomor N dipetakan ke pegawai bernama dengan kartu N − offset.
// Tanpa menulis ke DB; aman bila reader sudah dibetulkan (tak ada lagi nomor seperti ini).
export const CARD_FC_OFFSETS = [57 * 65536]; // 3.735.552

// ---- Koreksi jam reader ----
// Reader Gedung 1 LT1, LT2, LT3, LT7 mencatat jam 12 jam di belakang sejak dipasang (22 Nov 2026):
// tap Senin pagi tercatat Minggu malam; 96% tap tercatat di luar jam 07-17 (reader lain sekitar 17%).
// Saat data dibaca, jam tap reader ini ditambah `offsetHours` bila jam tercatat di [from, until).
// `until` = waktu vendor membetulkan jam (null = masih salah); bisa ditimpa env CLOCK_FIX_UNTIL.
export interface ClockFix {
  devices: string[];
  offsetHours: number;
  from: string; // "YYYY-MM-DDTHH:mm:ss" (jam tercatat)
  until: string | null;
}
export const CLOCK_FIXES: ClockFix[] = [
  {
    devices: [
      "GD 1 TANGGA DARURAT TIMUR LT 1",
      "GD 1 TANGGA DARURAT TIMUR LT 2",
      "GD 1 TANGGA DARURAT TIMUR LT 3",
      "GD 1 TANGGA DARURAT TIMUR LT 7",
    ],
    offsetHours: 12,
    from: "2026-11-21T00:00:00",
    until: null,
  },
];

// ---- Gedung ----
// Gedung ditentukan dari nama reader (taps.device = sourcename). Sesi naik/turun dideteksi
// PER GEDUNG (tap Gedung 1 LT3 lalu Gedung Utama LT4 bukan satu perjalanan).
// Kode lantai (LT1, LT2, ...) sama di semua gedung; index tetap dari LEVELS.
export interface Building {
  key: string;
  name: string;
  levels: Level[]; // lantai yang punya reader tangga (bawah → atas)
  stepsPerFloor: number; // anak tangga per lantai di atas LT1
}
export const BUILDINGS: Building[] = [
  { key: "UTAMA", name: "Gedung Utama", levels: [...LEVELS], stepsPerFloor: 27 }, // Tangga Darurat Tengah, B2–LT16
  // Tangga Darurat Timur GD 1, LT1–LT9. Anak tangga per lantai SEMENTARA 27 (belum dikonfirmasi GA).
  {
    key: "G1",
    name: "Gedung 1",
    levels: ["LT1", "LT2", "LT3", "LT4", "LT5", "LT6", "LT7", "LT8", "LT9"],
    stepsPerFloor: 27,
  },
];
export const DEFAULT_BUILDING = "UTAMA";
/** Gedung dari nama reader: diawali "GD 1" → Gedung 1, selain itu Gedung Utama. */
export function buildingOf(device: string | null | undefined): string {
  return /^\s*GD\s*1\b/i.test(device || "") ? "G1" : DEFAULT_BUILDING;
}
export const buildingName = (key: string) => BUILDINGS.find((b) => b.key === key)?.name ?? key;

/** Zona checkpoint reward yang WAJIB dilewati (LT1–LT4). */
export const CHECKPOINT_ZONE: Level[] = ["LT1", "LT2", "LT3", "LT4"];
export const CHECKPOINT_MIN_IDX = levelIndex("LT1");
export const CHECKPOINT_MAX_IDX = levelIndex("LT4");

/** Lift hanya melayani LT1..LT16 (bukan basement). */
export const LIFT_MIN_IDX = levelIndex("LT1");
export const LIFT_MAX_IDX = levelIndex("LT16");

// ---- Konversi anak tangga (jumlah undakan per segmen antar-lantai) ----
// Basement lebih pendek dari lantai atas. Nilai lantai tetap tersimpan; ini hanya konversi.
export const STEPS_B2_B1 = 20; // B2 ↔ B1
export const STEPS_B1_LT1 = 24; // B1 ↔ LT1
export const STEPS_PER_FLOOR = 27; // LT1 ↔ LT2 dan seterusnya ke atas
/** Jumlah anak tangga 1 segmen antar-lantai bersebelahan (pakai index level TERBAWAH dari pasangan). */
export function stepsForSegment(loIdx: number, building: string = DEFAULT_BUILDING): number {
  if (loIdx <= levelIndex("B2")) return STEPS_B2_B1; // 0: B2↔B1
  if (loIdx === levelIndex("B1")) return STEPS_B1_LT1; // 1: B1↔LT1
  return BUILDINGS.find((b) => b.key === building)?.stepsPerFloor ?? STEPS_PER_FLOOR; // ≥2: LT1↔LT2 dst
}

// ---- Poin dasar ----
export const POINTS_UP_PER_FLOOR = 100;
export const POINTS_DOWN_PER_FLOOR = 50;

// ---- Validasi sesi tangga (anti-curang) ----
export const SEC_PER_FLOOR_MIN = 4;
export const SEC_PER_FLOOR_MAX = 90;
// Tap ganda: tap berulang di lantai yang SAMA dengan jeda <= DUP_TAP_SEC dari tap sebelumnya
// dianggap satu tap (reader membaca kartu dua kali / pengguna menempel ulang). Tanpa ini,
// perjalanan terpotong (LT1->LT3 + LT3->LT12) dan check-in LT1->LT4 gagal -> poin hari itu 0.
export const DUP_TAP_SEC = 30;
// Berlaku untuk tap mulai tanggal ini; periode sebelumnya tetap seperti yang sudah diumumkan.
export const DUP_TAP_FROM = "2026-11-23";

// ============================================================================
// TIER / LEVEL
// Dua konsep berbeda memakai nama & warna yang sama:
//  (1) TIER KOEFISIEN  — dari lantai NAIK kumulatif dalam 1 HARI → pengali 1.0–2.0
//  (2) LEVEL PEGAWAI    — dari rata-rata lantai naik / hari aktif → badge peringkat
// ============================================================================
export interface Tier {
  key: string;
  name: string;
  emoji: string;
  koef: number;
  minDaily: number; // ambang lantai-naik kumulatif harian (untuk koefisien)
  maxDaily: number; // batas atas (tampilan)
  minAvg: number; // ambang rata-rata lantai-naik/hari (untuk level pegawai)
  color: string;
}

export const TIERS: Tier[] = [
  { key: "starter", name: "Starter", emoji: "🟢", koef: 1.0, minDaily: 0, maxDaily: 5, minAvg: 0, color: "#64748b" },
  { key: "bronze", name: "Bronze", emoji: "🥉", koef: 1.2, minDaily: 6, maxDaily: 10, minAvg: 3, color: "#c2803f" },
  { key: "silver", name: "Silver", emoji: "🥈", koef: 1.4, minDaily: 11, maxDaily: 15, minAvg: 5, color: "#9aa7b5" },
  { key: "gold", name: "Gold", emoji: "🥇", koef: 1.6, minDaily: 16, maxDaily: 20, minAvg: 8, color: "#f5a623" },
  { key: "platinum", name: "Platinum", emoji: "💎", koef: 1.8, minDaily: 21, maxDaily: 30, minAvg: 11, color: "#38bdf8" },
  { key: "champion", name: "Champion", emoji: "🏆", koef: 2.0, minDaily: 31, maxDaily: 999, minAvg: 15, color: "#ffcb05" },
];

/** Tier koefisien untuk lantai-naik kumulatif harian (gap-free). */
export function tierFor(dailyFloors: number): Tier {
  const f = Math.max(0, dailyFloors);
  let out = TIERS[0];
  for (const t of TIERS) if (f >= t.minDaily) out = t;
  return out;
}
export const koefFor = (dailyFloors: number) => tierFor(dailyFloors).koef;

/**
 * Level pegawai: dari rata-rata lantai-naik/hari aktif (gap-free) DAN konsistensi.
 * Level tinggi perlu cukup hari aktif — cegah "1 hari banyak naik → langsung Champion".
 *   1 hari aktif → maks Bronze · 2 → Silver · 3 → Gold · 4 → Platinum · 5+ → Champion
 */
export function levelFor(avgUpPerDay: number, activeDays = 99): Tier {
  const a = Math.max(0, avgUpPerDay);
  let baseIdx = 0;
  for (let i = 0; i < TIERS.length; i++) if (a >= TIERS[i].minAvg) baseIdx = i;
  const allowedMax = Math.min(TIERS.length - 1, Math.max(1, activeDays));
  return TIERS[Math.min(baseIdx, allowedMax)];
}

// ============================================================================
// ORGANISASI — Pegawai PLN vs Non-Pegawai (TAD, ICON, dll)
// Klasifikasi dari kolom organisasi/unit. Bila unit memuat salah satu keyword
// di bawah → dianggap NON-pegawai. Sesuaikan daftarnya dengan data nyata.
// ============================================================================
export const NON_PLN_KEYWORDS = ["TAD", "ICON", "PJP", "OUTSOURC", "ALIH DAYA", "VENDOR", "MITRA", "KOPERASI"];
export function isPlnEmployee(unit: string | null | undefined): boolean {
  const u = (unit || "").toUpperCase();
  return !NON_PLN_KEYWORDS.some((k) => u.includes(k));
}
export const ORG_LABEL: Record<string, string> = { pln: "Pegawai PLN", non: "Non-Pegawai" };

// ============================================================================
// PERSONA — kebiasaan pakai tangga (arketipe perilaku pada data)
// ============================================================================
export const PERSONA_LABEL: Record<string, string> = {
  champion: "Pegiat Tangga",
  regular: "Rutin",
  occasional: "Kadang",
  rare: "Jarang",
};
export const PERSONA_DESC: Record<string, string> = {
  champion: "Streak hari-kerja 7+ (Pegiat Tangga)",
  regular: "Streak hari-kerja 5–6 (Rutin)",
  occasional: "Streak hari-kerja 3–4 (Kadang)",
  rare: "Streak hari-kerja 1–2 (Jarang)",
};

// Hari libur nasional (WIB) — weekend (Sabtu/Minggu) otomatis libur.
// Tambahkan tanggal cuti/libur nasional "YYYY-MM-DD" di sini bila perlu.
export const HOLIDAYS = new Set<string>([
  // contoh: "2026-01-01", "2026-03-19",
]);

// Persona = kebiasaan, dihitung dari STREAK HARI-KERJA aktif terpanjang
// (hari libur tidak dihitung & tidak memutus streak). Ambang kelipatan 2:
//   Jarang 1–2 · Kadang 3–4 · Rutin 5–6 · Pegiat 7+
export function personaForStreak(streak: number): string {
  if (streak >= 7) return "champion"; // Pegiat Tangga
  if (streak >= 5) return "regular"; // Rutin
  if (streak >= 3) return "occasional"; // Kadang
  return "rare"; // 0–2 → Jarang
}

// ============================================================================
// PARAMETER DAMPAK LIFT — model ISO 25745-2 (per-perjalanan)
// Tiap sesi tangga (naik/turun) = 1 perjalanan lift yang dihindari.
// Energi listrik per perjalanan lift 800 kg traksi ≈ 20 Wh — diskala dari
// contoh ISO 25745-2 (lift traksi ~25–28 Wh/perjalanan). Emisi = energi × grid.
// Ref: ISO 25745-2:2015 · EN ISO 25745-1:2012 · VDI 4707-1 · ACEEE.
// ============================================================================
export const IMPACT = {
  liftCapacityKg: 800, // kapasitas rated lift PLN Pusat
  liftWhPerTrip: 20, // Wh per PERJALANAN KABIN — ACEEE (Sachs 2005): 1.900 kWh/th ÷ 100.000 trip ≈ 19 Wh
  liftEnergyRef: "ACEEE 2005 (Sachs)",
  liftWhPerTripNote: "≈19 Wh/perjalanan · ACEEE 2005",
  avgBodyWeightKg: 60, // berat badan tetap 60 kg untuk perhitungan kalori (tanpa bedakan gender)
  gridEfKgPerKwh: 0.773, // proyeksi emisi grid nasional 2025 = 773 g/kWh
  gridEfSource: "grid 2025 · 773 g/kWh",
  floorHeightM: 3.5, // tinggi antar-lantai (m) — untuk info beban
  // Kalori (per kg berat badan per lantai naik/turun):
  kcalPerKgFloorUp: 0.11,
  kcalPerKgFloorDown: 0.045,
};

/**
 * Proyeksi faktor emisi grid (kg CO₂/kWh) — menurun s/d 2060.
 * 2025 = 773 g/kWh · −6% (2030) · −37% (2040) · −75% (2050) · −100% (2060).
 * Dipakai bila ingin proyeksi emisi antar-tahun.
 */
export const GRID_EF_TRAJECTORY: Record<number, number> = {
  2025: 0.773,
  2030: 0.727,
  2040: 0.487,
  2050: 0.193,
  2060: 0.0,
};

