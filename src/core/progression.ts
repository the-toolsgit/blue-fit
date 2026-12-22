// Progression (double progression): pick a weight that reaches the bottom of the rep range, add reps until every set
// reaches the top, then add weight (the exercise's increment) and start at the bottom again.
// Ready for more weight only when the top isn't a one-off (Leo, Nov 18 2026; thresholds are *judgment*):
//  • every regular set reached the top two workouts in a row (workouts, not weeks), unless the last one had a failure
//    set that didn't prove it or this workout tests it (Leo, Nov 24 2026: test first whenever the app can), or
//  • the failure set beat the top by 3+ reps, i.e. failure reps − 2 > top (2 over the top is right on the target
//    effort, not proof; Leo, Nov 25 2026).
// Top reached without that proof → "hold": stay at the same weight (the app tests it with a failure set when it
// safely can, core/failure.ts). A failed test → one more workout at that weight, then test again.
import type { LoggedSet } from "./types";
import { WEIGHT_RULES, type WeightUnit } from "./units";

export type Hint =
  | { kind: "none" }
  | { kind: "addWeight"; weight: number; reps: number; from: number }
  | { kind: "hold"; weight: number; reps: number }
  | { kind: "beatReps"; weight: number; targetReps: number[]; lastReps: number[] };

/** One past workout of the exercise: its sets and its failure set, if one was taken to failure. */
export interface PastSets { sets: LoggedSet[]; fail?: LoggedSet }

/** Failure set reps above the top that prove you're ready for more weight (*judgment*) */
export const READY_MARGIN = 2;

/** No weight = bodyweight only, counted as 0 added load (Nov 22 2026) */
const isWork = (x: LoggedSet) => x.done && (x.type === "working" || x.type === "failure") && x.reps != null;
const load = (x: LoggedSet) => x.weight ?? 0;

/** Whether every regular set (the failure set left out) at the top weight reached the top of the range. */
export function atTop(p: PastSets | undefined, repMax: number): boolean {
  const work = (p?.sets ?? []).filter(isWork);
  if (!work.length) return false;
  const top = Math.max(...work.map(load));
  const regular = work.filter((x) => x !== p!.fail && x.type !== "failure");
  const judged = (regular.length ? regular : work).filter((x) => load(x) === top);
  return judged.length > 0 && judged.every((x) => x.reps! >= repMax);
}

/** Next weight: one step up, as a round number from 40 lb (multiples of 10; Leo, Nov 18 2026) */
const nextWeight = (w: number, inc: number, u: WeightUnit = "lb") => {
  const n = w + inc, r = WEIGHT_RULES[u];
  return n >= r.roundFrom ? Math.ceil(n / r.roundTo - 1e-9) * r.roundTo : n;
};

/**
 * How much to add when the failure set shows the weight was too light (Leo, Nov 19 2026; *judgment*, each spare rep ≈
 * 2–3 % of the load): reps past the target (a couple short of failure = failure − 2) beyond the top of the range,
 * 1–2 → +5 lb, 3+ → +10 lb. Steps of 5 lb allowed here.
 */
export function failureJump(failReps: number, repMax: number, u: WeightUnit = "lb"): number {
  const [small, big] = WEIGHT_RULES[u].jump;
  return failReps - READY_MARGIN - repMax >= 3 ? big : small;
}

/** Weight after a failure set that shows the weight was too light: the jump above, never less than the normal step
 *  (so 13 reps never gives less than 12; Leo, Nov 21 2026). */
export function failureWeight(top: number, failReps: number, repMax: number, increment: number, u: WeightUnit = "lb"): number {
  return Math.max(top + failureJump(failReps, repMax, u), nextWeight(top, increment, u));
}

export function progressionHint(lastSets: LoggedSet[] | undefined, repMin: number, repMax: number, increment: number,
  opts: { fail?: LoggedSet; prev?: PastSets; time?: boolean; testing?: boolean; unit?: WeightUnit } = {}): Hint {
  // An exercise with no step of its own (0, e.g. bodyweight rows) still goes up: the unit's normal step, like notes.ts
  if (!(increment > 0)) increment = WEIGHT_RULES[opts.unit ?? "lb"].step;
  // Holds (seconds; *judgment*, coaching): every set held to the top of the range → add a little weight, back to the
  // bottom of the range; otherwise add 5 s to the first set that fell short.
  if (opts.time) {
    const held = (lastSets ?? []).filter((x) => x.done && (x.type === "working" || x.type === "failure") && x.reps != null);
    if (!held.length) return { kind: "none" };
    const top = Math.max(...held.map((x) => x.weight ?? 0));
    if (held.every((x) => x.reps! >= repMax)) return { kind: "addWeight", weight: nextWeight(top, increment, opts.unit), reps: repMin, from: top };
    const lastReps = held.map((x) => x.reps!), targetReps = [...lastReps];
    const i = targetReps.findIndex((r) => r < repMax);
    if (i >= 0) targetReps[i] = Math.min(repMax, targetReps[i] + 5);
    return { kind: "beatReps", weight: top, targetReps, lastReps };
  }
  const work = (lastSets ?? []).filter(isWork);
  if (!work.length) return { kind: "none" };
  const top = Math.max(...work.map(load));
  const last: PastSets = { sets: work, fail: opts.fail ?? work.find((x) => x.type === "failure") };
  const f = last.fail && load(last.fail) === top && last.fail.reps != null ? last.fail.reps : null;
  const topNow = atTop(last, repMax);
  // Two workouts at the top count only when no failure set says otherwise: not right after a failed test (wait one
  // workout), not while this workout tests it (Leo, Nov 24 2026). When no test can be planned, it still counts.
  const twice = !opts.testing && !last.fail && topNow && atTop(opts.prev, repMax) && Math.max(...(opts.prev?.sets ?? []).filter(isWork).map(load)) >= top;
  // The failure set says too light (3+ past the top; Leo, Nov 25 2026: 14 on a 12 plan is on target):
  // add by how far past (5 or 10 lb), never less than the normal step
  if (f != null && f - READY_MARGIN > repMax) return { kind: "addWeight", weight: failureWeight(top, f, repMax, increment, opts.unit), reps: repMin, from: top };
  if (topNow && twice) return { kind: "addWeight", weight: nextWeight(top, increment, opts.unit), reps: repMin, from: top };
  if (topNow) return { kind: "hold", weight: top, reps: repMax };
  const lastReps = work.map((x) => x.reps!);
  const targetReps = [...lastReps];
  const i = targetReps.findIndex((r) => r < repMax);
  if (i >= 0) targetReps[i] += 1;
  return { kind: "beatReps", weight: top, targetReps, lastReps };
}

/** Whether this exercise should test with a failure set next time: top reached last time, no failure set to prove it.
 *  After a failed test the next workout has a failure set, so it waits one workout, then tests again (Leo, Nov 24 2026). */
export function needsTest(last: PastSets | undefined, repMax: number): boolean {
  return !!last && !last.fail && !last.sets.some((x) => x.done && x.type === "failure") && atTop(last, repMax);
}
