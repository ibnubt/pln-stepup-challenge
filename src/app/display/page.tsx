import { getScores } from "@/lib/data";
import { BoardKpis } from "@/components/display/board-kpis";
import { BoardLeaderboard } from "@/components/display/board-leaderboard";
import { BoardFloorMap } from "@/components/display/board-floormap";
import { AutoRefresh } from "@/components/display/auto-refresh";
import { FitScreen } from "@/components/display/fit-screen";
import { periodLabel } from "@/lib/utils";
import { LiveBadge } from "@/components/display/schedule-notice";

export const dynamic = "force-dynamic";

// Layar LANDSCAPE — kanvas 1920×1080 di-skala utuh oleh FitScreen (fit semua monitor).
export default async function DisplayPage({ searchParams }: { searchParams: { month?: string } }) {
  const s = await getScores(searchParams?.month);
  const pln = s.employeeStats.filter((e) => e.isPln);
  const non = s.employeeStats.filter((e) => !e.isPln);
  return (
    <FitScreen w={1920} h={1080}>
      <AutoRefresh sec={15} />
      <div className="flex h-full w-full flex-col gap-5 bg-background p-8">
        <header className="flex shrink-0 items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white p-2 shadow-sm ring-1 ring-black/5">
              <img src="/logo-pln.svg" alt="PLN" className="h-full w-full object-contain" />
            </div>
            <div className="leading-tight">
              <h1 className="text-4xl font-extrabold tracking-tight">PLN Step Up Challenge</h1>
              <p className="text-lg text-muted-foreground">
                Gerakan Naik Tangga · Kantor Pusat · <span className="font-semibold text-foreground">Periode {periodLabel(s.periodStart, s.periodEnd)}</span>
              </p>
            </div>
          </div>
          <LiveBadge phase={s.phase} size="lg" />
        </header>

        <div className="h-[200px] shrink-0">
          <BoardKpis kpi={s.kpi} className="grid-cols-6" />
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-3 gap-5">
          <BoardLeaderboard stats={pln} limit={10} title="Pegawai PLN" subtitle="Leaderboard" />
          <BoardLeaderboard stats={non} limit={10} title="Non-Pegawai" subtitle="Leaderboard" />
          <BoardFloorMap data={s.floorByDate} label={periodLabel(s.periodStart, s.periodEnd)} showCheckpoint={s.rules === "v1"} />
        </div>
      </div>
    </FitScreen>
  );
}
