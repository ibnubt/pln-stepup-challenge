import { getScores } from "@/lib/data";
import { BoardKpis } from "@/components/display/board-kpis";
import { BoardLeaderboard } from "@/components/display/board-leaderboard";
import { BoardFloorMap } from "@/components/display/board-floormap";
import { AutoRefresh } from "@/components/display/auto-refresh";
import { FitScreen } from "@/components/display/fit-screen";
import { RunningText } from "@/components/display/running-text";
import { periodLabel } from "@/lib/utils";
import { ScheduleNotice, LiveBadge } from "@/components/display/schedule-notice";

export const dynamic = "force-dynamic";

// Layar PORTRAIT (kiosk) — kanvas 1080×1920 di-skala utuh oleh FitScreen.
export default async function KioskPage({ searchParams }: { searchParams: { month?: string } }) {
  const s = await getScores(searchParams?.month);
  const pln = s.employeeStats.filter((e) => e.isPln);
  const non = s.employeeStats.filter((e) => !e.isPln);
  return (
    <FitScreen w={1080} h={1920}>
      <AutoRefresh sec={15} />
      <div className="flex h-full w-full flex-col gap-5 bg-background p-8">
        <header className="flex shrink-0 items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white p-2 shadow-sm ring-1 ring-black/5">
              <img src="/logo-pln.svg" alt="PLN" className="h-full w-full object-contain" />
            </div>
            <div className="leading-tight">
              <h1 className="text-3xl font-extrabold tracking-tight">PLN Step Up Challenge</h1>
              <p className="text-base text-muted-foreground">
                Gerakan Naik Tangga · <span className="font-semibold text-foreground">Periode {periodLabel(s.periodStart, s.periodEnd)}</span>
              </p>
            </div>
          </div>
          <LiveBadge phase={s.phase} size="md" />
        </header>

        <ScheduleNotice phase={s.phase} scheme={s.scheme} />

        <div className="h-[440px] shrink-0">
          <BoardKpis kpi={s.kpi} className="grid-cols-2" />
        </div>

        <div className="grid min-h-0 grid-cols-2 gap-5" style={{ flex: "1.35 1 0%" }}>
          <BoardLeaderboard stats={pln} limit={10} title="Pegawai PLN" subtitle="Leaderboard" />
          <BoardLeaderboard stats={non} limit={10} title="Non-Pegawai" subtitle="Leaderboard" />
        </div>
        <div className="min-h-0" style={{ flex: "1 1 0%" }}>
          <BoardFloorMap data={s.floorByDate} label={periodLabel(s.periodStart, s.periodEnd)} showCheckpoint={s.rules === "v1"} />
        </div>
        <RunningText text="Perhatian khusus untuk Ibu hamil, lansia, penyandang disabilitas, dan pengguna dengan kondisi kesehatan tertentu harap berhati-hati saat menggunakan tangga." />
      </div>
    </FitScreen>
  );
}
