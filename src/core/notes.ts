// Notes at the end of a workout (summary → Notes): what changed against your past workouts and what to do about it.
// Pure and framework-free. Numbers marked *judgment* are our own reasoning (coaching practice, not studies).
import { DELOAD, deloadSuggestion, stallCheck } from "./deload";
import { andList, effortGap, effortLine, failureSet } from "./effort";
import { epley } from "./oneRm";
import type { Exercise, LoggedSet, Routine, Session, SessionEntry, Settings } from "./types";
import { fmtNum } from "./util";
import { WEIGHT_RULES, type WeightUnit } from "./units";
import { tonnage } from "./volume";
import { progressionHint } from "./progression";
import { spotlightActive, spotlightWeek } from "./spotlight";

export type NoteKind = "deload" | "below" | "drop" | "stuck" | "above" | "effort" | "suggest" | "skipped" | "volume";
export type NoteTone = "warn" | "up" | "good" | "info";
export interface WorkoutNote { kind: NoteKind; tone: NoteTone; exerciseId?: string; title: string; text: string }

/** At most this many notes, most important first (*judgment*: a short list gets read). */
export const MAX_NOTES = 6;
/** Volume change worth a note (*judgment*). */
export const VOLUME_NOTE = 0.05;
/** Weight for next time aims at the bottom of the range with 2 reps left (Epley; *judgment*). */
const AIM_LEFT = 2;

const ORDER: NoteKind[] = ["deload", "below", "drop", "stuck", "above", "effort", "suggest", "skipped", "volume"];
const isWork = (x: LoggedSet) => x.done && (x.type === "working" || x.type === "failure") && x.weight != null && x.reps != null && x.reps > 0;
const topWeight = (sets: LoggedSet[]) => Math.max(0, ...sets.filter(isWork).map((x) => x.weight!));
const step = (ex: Exercise, u: WeightUnit = "lb") => (ex.incrementLb > 0 ? ex.incrementLb : WEIGHT_RULES[u].step);
const pct = (n: number) => `${n > 0 ? "+" : ""}${Math.round(n * 100)}%`;

/** Suggested weights are round: multiples of 10 from 40 lb up, 5 from 20 kg (Leo: easier to load and remember), else
 *  the exercise's step. `u`: the unit the weights are in (core/units.ts). */
const unit = (w: number, ex: Exercise, u: WeightUnit) => (w >= WEIGHT_RULES[u].roundFrom ? WEIGHT_RULES[u].roundTo : step(ex, u));
export const roundDown = (w: number, ex: Exercise, u: WeightUnit = "lb") => Math.floor(w / unit(w, ex, u) + 1e-9) * unit(w, ex, u);
export const roundUp = (w: number, ex: Exercise, u: WeightUnit = "lb") => Math.ceil(w / unit(w, ex, u) - 1e-9) * unit(w, ex, u);

/** Weight that leaves AIM_LEFT reps at `reps`, from an est. 1RM, rounded down (round number). */
export function weightFor(e1rm: number, reps: number, ex: Exercise, u: WeightUnit = "lb"): number {
  return roundDown(e1rm / (1 + (reps + AIM_LEFT) / 30), ex, u);
}

/** The last finished, non-deload workout before `s` that did this exercise. */
function previous(history: Session[], s: Session, exerciseId: string): SessionEntry | undefined {
  const past = history.filter((h) => h.id !== s.id && h.status === "finished" && !h.deload && h.startedAt < s.startedAt)
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  for (const h of past) {
    const e = h.entries.find((x) => x.exerciseId === exerciseId && x.sets.some(isWork));
    if (e) return e;
  }
  return undefined;
}

/** Which sets at this weight fell short, in plain words: "on every set" / "on sets 1 and 2" / "on set 1". */
function shortSets(sets: LoggedSet[], repMin: number): { reps: string; where: string } {
  const short = sets.map((x, i) => ({ n: i + 1, r: x.reps! })).filter((x) => x.r < repMin);
  const lo = Math.min(...short.map((x) => x.r)), hi = Math.max(...short.map((x) => x.r));
  const reps = `${lo === hi ? lo : `${lo} or ${hi}`} reps`;
  if (short.length === sets.length && sets.length > 1) return { reps, where: "on every set" };
  if (short.length === 1) return { reps, where: `on set ${short[0].n}` };
  return { reps, where: `on sets ${andList(short.map((x) => x.n))}` };
}

/**
 * Too heavy: the first regular set fell TOO_HEAVY_SHORT+ reps short of the bottom of the rep range (1–2 short: stay
 * and add reps, Leo Nov 22 2026). The weight to use next time leaves
 * AIM_LEFT reps at the bottom of the range (Epley), rounded down. Same rule for the end-of-workout note and the
 * workout's "go down" tip.
 */
