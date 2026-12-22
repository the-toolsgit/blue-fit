import { spotlightView } from "../../core/spotlight";
import { localDate } from "../../core/util";
// The whole week of a plan at a glance (Plan tab, view and edit mode): quick facts, the muscle map with a list per side
// (components/WeekMap.tsx), and the Week check (does the routine tick every box for the user's goal).
import { useMemo } from "react";
import type { Exercise, Goal, Routine, VolumeTarget } from "../../core/types";
import { weekInsight, type CheckId } from "../../core/workoutCheck";
import { failureApplies, failureEligible, mainMuscle } from "../../core/failure";
import type { MuscleGroup } from "../../core/types";
import { useStore } from "../store";
import { FlexFigure } from "./FlexFigure";
import { WeekMap, type TargetEditing } from "./WeekMap";
import { Icon } from "./Icon";
import { Ring } from "./RestTimer";

/** The failure part of the score: muscles that get a failure set this week (from the week's failure picks) */
export function failureInput(routine: Routine, exMap: Map<string, Exercise>, weekFail: Map<string, Map<string, string[]>>, goal: Goal | undefined) {
  const muscles = new Set<MuscleGroup>();
  for (const [dayId, m] of weekFail) for (const slotId of m.keys()) {
    const g = mainMuscle(exMap.get(routine.days.find((d) => d.id === dayId)?.slots.find((sl) => sl.id === slotId)?.exerciseId ?? ""));
    if (g) muscles.add(g);
  }
  return { muscles, eligible: failureEligible, applies: failureApplies(goal) };
}

export function WeekInsight({ routine: plan0, exMap, targets: targets0, weekFail, edit, spotlight: spot0, goal: goal0 }: {
  /** A goal picked but not saved yet (Build my plan, the editor before Save); else the training profile's */
  goal?: Goal;
  /** Spotlight muscles (Build my plan passes them before the plan is saved): their own range, no recovery rule */
  spotlight?: MuscleGroup[];
  /** Plan tab: change a muscle's target from its card */
  edit?: TargetEditing;
  routine: Routine; exMap: Map<string, Exercise>; targets: VolumeTarget[];
  /** This week's failure picks (dayId → slotId → reasons) */
  weekFail: Map<string, Map<string, string[]>>;
}) {
  const { settings, finished } = useStore();
  // A saved Spotlight plan: as it is this week (Spotlight sets for the week, the Spotlight muscles' own range)
  const view = useMemo(() => (!spot0 && plan0.spotlight ? spotlightView(plan0, targets0, exMap, localDate(new Date()), finished) : null), [spot0, plan0, targets0, exMap, finished]);
  const routine = view?.routine ?? plan0, targets = view?.targets ?? targets0, spotlight = spot0 ?? view?.groups;
  // Muscles that get a failure set this week, for the score
  const goal = goal0 ?? settings.profile?.goal;
  const i = useMemo(() => weekInsight(routine, exMap, targets, goal, failureInput(routine, exMap, weekFail, goal), { spotlight }), [routine, exMap, targets, goal, weekFail, spotlight]);
  const passed = i.checks.filter((c) => c.pass).length, all = passed === i.checks.length;
  return (
    <>
      <div className="insight-facts">
        {[[i.days, "workouts"], [i.sets, "sets"], [`~${i.minutes}`, "min each"]].map(([v, l]) => (
          <div key={l} className="insight-fact"><b className="mono">{v}</b><span>{l}</span></div>
        ))}
        <div className="insight-fact insight-score"><b className="mono" style={{ color: scoreColor(i.score.score) }}>{i.score.score}</b><span>score</span></div>
      </div>

      <WeekMap tiles={i.tiles} routine={routine} exMap={exMap} edit={edit} spotlight={spotlight} />
      <p className="muted" style={{ fontSize: 12, margin: "8px 4px 0" }}>Sets a week (indirect = ½) / target. Tap a muscle for its details.</p>

      <h2 className="section-title">Plan check</h2>
      <div className={"glass insight-check" + (all ? " complete" : "")}>
        {all ? (
          <div className="insight-reward">
            <FlexFigure size={96} />
            <div>
              <div className="insight-reward-title">Complete week</div>
              <div className="muted" style={{ fontSize: 13 }}>Your routine ticks every box for your goal.</div>
            </div>
          </div>
        ) : (
          <div className="row" style={{ gap: 12, marginBottom: 4 }}>
            <div style={{ position: "relative", width: 56, height: 56, flex: "none" }}>
              <Ring frac={passed / i.checks.length} size={56} stroke={4} />
              <span className="mono" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", fontSize: 15 }}>{passed}/{i.checks.length}</span>
            </div>
            <div className="muted" style={{ fontSize: 13 }}>Tick every box for a complete plan.</div>
          </div>
        )}
        {/* Tiles: what's missing first (full width, with the details), then what's done (two per row) */}
        <div className="check-grid">
          {[...i.checks].sort((a, b) => rank(a) - rank(b)).map((c) => (
            <div key={c.id} className={"check-tile" + (c.pass ? " pass" : c.pending ? " pending" : c.warn ? " fail warn" : " fail")}>
              <span className="check-head">
                <span className="check-ic"><Icon name={CHECK_ICON[c.id]} size={16} /></span>
                <span className="check-label">{c.label}</span>
              </span>
              {c.pass ? <span className="check-detail">{c.detail}</span> : c.pending ? <span className="check-detail">{c.rule}. Add exercises to check this.</span> : (
                <span className="check-issues">
                  <span className="check-detail"><b>{c.warn ? "Tip:" : "Rule:"}</b> {c.rule}</span>
                  {c.issues.map((x, k) => <span key={k} className="check-issue">{x.who && <b>{x.who}</b>}<span>{x.what}</span></span>)}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

/** Tile order: red misses, then yellow warnings, then waiting (gray), then passed */
const rank = (c: { pass: boolean; warn?: boolean; pending?: boolean }) => (c.pass ? 3 : c.pending ? 2 : c.warn ? 1 : 0);

/** An icon for each check (Plan check tiles) */
const CHECK_ICON: Record<CheckId, string> = {
  volume: "bars", jobs: "body", stretch: "stretch", frequency: "history", dose: "layers",
  recovery: "moon", reps: "repeat", mix: "today", rest: "timer", heavy: "bolt",
};

/** Score color: red under 50, amber under 75, green from 75 (*judgment*) */
const scoreColor = (n: number) => (n >= 75 ? "var(--good)" : n >= 50 ? "var(--warn)" : "var(--bad)");
