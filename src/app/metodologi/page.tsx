import Link from "next/link";
import { getScores } from "@/lib/data";
import { Card, CardContent, CardHeader, CardTitle, SectionLabel } from "@/components/ui/card";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { fmt, dateLabel, dateLabelLong, dateShift } from "@/lib/utils";
import {
  POINTS_UP_PER_FLOOR,
  POINTS_DOWN_PER_FLOOR,
  TIERS,
  SEC_PER_FLOOR_MIN,
  SEC_PER_FLOOR_MAX,
  DUP_TAP_SEC,
  CHECKPOINT_ZONE,
  IMPACT,
  BUILDINGS,
} from "@/lib/config";
import { ArrowLeft, BookOpen } from "lucide-react";

// —— helper tampilan ——
function Section({
  n,
  title,
  sub,
  children,
}: {
  n: string;
  title: string;
  sub?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="animate-fade-in">
      <CardHeader>
        <CardTitle>
          <SectionLabel>Bagian {n}</SectionLabel>
          <h3 className="text-sm font-semibold">{title}</h3>
          {sub && <p className="mt-0.5 text-[11px] font-normal text-muted-foreground">{sub}</p>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-[12px] leading-relaxed text-muted-foreground">
        {children}
      </CardContent>
    </Card>
  );
}

function F({ children }: { children: React.ReactNode }) {
  return (
    <pre className="tabular overflow-x-auto rounded-lg border border-border bg-muted/40 px-3 py-2 text-[11px] text-foreground">
      {children}
    </pre>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border/50 py-1.5 last:border-0">
      <span className="text-muted-foreground">{k}</span>
      <span className="text-right font-medium text-foreground">{v}</span>
    </div>
  );
}

export const dynamic = "force-dynamic";

export default async function MetodologiPage() {
  const s = await getScores();
  const k = s.kpi;
  const v2 = s.rules === "v2"; // aturan periode berjalan
  const since = s.rulesV2Start; // tanggal mulai aturan v2 (null = belum aktif)
  const sc = s.scheme;
  const resetTxt = (d: number) => (d === 1 ? "reset tiap tanggal 1 (bulan kalender)" : `reset tiap tanggal ${d} (tanggal ${d} sampai ${d - 1} bulan berikutnya)`);
  const periodeTxt =
    sc.pauseStart && sc.newStart
      ? `Sampai ${dateLabelLong(dateShift(sc.pauseStart, -1))}: ${resetTxt(sc.resetDay)}. ` +
        `${dateLabelLong(sc.pauseStart)} sampai ${dateLabelLong(dateShift(sc.newStart, -1))}: jeda, tap tidak dihitung dan layar menampilkan hasil akhir periode terakhir. ` +
        `Mulai ${dateLabelLong(sc.newStart)}: ${resetTxt(sc.newResetDay)}. Leaderboard mulai dari 0 di awal tiap periode.`
      : `${resetTxt(sc.resetDay)}. Leaderboard mulai dari 0 di awal tiap periode.`;
  const gedung = BUILDINGS.map((b) => `${b.name} ${b.levels[0]}–${b.levels[b.levels.length - 1]}`).join(" · ");

  return (
    <div className="min-h-screen">
      {/* top bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/80 backdrop-blur-xl">
        <div className="container flex h-16 items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white p-1.5 shadow-sm ring-1 ring-black/5">
              <img src="/logo-pln.svg" alt="PLN" className="h-full w-full object-contain" />
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-2">
                <h1 className="text-[15px] font-semibold tracking-tight">Metodologi &amp; Rumus</h1>
                <span className="rounded bg-pln-yellow/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-pln-gold">
                  Dokumentasi
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground">Keterangan perhitungan tiap metrik dashboard</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" />
              Dashboard
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="container space-y-4 py-6">
        {/* Intro / alur */}
        <Card className="animate-fade-in">
          <CardContent className="p-5">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <BookOpen className="h-4 w-4 text-primary" />
              Alur perhitungan (pipeline)
            </div>
            <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
              Semua angka di dashboard berasal dari <b className="text-foreground">tap RFID mentah</b>, diproses lewat
              5 tahap berikut. Tidak ada angka yang &quot;dikarang&quot; kecuali yang ditandai eksplisit sebagai
              estimasi.
            </p>
            <div className="mt-3">
              <F>{`RAW TAP (taps.json)
   → [1] Deteksi sesi tangga (rangkai tap berurutan)
   → [2] ${v2 ? "Semua sesi dihitung (tanpa check-in)" : "Cek check-in harian (NAIK LT1→LT2→LT3→LT4) → tentukan hari berpoin"}
   → [3] Skoring poin (${v2 ? "lantai × poin dasar, tanpa koefisien" : "koefisien progresif per-trip"})
   → [4] Agregasi per pegawai / per hari / org
   → [5] KPI + Dampak (energi, emisi, kalori)`}</F>
            </div>
          </CardContent>
        </Card>

        {/* 1. Sumber data */}
        <Section n="1" title="Sumber Data">
          <Row k="Tap RFID reader tangga" v="dari sistem access-control (DB). Tiap tap = 1 pegawai menyentuh reader di 1 lantai · field: waktu, id pegawai, lantai, device, kind (stair/lift)" />
          <Row k="Pegawai" v="id/NIP, nama, unit (organisasi: PLN / TAD / ICON …), nomor kartu" />
          <Row k="Reader tangga" v="Gedung Utama: Tangga Darurat Tengah, 18 reader (B2–LT16) · Gedung 1: Tangga Darurat Timur, 9 reader (LT1–LT9). Gedung ditentukan dari nama reader (diawali &quot;GD 1&quot; = Gedung 1)" />
          <Row k="Periode (rentang data)" v={periodeTxt} />
          <Row k="Data dikecualikan" v="kartu tak dikenal / belum enroll (nama kosong atau nama = nomor kartu) — TIDAK dihitung & TIDAK ditampilkan di leaderboard, KPI, maupun peta" />
          <Row k="Koreksi data reader" v="Reader L9 Tengah (sejak 23 Nov 2026) mengirim nomor kartu bercampur facility code 57; nomor dikembalikan ke pemilik kartunya. Reader Gedung 1 LT1, LT2, LT3, LT7 mencatat jam 12 jam di belakang; jam tapnya ditambah 12 jam. Koreksi dilakukan saat data dibaca, data asli di database tidak diubah." />
          <p className="pt-1">
            Model gedung: <b className="text-foreground">{gedung}</b>. Kode lantai sama di kedua gedung; sesi dan peta
            lantai dipisah per gedung, poin dan leaderboard digabung.
          </p>
        </Section>

        {/* 2. Deteksi sesi */}
        <Section
          n="2"
          title="Deteksi Sesi Tangga"
          sub="Dua tap berurutan digabung jadi satu sesi hanya bila SEMUA aturan terpenuhi."
        >
          <table className="w-full text-[11px]">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="py-1.5 font-semibold">Aturan</th>
                <th className="py-1.5 font-semibold">Syarat</th>
              </tr>
            </thead>
            <tbody className="text-foreground">
              <tr className="border-b border-border/50"><td className="py-1.5 pr-3">Gedung sama</td><td>semua tap dari reader gedung yang sama</td></tr>
              <tr className="border-b border-border/50"><td className="py-1.5 pr-3">Lantai bersebelahan</td><td>|Δlantai| = 1</td></tr>
              <tr className="border-b border-border/50"><td className="py-1.5 pr-3">Jeda wajar</td><td className="tabular">{SEC_PER_FLOOR_MIN}–{SEC_PER_FLOOR_MAX} detik antar-tap</td></tr>
              <tr className="border-b border-border/50"><td className="py-1.5 pr-3">Arah konsisten</td><td>semua naik ATAU semua turun</td></tr>
              <tr className="border-b border-border/50"><td className="py-1.5 pr-3">Tap ganda</td><td className="tabular">tap berulang di lantai yang sama dalam {DUP_TAP_SEC} detik dihitung satu tap (sejak 23 Nov 2026)</td></tr>
              <tr><td className="py-1.5 pr-3">Minimal panjang</td><td>≥ 2 tap (≥ 1 lantai)</td></tr>
            </tbody>
          </table>
          <F>{`jumlah lantai (sesi) = jumlah tap − 1
Jeda > ${SEC_PER_FLOOR_MAX} detik  →  sesi PUTUS, mulai sesi baru`}</F>
          {v2 ? (
            <p>
              <b className="text-foreground">Tanpa check-in:</b> setiap sesi tangga yang lolos aturan di atas langsung
              dapat poin, di gedung mana pun{since && <> (berlaku sejak {dateLabel(since)})</>}.
            </p>
          ) : (
            <p>
              <b className="text-foreground">Aturan check-in:</b> pegawai wajib{" "}
              <b className="text-pln-gold">NAIK melewati seluruh {CHECKPOINT_ZONE.join("→")}</b> dalam satu sesi (tapping{" "}
              {CHECKPOINT_ZONE.join("-")}) minimal sekali (biasanya saat datang pagi). Hanya arah <b>NAIK</b> yang dihitung
              sebagai check-in — <b>turun</b> (4→1) tidak. <b className="text-foreground">Setelah check-in, SEMUA sesi
              tangga hari itu dapat poin</b> (termasuk sesi turun & gerakan antar-lantai atas seperti LT7→LT9). Hari{" "}
              <b className="text-foreground">tanpa check-in → tidak ada poin</b>.
            </p>
          )}
        </Section>

        {/* 3. Poin */}
        <Section n="3" title="Poin Reward" sub={v2 ? "Tanpa koefisien: tiap lantai bernilai sama." : "Koefisien progresif per-trip."}>
          {v2 && (
            <>
              <F>{`Per sesi tangga (semua gedung):
NAIK  n lantai → poin = n × ${POINTS_UP_PER_FLOOR}
TURUN m lantai → poin = m × ${POINTS_DOWN_PER_FLOOR}`}</F>
              <p className="pt-1 text-[11px]">
                <b className="text-foreground">Contoh:</b> naik LT1→LT9 (8 lantai) lalu turun LT9→LT1 (8 lantai) → 8 × {POINTS_UP_PER_FLOOR} + 8 × {POINTS_DOWN_PER_FLOOR} ={" "}
                {fmt(8 * POINTS_UP_PER_FLOOR + 8 * POINTS_DOWN_PER_FLOOR)} poin.
              </p>
            </>
          )}
          {v2 ? (
            <details className="rounded-lg border border-border/60 px-3 py-2">
              <summary className="cursor-pointer text-[11px] font-semibold text-foreground">
                Aturan lama{since && <> (sampai {dateLabel(dateShift(since, -1))})</>}: check-in + koefisien
              </summary>
              <div className="mt-2 space-y-2">
                <p className="text-[11px]">
                  Wajib check-in NAIK {CHECKPOINT_ZONE.join("→")} sekali sehari; tanpa check-in, semua sesi hari itu 0 poin.
                </p>
                  <F>{`Per pegawai, per hari. Sesi diurut waktu.
C = akumulasi lantai NAIK hari itu (mulai 0)

NAIK  n lantai → koef = koefisien(C + n) ; poin = n × ${POINTS_UP_PER_FLOOR} × koef ; lalu C += n
TURUN m lantai → koef = koefisien(C)     ; poin = m × ${POINTS_DOWN_PER_FLOOR} × koef`}</F>
                  <div className="pt-1">
                    <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Koefisien harian (dari lantai naik kumulatif harian)
                    </div>
                    <table className="w-full text-[11px]">
                      <thead>
                        <tr className="border-b border-border text-left text-muted-foreground">
                          <th className="py-1 font-semibold">Tingkat</th>
                          <th className="py-1 text-right font-semibold">Lantai naik/hari</th>
                          <th className="py-1 text-right font-semibold">Koefisien</th>
                        </tr>
                      </thead>
                      <tbody className="tabular text-foreground">
                        {TIERS.map((t) => (
                          <tr key={t.key} className="border-b border-border/50 last:border-0">
                            <td className="py-1" style={{ color: t.color }}>{t.emoji} {t.name}</td>
                            <td className="py-1 text-right">{t.minDaily}–{t.maxDaily === 999 ? "∞" : t.maxDaily}</td>
                            <td className="py-1 text-right">×{t.koef.toFixed(1)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="pt-1 text-[11px]">
                    <b className="text-foreground">Contoh:</b> naik LT1→LT12 saat C sudah 12 → koefisien(23)=×1,8 → 11 × {POINTS_UP_PER_FLOOR} × 1,8 ={" "}
                    {fmt(11 * POINTS_UP_PER_FLOOR * 1.8)} poin.
                  </p>
              </div>
            </details>
          ) : (
            <>
              <F>{`Per pegawai, per hari. Sesi diurut waktu.
C = akumulasi lantai NAIK hari itu (mulai 0)

NAIK  n lantai → koef = koefisien(C + n) ; poin = n × ${POINTS_UP_PER_FLOOR} × koef ; lalu C += n
TURUN m lantai → koef = koefisien(C)     ; poin = m × ${POINTS_DOWN_PER_FLOOR} × koef`}</F>
              <div className="pt-1">
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Koefisien harian (dari lantai naik kumulatif harian)
                </div>
                <table className="w-full text-[11px]">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-1 font-semibold">Tingkat</th>
                      <th className="py-1 text-right font-semibold">Lantai naik/hari</th>
                      <th className="py-1 text-right font-semibold">Koefisien</th>
                    </tr>
                  </thead>
                  <tbody className="tabular text-foreground">
                    {TIERS.map((t) => (
                      <tr key={t.key} className="border-b border-border/50 last:border-0">
                        <td className="py-1" style={{ color: t.color }}>{t.emoji} {t.name}</td>
                        <td className="py-1 text-right">{t.minDaily}–{t.maxDaily === 999 ? "∞" : t.maxDaily}</td>
                        <td className="py-1 text-right">×{t.koef.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="pt-1 text-[11px]">
                <b className="text-foreground">Contoh:</b> naik LT1→LT12 saat C sudah 12 → koefisien(23)=×1,8 → 11 × {POINTS_UP_PER_FLOOR} × 1,8 ={" "}
                {fmt(11 * POINTS_UP_PER_FLOOR * 1.8)} poin.
              </p>
            </>
          )}
        </Section>

        {/* 4. Badge pegawai */}
        <Section n="4" title="Badge Pegawai (di leaderboard & detail)" sub={v2 ? "Tanda kebiasaan; tidak mengubah poin." : "BEDA dari koefisien harian."}>
          <F>{`Badge = fungsi( rata-rata lantai naik / hari aktif )
        dengan GUARD konsistensi:
        1 hari aktif → maks Bronze · 2 → Silver · 3 → Gold
        4 → Platinum · 5+ → Champion`}</F>
          <table className="w-full text-[11px]">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="py-1 font-semibold">Badge</th>
                <th className="py-1 text-right font-semibold">Rata-rata lantai naik/hari</th>
              </tr>
            </thead>
            <tbody className="tabular text-foreground">
              {TIERS.map((t) => (
                <tr key={t.key} className="border-b border-border/50 last:border-0">
                  <td className="py-1" style={{ color: t.color }}>{t.emoji} {t.name}</td>
                  <td className="py-1 text-right">≥ {t.minAvg}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[11px]">
            Guard mencegah &quot;1 hari banyak naik → langsung Champion&quot;. Badge butuh konsistensi hari aktif.
          </p>
        </Section>

        {/* 5. KPI cards */}
        <Section n="5" title="KPI (kartu ringkasan atas)" sub="Rumus tiap kartu + contoh dari data saat ini.">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="py-1.5 font-semibold">KPI</th>
                <th className="py-1.5 font-semibold">Rumus</th>
                <th className="py-1.5 text-right font-semibold">Nilai</th>
              </tr>
            </thead>
            <tbody className="align-top text-foreground">
              <tr className="border-b border-border/50">
                <td className="py-1.5 pr-2">Pegawai Aktif</td>
                <td className="py-1.5 pr-2 text-muted-foreground">pegawai dengan ≥ 1 hari sesi valid; partisipasi = aktif ÷ total</td>
                <td className="tabular py-1.5 text-right">{fmt(k.activeEmployees)} ({Math.round(k.participation * 100)}%)</td>
              </tr>
              <tr className="border-b border-border/50">
                <td className="py-1.5 pr-2">Lantai Naik / Turun</td>
                <td className="py-1.5 pr-2 text-muted-foreground">Σ lantai sesi valid per arah</td>
                <td className="tabular py-1.5 text-right">{fmt(k.upFloors)} / {fmt(k.downFloors)}</td>
              </tr>
              <tr className="border-b border-border/50">
                <td className="py-1.5 pr-2">Jumlah Anak Tangga</td>
                <td className="py-1.5 pr-2 text-muted-foreground">konversi lantai berpoin → undakan: B2–B1 20, B1–LT1 24, antar-lantai atas 27 (Gedung 1: 27 per lantai, sementara)</td>
                <td className="tabular py-1.5 text-right">{fmt(k.stairSteps)}</td>
              </tr>
              <tr className="border-b border-border/50">
                <td className="py-1.5 pr-2">Total Poin</td>
                <td className="py-1.5 pr-2 text-muted-foreground">Σ poin seluruh pegawai (lihat Bagian 3)</td>
                <td className="tabular py-1.5 text-right">{fmt(k.totalPoints)}</td>
              </tr>
              <tr className="border-b border-border/50">
                <td className="py-1.5 pr-2">Perjalanan Lift Dihindari</td>
                <td className="py-1.5 pr-2 text-muted-foreground">jumlah sesi tangga berpoin{v2 ? "" : " (hari check-in)"} <span className="text-[hsl(var(--warning))]">(per-sesi, batas atas)</span></td>
                <td className="tabular py-1.5 text-right">{fmt(k.liftRidesAvoided)} kali</td>
              </tr>
              <tr className="border-b border-border/50">
                <td className="py-1.5 pr-2">CO₂ Dihindari</td>
                <td className="py-1.5 pr-2 text-muted-foreground">sesi × {IMPACT.liftWhPerTrip} Wh × {IMPACT.gridEfKgPerKwh} (lihat Bagian 6)</td>
                <td className="tabular py-1.5 text-right">{fmt(k.co2KgAvoided, 2)} kg</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-2">Kalori Terbakar</td>
                <td className="py-1.5 pr-2 text-muted-foreground">Σ (lantai × berat × kkal/kg) (lihat Bagian 6)</td>
                <td className="tabular py-1.5 text-right">{fmt(k.calories)} kkal</td>
              </tr>
            </tbody>
          </table>
        </Section>

        {/* 6. Dampak */}
        <Section n="6" title="Dampak Program — Lift · Emisi · Kalori" sub="Rincian rumus + sumber tiap angka.">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">A. Perjalanan Lift Dihindari</div>
          <F>{`Perjalanan Lift Dihindari = jumlah sesi tangga berpoin, naik+turun${v2 ? "" : " (hari check-in)"} = ${fmt(k.liftRidesAvoided)} kali`}</F>
          <p className="text-[11px]">
            ⚠️ Asumsi <b className="text-foreground">1 sesi = 1 perjalanan lift</b> (okupansi belum dikoreksi → batas
            atas). Koreksi lanjutan = bagi okupansi (orang per perjalanan lift).
          </p>

          <div className="pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">B. Emisi CO₂</div>
          <F>{`Energi (kWh) = jumlah perjalanan × ${IMPACT.liftWhPerTrip} Wh ÷ 1000   ← konversi Wh → kWh
             = ${fmt(k.liftRidesAvoided)} × ${IMPACT.liftWhPerTrip} ÷ 1000 = ${fmt(k.energyKwhAvoided, 2)} kWh
Emisi        = Energi (kWh) × ${IMPACT.gridEfKgPerKwh} kg CO₂/kWh
             = ${fmt(k.energyKwhAvoided, 2)} × ${IMPACT.gridEfKgPerKwh} = ${fmt(k.co2KgAvoided, 2)} kg CO₂`}</F>
          <Row k="20 Wh/perjalanan" v={<span>ACEEE (Sachs 2005): 1.900 kWh/th ÷ 100.000 trip ≈ 19 Wh</span>} />
          <Row k={`${IMPACT.gridEfKgPerKwh} kg CO₂/kWh`} v="proyeksi emisi grid nasional 2025 (773 g/kWh; turun s/d 2060)" />

          <div className="pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">C. Kalori</div>
          <F>{`Naik  : Σ (lantai × berat) × ${IMPACT.kcalPerKgFloorUp} kcal/kg/lantai = ${fmt(k.caloriesUp)} kcal
Turun : Σ (lantai × berat) × ${IMPACT.kcalPerKgFloorDown} kcal/kg/lantai = ${fmt(k.caloriesDown)} kcal
Total = ${fmt(k.calories)} kkal`}</F>
          <Row k="Berat badan" v={`tetap ${IMPACT.avgBodyWeightKg} kg untuk semua peserta — rujukan Kemenkes AKG 2019 (Permenkes 28/2019)`} />
        </Section>

        {/* 7. Grafik */}
        <Section n="7" title="Grafik &amp; Visual">
          <Row k="Tren Periode Berjalan" v="bar Poin (sumbu kiri) + garis Lantai Naik/Turun (sumbu kanan) per hari dalam siklus (23–22); toggle 'Hari Ini' = per jam tanggal berjalan" />
          <Row k="Distribusi Jam" v="jumlah sesi tangga NAIK vs TURUN per jam" />
          <Row k="Peta Vertikal Gedung" v={`jumlah tap tangga per lantai, per gedung berdampingan (${gedung}); skala bar sama untuk semua gedung${v2 ? "" : `; zona ${CHECKPOINT_ZONE.join("–")} disorot`}`} />
          <Row k="Distribusi Badge" v="jumlah pegawai aktif per badge (lihat Bagian 4)" />
          <Row k="Leaderboard" v="urut poin; filter Pegawai PLN / Non-Pegawai; Streak = hari-kerja aktif beruntun" />
        </Section>

        {/* 8. Referensi */}
        <Section n="8" title="Referensi &amp; Sumber Resmi">
          <Row k="Energi lift (20 Wh/perjalanan)" v="ACEEE — Sachs, H. (2005), Opportunities for Elevator Energy Efficiency Improvements" />
          <Row k="Faktor emisi (0,773 kg/kWh)" v="proyeksi emisi grid nasional 2025 — 773 g/kWh (−6% 2030 · −37% 2040 · −75% 2050 · −100% 2060)" />
          <Row k="Berat badan (asumsi)" v={`${IMPACT.avgBodyWeightKg} kg untuk semua peserta — Kemenkes AKG 2019 (Permenkes No. 28/2019)`} />
          <Row k="Peta lantai gedung" v="Door Config Report (159 reader, B2–LT15) + daftar reader tangga (stair_reader): Gedung Utama 18, Gedung 1 9" />
          <Row k="Metode energi lift" v="ISO 25745-2:2015 (kerangka running + standby)" />
        </Section>

        {/* 9. Catatan */}
        <Card className="animate-fade-in border-[hsl(var(--warning))]/30 bg-[hsl(var(--warning))]/[0.05]">
          <CardContent className="p-5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[hsl(var(--warning))]">
              Catatan &amp; Keterbatasan
            </div>
            <ul className="mt-2 list-disc space-y-1.5 pl-4 text-[12px] text-muted-foreground">
              <li>Data berasal dari <b className="text-foreground">tap RFID nyata</b> sistem access-control (rpt_trx), disinkron near-realtime ke dashboard.</li>
              <li>
                <b className="text-foreground">CO₂ per-sesi = batas atas</b> — mengasumsikan tiap orang naik lift
                sendiri. Angka akan turun bila dikoreksi okupansi (orang/perjalanan).
              </li>
              <li>
                <b className="text-foreground">20 Wh/perjalanan</b> = rata-rata studi ACEEE (lift low-rise). Untuk
                presisi, ganti dengan energi reference-cycle (E_rc) lift PLN Pusat yang diukur.
              </li>
              <li>Semua konstanta terpusat di <span className="tabular">src/lib/config.ts</span> (IMPACT) — mudah disetel.</li>
            </ul>
          </CardContent>
        </Card>

        <footer className="py-6 text-center text-[11px] text-muted-foreground">
          PLN Wellness · Metodologi &amp; Rumus Perhitungan — dokumentasi transparan tiap metrik dashboard.
        </footer>
      </main>
    </div>
  );
}