/** Reps under the bottom of the range before the app says to go lighter (*judgment*) */
export const TOO_HEAVY_SHORT = 3;

export function tooHeavy(e: SessionEntry, ex: Exercise, deload = false, u: WeightUnit = "lb"): { weight: number; from: number; reps: number } | null {
  const f = failureSet(e, deload);
  const first = e.sets.find((x) => isWork(x) && x.type === "working" && x !== f);
  // Holds: the "reps" are seconds, so no Epley weight (spec §5.26)
  if (ex.measure === "time" || e.repMin == null || !first || first.reps! > e.repMin - TOO_HEAVY_SHORT) return null;
  const w = weightFor(epley(first.weight!, first.reps!), e.repMin, ex, u);
  return w > 0 && w < first.weight! ? { weight: w, from: first.weight!, reps: first.reps! } : null;
}

/**
 * New rep range (Leo, Nov 25 2026): today's range starts higher than the one the exercise was last done in, and last
 * time's first regular set is under today's bottom → start at the weight that gives the same effort for today's reps
 * (same estimated max, Epley, rounded down): 180×10 → 12–15 reps → 170. Any shortfall counts (not 3 reps like a bad day).
 */
export function newRangeWeight(last: SessionEntry, repMin: number | undefined, ex: Exercise, deload = false, u: WeightUnit = "lb"): { weight: number; from: number; reps: number } | null {
  if (ex.measure === "time" || repMin == null || last.repMin == null || last.repMin >= repMin) return null;
  const f = failureSet(last, deload);
  const first = last.sets.find((x) => isWork(x) && x.type === "working" && x !== f);
  if (!first || !first.weight || first.reps! >= repMin) return null;
  const w = roundDown(epley(first.weight, first.reps!) / (1 + repMin / 30), ex, u);
  return w > 0 && w < first.weight ? { weight: w, from: first.weight, reps: first.reps! } : null;
}

/** `settings` (when given) gates the deload note like Today's suggestion: Deload suggestions on, no deload running,
 *  4+ weeks since the last deload / "Not now" / the first workout. */
