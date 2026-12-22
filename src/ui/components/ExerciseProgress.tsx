// Per-exercise progress: est. 1RM, best set and volume over time, plus the session list.
import { useMemo, useState } from "react";
import { exerciseSeries } from "../../core/progress";
import { loadFactor } from "../../core/volume";
import type { Exercise } from "../../core/types";
import { fmtNum } from "../../core/util";
import { dayLabel, BarChart, LineChart } from "./Charts";
import { Seg } from "./Controls";
import { loadSuffix } from "../format";
import { useStore } from "../store";

type Metric = "e1rm" | "best" | "volume";

export function ExerciseProgress({ ex, from }: { ex: Exercise; from?: string | null }) {
  const { finished, settings: { units } } = useStore();
  // Assisted machines: the weight is help, so no estimated max (best set = least help)
  const [m, setM] = useState<Metric>(ex.assisted ? "best" : "e1rm");
  const series = useMemo(() => exerciseSeries(finished, ex.id, ex.measure === "time", loadFactor(ex), !!ex.assisted).filter((p) => !from || p.date >= from), [finished, ex, from]);
  if (!series.length) return <p className="muted" style={{ fontSize: 14, padding: "8px 0" }}>No sets logged{from ? " in this range" : ""} yet.</p>;
  const suf = loadSuffix(ex).trim();
  // Holds, and bodyweight work logged without a weight: one chart, longest hold / most reps
  const time = ex.measure === "time";
  if (time || series.every((p) => p.best.weight === 0))
    return <LineChart key="r" points={series.map((p) => ({ label: dayLabel(p.date), value: p.e1rm, sub: `${p.sets} sets` }))} unit={time ? "s" : "reps"} />;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <Seg label="Metric" value={m} onChange={setM} options={[...(ex.assisted ? [] : [{ v: "e1rm" as const, label: "Est. 1RM" }]), { v: "best", label: "Best set" }, { v: "volume", label: "Volume" }]} />
      {/* No est. 1RM without a weight: bodyweight-only workouts are left out of this line */}
      {m === "e1rm" && <LineChart key="e" points={series.filter((p) => p.best.weight > 0).map((p) => ({ label: dayLabel(p.date), value: Math.round(p.e1rm * 10) / 10, sub: `${fmtNum(p.best.weight)}${suf ? " " + suf : ""} × ${p.best.reps}` }))} unit={`${units}${suf ? " " + suf : ""}`} />}
      {m === "best" && <LineChart key="b" points={series.map((p) => ({ label: dayLabel(p.date), value: p.best.weight, sub: `× ${p.best.reps}` }))} unit={`${units}${suf ? " " + suf : ""}`} />}
      {m === "volume" && <BarChart key="v" points={series.map((p) => ({ label: dayLabel(p.date), value: p.volume, sub: `${p.sets} sets` }))} unit={units} highlightLast />}
    </div>
  );
}
