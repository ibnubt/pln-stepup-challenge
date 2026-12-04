import { Megaphone } from "lucide-react";
import { dateLabelLong, dateShift, periodKeyOf, periodWindow, type PeriodScheme } from "@/lib/utils";

/**
 * Pengumuman jadwal di kiosk (otomatis dari skema periode):
 *  - "pre"   : sebelum jeda  → periode ini berakhir + perhitungan baru mulai tanggal X
 *  - "pause" : masa jeda     → periode telah berakhir, layar = hasil akhir, periode baru mulai X
 * Tahap "normal" tidak menampilkan apa pun.
 */
export function ScheduleNotice({ phase, scheme }: { phase: "pre" | "pause" | "normal"; scheme: PeriodScheme }) {
  if (phase === "normal" || !scheme.pauseStart) return null;
  const lastDay = dateShift(scheme.pauseStart, -1);
  const last = periodWindow(periodKeyOf(lastDay, scheme), scheme);
  const next = scheme.newStart ? dateLabelLong(scheme.newStart) : null;

  const title = phase === "pre" ? "Pengumuman" : "Periode telah berakhir";
  const body =
    phase === "pre"
      ? `Periode ini berakhir ${dateLabelLong(lastDay)}.` +
        (next ? ` Mulai ${next} berlaku periode baru dengan perhitungan poin baru.` : "")
      : `Periode ${dateLabelLong(last.start)} sampai ${dateLabelLong(last.end)} telah berakhir. Yang tampil di layar adalah hasil akhir.` +
        (next ? ` Periode baru dengan perhitungan poin baru dimulai ${next}.` : "");

  return (
    <div className="flex shrink-0 items-center gap-5 rounded-2xl border-2 border-primary/40 bg-primary/10 px-6 py-5">
      <Megaphone className="h-12 w-12 shrink-0 text-primary" />
      <div className="min-w-0">
        <div className="text-xl font-bold uppercase tracking-wider text-primary">{title}</div>
        <p className="mt-1 text-2xl font-semibold leading-snug text-foreground">{body}</p>
      </div>
    </div>
  );
}

/** Badge status di header layar publik: LIVE, atau HASIL AKHIR saat jeda. */
export function LiveBadge({ phase, size = "lg" }: { phase: "pre" | "pause" | "normal"; size?: "lg" | "md" }) {
  const pad = size === "lg" ? "px-5 py-3 text-lg" : "px-4 py-2.5 text-base";
  if (phase === "pause") {
    return (
      <span className={`flex items-center gap-2.5 rounded-xl border border-pln-gold/40 bg-pln-gold/10 font-semibold text-pln-gold ${pad}`}>
        HASIL AKHIR
      </span>
    );
  }
  return (
    <span className={`flex items-center gap-2.5 rounded-xl border border-[hsl(var(--success))]/30 bg-[hsl(var(--success))]/10 font-semibold text-[hsl(var(--success))] ${pad}`}>
      <span className="relative flex h-3 w-3">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[hsl(var(--success))] opacity-75" />
        <span className="relative inline-flex h-3 w-3 rounded-full bg-[hsl(var(--success))]" />
      </span>
      LIVE
    </span>
  );
}