export function workoutNotes(s: Session, history: Session[], exMap: Map<string, Exercise>, routine?: Routine, settings?: Settings): WorkoutNote[] {
  const notes: WorkoutNote[] = [];
  const all = history.some((h) => h.id === s.id) ? history : [...history, s];
  const name = (id: string) => exMap.get(id)?.name ?? "Exercise";
  const u: WeightUnit = settings?.units ?? "lb";

  // Stuck: the deload stall rule (est. 1RM and reps at the same weight, last 4 weeks vs before), for this workout's exercises
  const ids = new Set(s.entries.map((e) => e.exerciseId));
  const st = s.deload ? null : stallCheck(all, routine, exMap, s.date);
  const stuck = st?.lifts.filter((l) => l.stalled && ids.has(l.exerciseId)) ?? [];
  // No deload note while a Spotlight block runs (like Today's suggestion)
  const deloadOk = !settings || (settings.deloadSuggestions && !spotlightActive(spotlightWeek(routine, s.date, all)) && deloadSuggestion(all, routine, exMap, settings, s.date)?.reason === "stall");
  if (st && deloadOk && st.judged > 0 && st.stalled * 2 >= st.judged)
    notes.push({ kind: "deload", tone: "warn", title: "Time for a deload", text: `${st.stalled} of ${st.judged} exercises stopped improving over ${DELOAD.stallWeeks} weeks. That points to tiredness, not the exercises. Start a deload week (Plan tab).` });

  for (const e of s.entries) {
    const ex = exMap.get(e.exerciseId);
    if (!ex) continue;
    const f = failureSet(e, s.deload);
    const regular = e.sets.filter((x) => isWork(x) && x.type === "working" && x !== f);
    const repMin = e.repMin, repMax = e.repMax ?? e.repMin;
    const range = repMin == null ? "" : repMin === repMax ? String(repMin) : `${repMin}–${repMax}`;
    const lastTime = previous(all, s, e.exerciseId);

    // Assisted: the weight is help, less is harder; the weight notes (lighter / too heavy / go heavier) don't apply.
    // Holds: the "reps" are seconds, so the Epley notes (too heavy / go heavier) don't apply either.
    const time = ex.measure === "time";
    if (!s.deload && !ex.assisted) {
      // Lighter than last time (same exercise, top working weight)
      const now = topWeight(e.sets), before = lastTime ? topWeight(lastTime.sets) : 0;
      // (not when today's rep range starts higher and today is at least the weight for it: a lighter weight for more
      // reps is the plan, newRangeWeight)
      const planned = lastTime ? newRangeWeight(lastTime, e.repMin, ex, false, u) : null;
      if (now > 0 && before > 0 && now < before && !(planned && now >= planned.weight))
        notes.push({ kind: "drop", tone: "warn", exerciseId: e.exerciseId, title: `${ex.name}: lighter`, text: `${fmtNum(now)}, last time ${fmtNum(before)}. Go back to ${fmtNum(before)} next time, unless it was on purpose.` });

      // Below the range: the first regular set fell short of the bottom → too heavy
      const first = regular[0];
      const heavy = tooHeavy(e, ex, s.deload, u);
      if (!time && repMin != null && first && heavy) {
        const w = heavy.weight;
          notes.push({ kind: "below", tone: "warn", exerciseId: e.exerciseId, title: `${ex.name}: too heavy`, text: (({ reps, where }) => `You got ${reps} at ${fmtNum(first.weight!)} ${where}, but the plan says ${range}. Try ${fmtNum(w)} next time.`)(shortSets(regular.filter((x) => x.weight === first.weight), repMin)) });
      }

      // Above the range: every regular set went past the top → heavier next time
      // Only when the top isn't a one-off, by the same rule as the next workout's hint (two workouts at the top, or a
      // failure set that proves it; Leo, Nov 18 2026)
      const proven = () => repMax != null && repMin != null && progressionHint(e.sets, repMin, repMax, step(ex, u),
        { fail: f, prev: lastTime ? { sets: lastTime.sets, fail: failureSet(lastTime) } : undefined, unit: u }).kind === "addWeight";
      if (!time && repMax != null && repMin != null && regular.length && regular.every((x) => x.reps! > repMax) && proven()) {
        const best = Math.max(...regular.map((x) => epley(x.weight!, x.reps!)));
        const top = Math.max(...regular.map((x) => x.weight!));
        const w = roundUp(Math.max(top + step(ex, u), weightFor(best, repMin, ex, u)), ex, u);
        notes.push({ kind: "above", tone: "up", exerciseId: e.exerciseId, title: `${ex.name}: go heavier`, text: `You went past the plan's ${range} reps on every set. Try ${fmtNum(w)} next time.` });
      }

      // Stuck (not covered by a deload note)
      if (!notes.some((n) => n.kind === "deload") && stuck.some((l) => l.exerciseId === e.exerciseId))
        notes.push({ kind: "stuck", tone: "warn", exerciseId: e.exerciseId, title: `${ex.name}: not improving`, text: `No progress in ${DELOAD.stallWeeks} weeks. Try a different rep range, or swap to another exercise for the same job.` });
    }

    // Auto-adjust off: what the app would have changed, when the user didn't take it
    if (e.suggestExtra && !(e.plannedSets != null && e.sets.filter((x) => x.type === "working").length > e.plannedSets)) notes.push({ kind: "suggest", tone: "info", exerciseId: e.exerciseId, title: `${ex.name}: one more set`, text: `${e.suggestExtra.join(" · ")}. An extra set would have caught up.` });
    if (e.suggestFailure && !failureSet(e, s.deload)) notes.push({ kind: "suggest", tone: "info", exerciseId: e.exerciseId, title: `${ex.name}: last set to failure`, text: "The app would have taken the last set to failure." });

    const g = effortGap(e, s.deload);
    if (g) notes.push({ kind: "effort", tone: "warn", exerciseId: e.exerciseId, title: `${ex.name}: too easy`, text: effortLine(g, e.repMax ?? e.repMin, ex.incrementLb || undefined, u, ex.assisted) });
  }

  const skipped = (s.skipped ?? []).filter((k) => k.sets > 0);
  if (skipped.length) {
    const n = skipped.reduce((a, k) => a + k.sets, 0);
    notes.push({ kind: "skipped", tone: "info", title: `${n} set${n === 1 ? "" : "s"} skipped`, text: skipped.length === 1 ? name(skipped[0].exerciseId) : skipped.map((k) => `${name(k.exerciseId)} ×${k.sets}`).join(" · ") });
  }

  // Volume vs the last time you did this same plan day
  if (s.dayId && !s.deload) {
    const last = all.filter((h) => h.id !== s.id && h.dayId === s.dayId && h.status === "finished" && !h.deload && h.startedAt < s.startedAt)
      .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))[0];
    const now = tonnage([s], exMap), then = last ? tonnage([last], exMap) : 0;
    if (then > 0) {
      const d = (now - then) / then;
      if (Math.abs(d) >= VOLUME_NOTE)
        notes.push({ kind: "volume", tone: d > 0 ? "good" : "info", title: `Volume ${pct(d)}`, text: `${d > 0 ? "More" : "Less"} than the last time you did ${s.title}.` });
      else notes.push({ kind: "volume", tone: "info", title: "Volume about the same", text: `Same as the last time you did ${s.title}.` });
    }
  }

  return notes.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)).slice(0, MAX_NOTES);
}
