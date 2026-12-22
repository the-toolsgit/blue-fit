// Spotlight (Dec 7 2026, docs/plans/focus-block.md): one or two muscles trained on every training day for 6 weeks, the
// rest of the body at the low end of its targets, small muscles on Maintain. Pure and framework-free.
import data from "./seed/spotlight.json";
import { isTopPick, tierPoints } from "./catalog";
import { ANGLES, NEEDS_HEAVY_LIGHT } from "./muscles";
import { slotsMinutes } from "./timeEstimate";
import type { Exercise, Goal, MuscleGroup, Routine, RoutineDay, Session, Slot, VolumeTarget } from "./types";
import { daysBetween, uid } from "./util";
import { allowedDaysFor, chooseThemes, restsEnough } from "./generator";
import { anglesCovered, HARD_SETS, MAX_SESSION_SETS } from "./workoutCheck";

export type SpotlightPick = "arms" | "shoulders" | "back" | MuscleGroup;
/** The picks (data, seed/spotlight.json): a group (Arms, Shoulders, Back) alone, or up to 2 single muscles */
export const SPOTLIGHT_GROUPS = data.groups.map((g) => ({ id: g.id as SpotlightPick, label: g.label, sub: g.sub, groups: g.muscles as MuscleGroup[] }));
export const SPOTLIGHT_SINGLES = data.singles as MuscleGroup[];
export const SPOTLIGHT_WEEKS = 6;
/** Most exercises on a Spotlight day, the Spotlight ones included */
export const SPOTLIGHT_DAY_EXERCISES = 6;
/** Sets per Spotlight exercise: weeks 1–3, then weeks 4–6 */
export const SPOTLIGHT_SETS = { early: 3, late: 4 } as const;
/** Lower back keeps its rest: a lower-back day at least this many days after the last */
const LOWER_BACK_GAP = 3;
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const DELTS: MuscleGroup[] = ["frontDelts", "sideDelts", "rearDelts"];
/** Spotlight slots are tagged by id, so the check and screens tell them from the rest */
const SPOT_PREFIX = "slot-spot-";

/** A Spotlight exercise (tagged when built; a swap keeps the slot, so the tag stays) */
export const isSpotlightSlot = (s: Pick<Slot, "id">) => s.id.startsWith(SPOT_PREFIX);

/**
 * The Spotlight week a day falls in: 1–6 during the block, 7+ after it (done), null for a plan without Spotlight or a
 * day before it starts. A week with a deload workout of this plan doesn't count (a deload pauses the block, decided
 * Dec 7 2026).
 */
export function spotlightWeek(routine: Pick<Routine, "id" | "spotlight"> | null | undefined, date: string, sessions: Pick<Session, "date" | "routineId" | "deload">[] = []): number | null {
  const sp = routine?.spotlight;
  if (!sp) return null;
  const d = daysBetween(sp.start, date);
  if (d < 0) return null;
  const idx = Math.floor(d / 7);
  // Each deload of this plan up to this day pauses the block one week: deload workouts within 7 days of the first are
  // one deload (a deload week that crosses a block week counts once). Only while the block runs: a deload after
  // week 6 doesn't bring the finished block back.
  const dates = sessions.filter((x) => x.deload && x.routineId === routine!.id && x.date >= sp.start && x.date <= date).map((x) => x.date).sort();
  let episodes = 0, first: string | null = null;
  for (const x of dates) if (first == null || daysBetween(first, x) >= 7) {
    first = x;
    if (Math.floor(daysBetween(sp.start, x) / 7) + 1 - episodes <= SPOTLIGHT_WEEKS) episodes++;
  }
  return idx + 1 - episodes;
}
/** True while the block runs (weeks 1–6) */
export const spotlightActive = (week: number | null): week is number => week != null && week >= 1 && week <= SPOTLIGHT_WEEKS;
/** Muscles that get the Spotlight recovery line (recovery.ts): the plan's Spotlight muscles, only in weeks 1–3, when
 *  their daily dose is 3 sets; before and after that, the usual line */
export function spotlightRecoveryGroups(routine: Pick<Routine, "id" | "spotlight"> | null | undefined, date: string, sessions: Pick<Session, "date" | "routineId" | "deload">[] = []): MuscleGroup[] {
  const w = spotlightWeek(routine, date, sessions);
  return spotlightActive(w) && w <= 3 ? routine!.spotlight!.groups : [];
}

/** Sets a slot has on a day: a Spotlight exercise stores its weeks 4–6 count (4, so the time is planned for it) and has
 *  3 in weeks 1–3 (Leo, Dec 7 2026). Everything else: as stored. */
export function slotSetsOn(s: Pick<Slot, "id" | "sets">, week: number | null): number {
  if (!isSpotlightSlot(s) || week == null || week > 3) return s.sets;
  // (the same for a slot already at its weeks 1–3 count, so applying it twice changes nothing)
  return Math.min(s.sets, SPOTLIGHT_SETS.early);
}
/** The routine's days with each Spotlight slot at its sets for that week (for the check, volume and failure planning) */
export function routineOnWeek<R extends Pick<Routine, "days">>(routine: R, week: number | null): R {
  if (week == null || week > 3) return routine;
  return { ...routine, days: routine.days.map((d) => ({ ...d, slots: d.slots.map((s) => (isSpotlightSlot(s) ? { ...s, sets: slotSetsOn(s, week) } : s)) })) };
}

/** A Spotlight plan as it is on `date`: the routine at this week's sets, the Plan check's targets (Spotlight muscles at
 *  their own range, recovery rule off for them via `groups`) and the week number. Null for other plans. */
export function spotlightView<R extends Routine>(routine: R, targets: VolumeTarget[], exMap: Map<string, Exercise>, date: string, sessions: Pick<Session, "date" | "routineId" | "deload">[] = []):
  { routine: R; targets: VolumeTarget[]; groups: MuscleGroup[]; week: number } | null {
  const week = spotlightWeek(routine, date, sessions);
  if (!routine.spotlight || week == null) return null;
  const r = routineOnWeek(routine, week), groups = routine.spotlight.groups;
  return { routine: r, targets: spotlightTargets(targets, groups, r.days, spotlightSlotIds(r.days), exMap), groups, week };
}

export const spotlightGroups = (picks: SpotlightPick[]): MuscleGroup[] =>
  picks.flatMap((p) => SPOTLIGHT_GROUPS.find((x) => x.id === p)?.groups ?? [p as MuscleGroup]);

/** Small muscles on maintenance during the block (Leo, Dec 7 2026): about ⅓ of their normal sets keeps their size
 *  (Bickel 2011), every angle still trained (2 sets each) */
export const SPOTLIGHT_MAINTAIN = data.maintain as MuscleGroup[];
/** Rest of the body: its targets as set (the build aims Normal muscles at their minimum, `aimLow`); the Spotlight
 *  muscles come out of the normal build */
export const restOfBodyTargets = (targets: VolumeTarget[], spot: MuscleGroup[]): VolumeTarget[] =>
  targets.map((t) => (spot.includes(t.group) ? { ...t, off: true } : t));

/** The Spotlight muscles' own weekly range: 3–4 sets per Spotlight exercise, room for half sets from other lifts */
export function spotlightTargets(targets: VolumeTarget[], spot: MuscleGroup[], days: RoutineDay[], spotSlots: Set<string>, exMap: Map<string, Exercise>): VolumeTarget[] {
  // Half sets the Spotlight exercises give other muscles may go over their ceiling (Leo, Dec 7 2026): the ceiling moves up by that much
  const given = new Map<MuscleGroup, number>();
  for (const s of days.flatMap((d) => d.slots)) if (spotSlots.has(s.id)) for (const v of exMap.get(s.exerciseId)?.volume ?? []) if (!spot.includes(v.group)) given.set(v.group, (given.get(v.group) ?? 0) + v.weight * s.sets);
  return targets.map((t) => {
    if (!spot.includes(t.group)) return t.max != null && given.get(t.group) ? { ...t, max: t.max + given.get(t.group)! } : t;
    const n = days.flatMap((d) => d.slots).filter((s) => spotSlots.has(s.id) && exMap.get(s.exerciseId)?.volume.some((v) => v.group === t.group && v.weight === 1)).length;
    // Half sets from the other exercises are extra on top (Leo, Dec 7 2026): never flagged as too much
    // Everything but the muscle's own Spotlight sets: other lifts, and the other delt heads' Spotlight exercises
    const own = (s: Slot) => spotSlots.has(s.id) && !!exMap.get(s.exerciseId)?.volume.some((v) => v.group === t.group && v.weight === 1);
    const half = days.flatMap((d) => d.slots).filter((s) => !own(s)).reduce((a, s) => a + s.sets * (exMap.get(s.exerciseId)?.volume.find((v) => v.group === t.group)?.weight ?? 0), 0);
    return { ...t, off: false, acceptedBelow: false, min: SPOTLIGHT_SETS.early * n, max: SPOTLIGHT_SETS.late * n + half };
  });
}

/** Weekly sets a Spotlight muscle gets on these training days: 3 a day in weeks 1–3, 4 in weeks 4–6 (Shoulders: each head 2 days in 3) */
export function spotlightPlannedRange(g: MuscleGroup, trainDays: number): { min: number; max: number } {
  // Shoulders: the same rotation the build uses (day i trains heads 2i and 2i+1, mod 3)
  const k = DELTS.indexOf(g);
  const n = k < 0 ? trainDays : Array.from({ length: trainDays }, (_, i) => [(2 * i) % 3, (2 * i + 1) % 3].includes(k)).filter(Boolean).length;
  return { min: SPOTLIGHT_SETS.early * n, max: SPOTLIGHT_SETS.late * n };
}

const jobsOf = (e: Exercise, g: MuscleGroup) => [e.jobs?.[g]].flat().filter(Boolean) as string[];

export interface SpotlightDeps {
  generate: (input: SpotlightInput) => RoutineDay[];
  repsFor: (ex: Exercise, goal: Goal, restSec: number, mix?: "heavy" | "light") => Pick<Slot, "repMin" | "repMax" | "restSec">;
}
export interface SpotlightInput {
  goal: Goal; trainDays: number[]; maxMinutes: number; targets: VolumeTarget[]; exercises: Exercise[];
  avoid?: Set<string>; restSec?: number; seed?: number; spotlight?: MuscleGroup[]; maxExercises?: number;
}

/** Spotlight exercises first on every training day, then the normal build for the rest of the body in the time left */
export function buildSpotlight(input: SpotlightInput, deps: SpotlightDeps, limitBuffer = 5): RoutineDay[] {
  const spot = input.spotlight ?? [];
  const restSec = input.restSec ?? 120;
  const pool = input.exercises.filter((e) => !e.archived && e.measure !== "time");
  const trainDays = WEEK.filter((d) => input.trainDays.includes(d));
  let r = (input.seed ?? 1) >>> 0;
  const rand = () => { r = (r * 1664525 + 1013904223) >>> 0; return r / 4294967296; };
  // Exercises already used this week by any Spotlight muscle (a deadlift trains hamstrings and glutes: once a week)
  const used = new Set<string>();
  // Lower-back days by position in the week (Mon 0 … Sun 6), so Sunday and the next week's first one count right
  const pos = (wd: number) => (wd + 6) % 7;
  let lastLowerBack: number | null = null, firstLowerBack: number | null = null;

  // Which muscles get an exercise each day: Shoulders gets 2 of its 3 heads, rotating; others one each
  const musclesOn = (i: number): MuscleGroup[] =>
    spot.flatMap((g) => (DELTS.includes(g) ? (g === "frontDelts" ? [DELTS[(2 * i) % 3], DELTS[(2 * i + 1) % 3]] : []) : [g]));

  const spotDays = new Map<number, Slot[]>();
  trainDays.forEach((wd, i) => {
    const slots: Slot[] = [];
    for (const g of musclesOn(i)) {
      const angles = ANGLES[g] ?? [];
      // Rotate through the angles; lower back only when it has had its rest
      let order: (string | null)[] = angles.length ? angles.map((_, k) => angles[(i + k) % angles.length]) : [null];
      if (g === "back") order = order.filter((a) => a !== "lower back" || ((lastLowerBack == null || pos(wd) - lastLowerBack >= LOWER_BACK_GAP)
        && (firstLowerBack == null || firstLowerBack + 7 - pos(wd) >= LOWER_BACK_GAP)));
      const today = new Set(slots.map((s) => s.exerciseId));
      let best: Exercise | undefined, bestAngle: string | null = null, bestScore = -Infinity;
      for (const [rankA, angle] of order.entries()) {
        const direct = pool.filter((e) => e.volume.some((v) => v.group === g && v.weight === 1) && (!angle || jobsOf(e, g).includes(angle)));
        // Lower back has no direct lifts: a hinge (half sets) does
        const cands = direct.length ? direct : pool.filter((e) => e.volume.some((v) => v.group === g) && (!angle || jobsOf(e, g).includes(angle)));
        // Your current plan's exercises: something new when an equally good one (same or better tier) is there, as the
        // normal build does (never at the cost of quality)
        const bestNew = Math.max(-1, ...cands.filter((e) => !input.avoid?.has(e.id) && !used.has(e.id)).map(tierPoints));
        for (const e of cands) {
          if (today.has(e.id)) continue;
          // Daily work: an exercise that also trains another muscle directly (a wide-stance squat for adductors also
          // works quads) would give that muscle a hard day every day; such a lift only when nothing else fits, even before repeating one (recovery is a rule, variety a preference)
          const others = e.volume.filter((v) => v.weight === 1 && !spot.includes(v.group)).length;
          const score = -rankA * 6 - others * 2000 + (used.has(e.id) ? -1000 : 0) + (isTopPick(e, input.goal) ? 4 : 0) + tierPoints(e) + rand() * 2 - (input.avoid?.has(e.id) && tierPoints(e) <= bestNew ? 8 : 0);
          if (score > bestScore) { bestScore = score; best = e; bestAngle = angle; }
        }
      }
      if (!best) continue;
      if (g === "back" && bestAngle === "lower back") { lastLowerBack = pos(wd); firstLowerBack ??= pos(wd); }
      used.add(best.id);
      slots.push({ id: SPOT_PREFIX + uid().slice(0, 8), exerciseId: best.id, sets: SPOTLIGHT_SETS.late, ...deps.repsFor(best, input.goal, restSec) });
    }
    spotDays.set(wd, slots);
  });

  // Heavy and light (mass gain): a Spotlight muscle that needs both gets its heaviest exercise of the week at 6–10 reps and
  // its lightest at 12–15, like the normal build (the Plan check's Heavy and light)
  if (input.goal === "growth") for (const g of spot) {
    if (!NEEDS_HEAVY_LIGHT.has(g)) continue;
    const own = [...spotDays.values()].flat().filter((x) => pool.find((e) => e.id === x.exerciseId)?.volume.some((v) => v.group === g && v.weight === 1));
    if (own.length < 2) continue;
    const ex = (x: Slot) => pool.find((e) => e.id === x.exerciseId)!;
    const heavyScore = (x: Slot) => (ex(x).compound ? 4 : 0) + (ex(x).isHeavy ? 2 : 0) + (["barbell", "dumbbell", "fixedBar"].includes(ex(x).equipment) ? 1 : 0);
    const heavy = [...own].sort((a, b) => heavyScore(b) - heavyScore(a))[0], light = [...own].filter((x) => x !== heavy).sort((a, b) => heavyScore(a) - heavyScore(b))[0];
    Object.assign(heavy, deps.repsFor(ex(heavy), input.goal, restSec, "heavy"));
    Object.assign(light, deps.repsFor(ex(light), input.goal, restSec, "light"));
  }

  // The rest of the body in the time left, at the low end of its targets
  const avgSpot = trainDays.length ? trainDays.reduce((a, d) => a + slotsMinutes(spotDays.get(d)!), 0) / trainDays.length : 0;
  // Half sets the Spotlight exercises already give other muscles (hammer curls → forearms): the rest of the build needs that much less
  const exById = new Map(input.exercises.map((e) => [e.id, e]));
  const given = new Map<MuscleGroup, number>();
  for (const s of [...spotDays.values()].flat()) for (const v of exById.get(s.exerciseId)?.volume ?? []) if (!spot.includes(v.group)) given.set(v.group, (given.get(v.group) ?? 0) + v.weight * SPOTLIGHT_SETS.early);
  // (weeks 1–3 count, 3 sets: the rest of the body must reach its minimum in every week of the block)
  // The rest of the body never repeats a Spotlight exercise, and never adds direct work for a Spotlight muscle (no
  // second hammer curl on an Arms day: same movement twice)
  const spotIds = new Set([...spotDays.values()].flat().map((x) => x.exerciseId));
  const baseTargets = restOfBodyTargets(input.targets, spot).map((t) => {
    const g = given.get(t.group) ?? 0;
    if (!g || t.min == null || t.off) return t;
    // Never under 2 sets an angle: the angles still need exercises of their own
    const floor = 2 * (ANGLES[t.group]?.length ?? 1);
    const min = Math.max(Math.min(t.min, floor), Math.ceil(t.min - g)), max = t.max == null ? null : Math.max(min, Math.ceil(t.max - g));
    return { ...t, min, max };
  });
  // About 6 exercises a workout, 7 at most (Leo, Dec 7 2026): the rest of the body gets what the Spotlight leaves
  const mostSpot = Math.max(0, ...[...spotDays.values()].map((x) => x.length));
  const limit = input.maxMinutes + limitBuffer;
  const baseInput = { ...input, spotlight: undefined, aimLow: true, targets: baseTargets, maxExercises: Math.max(3, SPOTLIGHT_DAY_EXERCISES - mostSpot), exercises: input.exercises.filter((e) => !spotIds.has(e.id) && !e.volume.some((v) => spot.includes(v.group) && v.weight === 1)) };
  /** The whole Spotlight week with the rest of the body given `extra` minutes more than the plain time left (supersets
   *  give time back after the build) */
  const run = (extra: number): RoutineDay[] => {
    const base = deps.generate({ ...baseInput, maxMinutes: Math.max(15, Math.round(input.maxMinutes - avgSpot + extra)) });
    for (const d of base) {
      const s = d.weekday != null ? spotDays.get(d.weekday) : undefined;
      if (!s?.length) continue;
      d.slots = [...s.map((x) => ({ ...x })), ...d.slots];
      if (!d.title || d.title === "Rest") d.title = "Spotlight";
    }
    evenOut(base, trainDays, baseTargets, exById, limit);
    if (spot.includes("back")) lowerBackRest(base, exById, pool, input.goal, (e) => deps.repsFor(e, input.goal, restSec));
    capDays(base, trainDays, baseTargets, exById, limit);
    fillAngles(base, trainDays, baseTargets, exById, baseInput.exercises, limit, input.goal, (e) => deps.repsFor(e, input.goal, restSec));
    for (const d of base) if (d.slots.length) pairSupersets(d, exById, limit);
    // Over the length: sets come off the other exercises (most first, never under 2); Spotlight sets stay
    for (const d of base) for (let guard = 0; guard < 40 && slotsMinutes(d.slots) > limit; guard++) {
      const o = d.slots.filter((x) => !x.id.startsWith(SPOT_PREFIX) && x.sets > 2).sort((a, b) => b.sets - a.sets)[0];
      if (!o) break;
      o.sets--;
    }
    topUp(base, baseTargets, exById, limit);
    trimDose(base, spot, exById);
    // No 2-set exercises where it can be helped (as the normal build): a third set when the day has the time
    // …only when every muscle of it stays under its ceiling and 11 sets that workout
    const tmax = new Map(baseTargets.map((t) => [t.group, t.off ? null : t.max]));
    const week = () => { const m = new Map<MuscleGroup, number>(); for (const y of base.flatMap((d) => d.slots)) for (const v of exById.get(y.exerciseId)?.volume ?? []) m.set(v.group, (m.get(v.group) ?? 0) + y.sets * v.weight); return m; };
    for (const d of base) for (const x of d.slots) {
      if (x.sets !== 2 || slotsMinutes(d.slots.map((y) => (y === x ? { ...y, sets: 3 } : y))) > limit) continue;
      const vol = week(), ex = exById.get(x.exerciseId);
      const room = ex?.volume.every((v) => { const mx = tmax.get(v.group); const dose = d.slots.reduce((a, y) => a + y.sets * (exById.get(y.exerciseId)?.volume.find((w) => w.group === v.group)?.weight ?? 0), 0);
        return (mx == null || (vol.get(v.group) ?? 0) + v.weight <= mx) && dose + v.weight <= MAX_SESSION_SETS; });
      if (room && restOkWithSet(base, d, x, exById)) x.sets = 3;
    }
    return base;
  };
  // Try a few time budgets; keep the one that leaves the fewest sets short of the minimums, within the length
  const short = (days: RoutineDay[]) => {
    const vol = new Map<MuscleGroup, number>();
    for (const x of days.flatMap((d) => d.slots)) for (const v of exById.get(x.exerciseId)?.volume ?? []) vol.set(v.group, (vol.get(v.group) ?? 0) + x.sets * v.weight);
    return baseTargets.reduce((a, t) => a + (t.off || t.min == null ? 0 : Math.max(0, t.min - (vol.get(t.group) ?? 0))), 0)
      + 50 * days.filter((d) => slotsMinutes(d.slots) > limit).length;
  };
  let best: RoutineDay[] | null = null, bestShort = Infinity;
  for (const extra of [0, 10, 20]) {
    const plan = run(extra), sh = short(plan);
    if (sh < bestShort - 0.25) { best = plan; bestShort = sh; }
    if (sh === 0) break;
  }
  return best!;
}

/** Same number of exercises on every training day where it can be (Leo, Dec 7 2026: 6 everywhere beats 5 and 7; a
 *  preference, not a rule): whole non-Spotlight exercises move from the busiest day to the lightest when that day's theme
 *  trains the muscle, the exercise isn't there yet, the time holds, 11 sets a muscle a workout holds and every muscle
 *  keeps its rest days between hard workouts */
function evenOut(days: RoutineDay[], trainDays: number[], targets: VolumeTarget[], exById: Map<string, Exercise>, limit: number) {
  const themeOf = chooseThemes(trainDays, targets);
  const train = days.filter((d) => d.weekday != null && trainDays.includes(d.weekday));
  const mainOf = (x: Slot) => exById.get(x.exerciseId)?.volume.find((v) => v.weight === 1)?.group;
  const direct = (d: RoutineDay, g: MuscleGroup) => d.slots.reduce((a, x) => a + (exById.get(x.exerciseId)?.volume.some((v) => v.group === g && v.weight === 1) ? x.sets : 0), 0);
  const dose = (d: RoutineDay, g: MuscleGroup) => d.slots.reduce((a, x) => a + x.sets * (exById.get(x.exerciseId)?.volume.find((v) => v.group === g)?.weight ?? 0), 0);
  const rested = (g: MuscleGroup) => restsEnough(train.filter((d) => direct(d, g) >= HARD_SETS).map((d) => d.weekday!), g);
  for (let guard = 0; guard < 30; guard++) {
    const by = [...train].sort((a, b) => b.slots.length - a.slots.length);
    let moved = false;
    for (const H of by) for (const L of [...by].reverse()) {
      if (moved || H.slots.length - L.slots.length < 2) continue;
      for (const x of H.slots.filter((y) => !y.id.startsWith(SPOT_PREFIX)).sort((a, b) => a.sets - b.sets)) {
        const g = mainOf(x), ex = exById.get(x.exerciseId);
        if (!g || !ex || !allowedDaysFor(g, trainDays, themeOf).includes(L.weekday!) || L.slots.some((y) => y.exerciseId === x.exerciseId)) continue;
        if (slotsMinutes([...L.slots, x]) > limit || ex.volume.some((v) => dose(L, v.group) + x.sets * v.weight > MAX_SESSION_SETS)) continue;
        const groups = ex.volume.filter((v) => v.weight === 1).map((v) => v.group), before = groups.map(rested);
        H.slots = H.slots.filter((y) => y !== x); L.slots = [...L.slots, x];
        if (groups.every((m, i) => !before[i] || rested(m))) { moved = true; break; }
        L.slots = L.slots.filter((y) => y !== x); H.slots = [...H.slots, x];
      }
    }
    if (!moved) break;
  }
}

/** Slot ids of the Spotlight exercises (tagged when built) */
export function spotlightSlotIds(days: RoutineDay[], _spot?: MuscleGroup[], _exMap?: Map<string, Exercise>): Set<string> {
  return new Set(days.flatMap((d) => d.slots).filter((s) => s.id.startsWith(SPOT_PREFIX)).map((s) => s.id));
}

/** Equipment that comes with you to any spot (Leo, Dec 7 2026: dumbbells can be brought next to the cables) */
const PORTABLE = new Set(["dumbbell", "fixedBar"]);
/** Spots that hold more than one exercise: the same cable station, Smith or bar. A machine or anything else is its own
 *  spot (two different machines can't be held at once in a gym) */
const SHARED_SPOT = new Set(["cable", "smith", "barbell"]);
/** Dumbbells or a fixed bar on a preacher pad or a bench (lying, leaning or sitting on it): the bench is a spot of its own
 *  (Leo, Dec 8 2026: a Zottman Preacher Curl with a cable pushdown is two stations; a bench can't always be moved next
 *  to the cables). Two bench exercises share one bench. From the
 *  exercise's name and setup; a bench that's only an option ("thighs or a bench", "a bench or rack") doesn't count. */
const benchOf = (e: Pick<Exercise, "name" | "setup">): "preacher" | "bench" | null => {
  const txt = [e.name, ...(e.setup ?? [])].join(" ");
  if (/preacher/i.test(txt)) return "preacher";
  const t = txt.replace(/(thighs|knee) or a bench|a bench or (a )?rack/gi, "");
  // (sitting needs a bench too: a concentration curl, a seated calf raise)
  return /\bbench\b|\blie (flat|face|on your side|on a)\b|\bpad\b|\bback support\b|\bsit\b/i.test(t) && !/\bon the floor\b/i.test(t) ? "bench" : null;
};
/** The spot an exercise holds in the gym, or null when it comes with you */
const spotOf = (e: Exercise): string | null =>
  PORTABLE.has(e.equipment) ? benchOf(e) : SHARED_SPOT.has(e.equipment) ? e.equipment : "own:" + e.id;
/** Two exercises can be a superset: one spot in the gym only (Leo's table, Dec 7 2026) */
export function supersetOk(a: Exercise, b: Exercise): boolean {
  if (a.id === b.id) return false;
  const sa = spotOf(a), sb = spotOf(b);
  return sa == null || sb == null || sa === sb;
}

/** Opposite muscles (one pulls where the other pushes): supersets of these cost about nothing in growth (Leo, Dec 8 2026) */
const OPPOSITE: [MuscleGroup, MuscleGroup][] = [["biceps", "triceps"], ["chest", "back"], ["quads", "hamstrings"], ["frontDelts", "rearDelts"], ["adductors", "glutes"]];
const opposite = (a?: MuscleGroup, b?: MuscleGroup) => !!a && !!b && OPPOSITE.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

/** Supersets on a Spotlight day: isolation exercises that share one gym spot go back to back. Opposite muscles always
 *  (curl + pushdown: same growth, less time); other pairs only while the day is over its length (the second exercise
 *  loses reps from fatigue, so only when the time is needed; Leo, Dec 8 2026). Spotlight ones first; heavy compound
 *  lifts keep their full rest (*judgment*). */
function pairSupersets(d: RoutineDay, exById: Map<string, Exercise>, limit: number) {
  const ex = (s: Slot) => exById.get(s.exerciseId);
  const main = (s: Slot) => ex(s)?.volume.find((v) => v.weight === 1)?.group;
  const free = d.slots.filter((s) => !s.supersetGroup && ex(s) && !ex(s)!.compound && !ex(s)!.isHeavy && ex(s)!.measure !== "time");
  const pairs: [Slot, Slot][] = [];
  const taken = new Set<Slot>();
  /** The day with these pairs next to each other (copies, for the time) */
  const arranged = () => {
    const out: Slot[] = [];
    for (const x of d.slots) {
      if (out.some((y) => y.id === x.id)) continue;
      const i = pairs.findIndex(([p, q]) => p === x || q === x);
      if (i < 0) out.push(x); else out.push({ ...pairs[i][0], supersetGroup: "p" + i }, { ...pairs[i][1], supersetGroup: "p" + i });
    }
    return out;
  };
  const linkedMinutes = () => slotsMinutes(arranged());
  for (const oppositeOnly of [true, false]) for (const a of free) {
    if (taken.has(a)) continue;
    // Other pairs only while the day is still over its length
    if (!oppositeOnly && linkedMinutes() <= limit) break;
    const okB = (x: Slot) => x !== a && !taken.has(x) && main(x) !== main(a) && supersetOk(ex(a)!, ex(x)!) && (!oppositeOnly || opposite(main(a), main(x)));
    // A Spotlight exercise pairs with the other Spotlight one when it can (curl + pushdown)
    const b = (a.id.startsWith(SPOT_PREFIX) ? free.find((x) => okB(x) && x.id.startsWith(SPOT_PREFIX)) : undefined) ?? free.find(okB);
    if (!b) continue;
    taken.add(a); taken.add(b); pairs.push([a, b]);
  }
  if (!pairs.length) return;
  // Each pair together, where the first of the two was; drop sets don't mix with supersets
  const letters = "ABCDEFGHIJ";
  pairs.forEach(([a, b], i) => { a.supersetGroup = b.supersetGroup = letters[i]; a.dropSet = b.dropSet = undefined; a.restSec = b.restSec = Math.max(a.restSec, b.restSec); });
  const out: Slot[] = [];
  for (const s of d.slots) {
    if (out.includes(s)) continue;
    const p = pairs.find(([a, b]) => a === s || b === s);
    if (p) out.push(p[0], p[1]); else out.push(s);
  }
  // Spotlight exercises stay first (decided rule): their pairs and singles, then the rest in the same order
  const isSpot = (x: Slot) => x.id.startsWith(SPOT_PREFIX) || (!!x.supersetGroup && out.some((y) => y.supersetGroup === x.supersetGroup && y.id.startsWith(SPOT_PREFIX)));
  d.slots = [...out.filter(isSpot), ...out.filter((x) => !isSpot(x))];
}

/** One set more on this slot keeps every muscle it trains directly rested enough (hard days, 4+ direct sets, apart) */
function restOkWithSet(days: RoutineDay[], d: RoutineDay, s: Slot, exById: Map<string, Exercise>, by = 1): boolean {
  const ex = exById.get(s.exerciseId);
  if (!ex) return false;
  const direct = (x: RoutineDay, g: MuscleGroup) => x.slots.reduce((a, y) => a + (exById.get(y.exerciseId)?.volume.some((v) => v.group === g && v.weight === 1) ? y.sets : 0), 0) + (x === d ? by : 0);
  return ex.volume.filter((v) => v.weight === 1).every((v) => {
    const hard = days.filter((x) => x.weekday != null && x.slots.length && direct(x, v.group) >= HARD_SETS).map((x) => x.weekday!);
    const before = days.filter((x) => x.weekday != null && x.slots.length && direct(x, v.group) - (x === d ? by : 0) >= HARD_SETS).map((x) => x.weekday!);
    return restsEnough(hard, v.group) || !restsEnough(before, v.group);
  });
}

/** `by` more sets of this exercise keep every muscle it trains at or under its ceiling */
function underCeilings(vol: Map<MuscleGroup, number>, ex: Exercise, by: number, targets: VolumeTarget[]): boolean {
  return ex.volume.every((v) => { const t = targets.find((x) => x.group === v.group); return !t || t.off || t.max == null || (vol.get(v.group) ?? 0) + by * v.weight <= t.max + 1e-9; });
}

/** Time the supersets saved goes back to muscles still under their minimum: a set more on their own exercises (4 at
 *  most), while the day stays within its length */
function topUp(days: RoutineDay[], targets: VolumeTarget[], exById: Map<string, Exercise>, limit: number) {
  const vol = () => {
    const m = new Map<MuscleGroup, number>();
    for (const s of days.flatMap((d) => d.slots)) for (const v of exById.get(s.exerciseId)?.volume ?? []) m.set(v.group, (m.get(v.group) ?? 0) + s.sets * v.weight);
    return m;
  };
  for (const t of targets) {
    if (t.off || t.min == null) continue;
    for (let guard = 0; guard < 8 && (vol().get(t.group) ?? 0) < t.min; guard++) {
      const hit = days.flatMap((d) => d.slots.map((s) => ({ d, s })))
        .filter(({ d, s }) => !s.id.startsWith(SPOT_PREFIX) && s.sets < 4 && exById.get(s.exerciseId)?.volume.some((v) => v.group === t.group && v.weight === 1)
          && slotsMinutes(d.slots.map((x) => (x === s ? { ...x, sets: x.sets + 1 } : x))) <= limit && restOkWithSet(days, d, s, exById)
          && underCeilings(vol(), exById.get(s.exerciseId)!, 1, targets))
        .sort((a, b) => slotsMinutes(a.d.slots) - slotsMinutes(b.d.slots))[0];
      if (!hit) break;
      hit.s.sets++;
    }
  }
}

/** Every angle, without a 7th exercise (Leo, Dec 7 2026: 7 is too much): an angle still missing gets an exercise of its
 *  own on any training day under the day's exercise count, even one whose theme is for other muscles (a leg curl at the
 *  end of a Push day), when the time, 11 sets a workout and the muscle's rest days allow. 2 sets (the angle's minimum). */
function fillAngles(days: RoutineDay[], trainDays: number[], targets: VolumeTarget[], exById: Map<string, Exercise>, pool: Exercise[], limit: number,
  goal: Goal, reps: (e: Exercise) => Pick<Slot, "repMin" | "repMax" | "restSec">) {
  const train = days.filter((d) => d.weekday != null && trainDays.includes(d.weekday) && d.slots.length);
  const cap = SPOTLIGHT_DAY_EXERCISES;
  const all = () => train.flatMap((d) => d.slots);
  const direct = (d: RoutineDay, g: MuscleGroup) => d.slots.reduce((a, x) => a + (exById.get(x.exerciseId)?.volume.some((v) => v.group === g && v.weight === 1) ? x.sets : 0), 0);
  const dose = (d: RoutineDay, g: MuscleGroup) => d.slots.reduce((a, x) => a + x.sets * (exById.get(x.exerciseId)?.volume.find((v) => v.group === g)?.weight ?? 0), 0);
  for (const t of targets) {
    const g = t.group, jobs = ANGLES[g] ?? [];
    if (t.off || t.min == null || jobs.length < 2) continue;
    for (const job of jobs) {
      if (anglesCovered(all(), exById, g).has(job)) continue;
      const used = new Set(all().map((x) => x.exerciseId));
      const vol = new Map<MuscleGroup, number>();
      for (const y of all()) for (const v of exById.get(y.exerciseId)?.volume ?? []) vol.set(v.group, (vol.get(v.group) ?? 0) + y.sets * v.weight);
      const ex = pool.filter((e) => !e.archived && e.measure !== "time" && !used.has(e.id) && e.volume.some((v) => v.group === g && v.weight === 1) && [e.jobs?.[g]].flat().includes(job) && underCeilings(vol, e, 2, targets.filter((x) => x.group !== g)))
        .sort((a, b) => tierPoints(b) + (isTopPick(b, goal) ? 4 : 0) - tierPoints(a) - (isTopPick(a, goal) ? 4 : 0))[0];
      if (!ex) continue;
      const slot: Slot = { id: "slot-" + uid().slice(0, 8), exerciseId: ex.id, sets: 2, ...reps(ex) };
      // Fewest exercises first, then the shortest day
      const day = [...train].sort((a, b) => a.slots.length - b.slots.length || slotsMinutes(a.slots) - slotsMinutes(b.slots)).find((d) => {
        if (d.slots.length >= cap || slotsMinutes([...d.slots, slot]) > limit) return false;
        if (ex.volume.some((v) => dose(d, v.group) + 2 * v.weight > MAX_SESSION_SETS)) return false;
        // Its rest days: hard days (4+ direct sets) of each of its muscles stay far enough apart with it added
        return ex.volume.filter((v) => v.weight === 1).every((v) => {
          const hard = train.filter((x) => direct(x, v.group) + (x === d ? 2 : 0) >= HARD_SETS).map((x) => x.weekday!);
          return restsEnough(hard, v.group);
        });
      });
      if (day) day.slots = [...day.slots, slot];
    }
  }
}

/** At most SPOTLIGHT_DAY_EXERCISES a day, a hard limit (Leo, Dec 7 2026: 7 is too much). A day over it: one of its other
 *  exercises moves to a day with room (any theme, time, 11 a workout and rest days allowing); else the one whose muscles
 *  keep their minimum and angles best without it goes (the time it frees goes back as sets later, topUp) */
function capDays(days: RoutineDay[], trainDays: number[], targets: VolumeTarget[], exById: Map<string, Exercise>, limit: number) {
  const train = days.filter((d) => d.weekday != null && trainDays.includes(d.weekday) && d.slots.length);
  const cap = SPOTLIGHT_DAY_EXERCISES;
  const tmap = new Map(targets.map((t) => [t.group, t]));
  const direct = (d: RoutineDay, g: MuscleGroup) => d.slots.reduce((a, x) => a + (exById.get(x.exerciseId)?.volume.some((v) => v.group === g && v.weight === 1) ? x.sets : 0), 0);
  const dose = (d: RoutineDay, g: MuscleGroup) => d.slots.reduce((a, x) => a + x.sets * (exById.get(x.exerciseId)?.volume.find((v) => v.group === g)?.weight ?? 0), 0);
  const week = () => { const m = new Map<MuscleGroup, number>(); for (const y of train.flatMap((d) => d.slots)) for (const v of exById.get(y.exerciseId)?.volume ?? []) m.set(v.group, (m.get(v.group) ?? 0) + y.sets * v.weight); return m; };
  for (let guard = 0; guard < 40; guard++) {
    const H = train.find((d) => d.slots.length > cap);
    if (!H) break;
    const others = H.slots.filter((x) => !x.id.startsWith(SPOT_PREFIX));
    let moved = false;
    for (const x of [...others].sort((a, b) => a.sets - b.sets)) {
      const ex = exById.get(x.exerciseId)!;
      const L = [...train].filter((d) => d !== H && d.slots.length < cap && !d.slots.some((y) => y.exerciseId === x.exerciseId)
        && slotsMinutes([...d.slots, x]) <= limit && ex.volume.every((v) => dose(d, v.group) + x.sets * v.weight <= MAX_SESSION_SETS))
        .sort((a, b) => a.slots.length - b.slots.length)
        .find((d) => {
          H.slots = H.slots.filter((y) => y !== x); d.slots = [...d.slots, x];
          const ok = ex.volume.filter((v) => v.weight === 1).every((v) => restsEnough(train.filter((z) => direct(z, v.group) >= HARD_SETS).map((z) => z.weekday!), v.group));
          d.slots = d.slots.filter((y) => y !== x); H.slots = [...H.slots, x];
          return ok;
        });
      if (L) { H.slots = H.slots.filter((y) => y !== x); L.slots = [...L.slots, x]; moved = true; break; }
    }
    if (moved) continue;
    // Nowhere to go: drop the exercise that costs least (muscles furthest above their minimum, angles kept first)
    const vol = week(), all = train.flatMap((d) => d.slots);
    const cost = (x: Slot) => {
      const ex = exById.get(x.exerciseId)!, after = all.filter((y) => y !== x);
      let c = 0;
      for (const v of ex.volume) {
        const t = tmap.get(v.group);
        if (!t || t.off || t.min == null) continue;
        c += Math.max(0, t.min - ((vol.get(v.group) ?? 0) - x.sets * v.weight)) * 10;
        if ((ANGLES[v.group]?.length ?? 0) > 1) for (const j of anglesCovered(all, exById, v.group)) if (!anglesCovered(after, exById, v.group).has(j)) c += 100;
      }
      return c;
    };
    const drop = [...others].sort((a, b) => cost(a) - cost(b))[0];
    if (!drop) break;
    H.slots = H.slots.filter((y) => y !== drop);
  }
}

/** 11 sets a muscle a workout (No overtraining), the Spotlight exercises' half sets included: the rest-of-body build
 *  doesn't see those, so a day over it loses sets from that muscle's other exercises (most first, never under 2) */
function trimDose(days: RoutineDay[], spot: MuscleGroup[], exById: Map<string, Exercise>) {
  for (const d of days) for (let guard = 0; guard < 30; guard++) {
    const dose = new Map<MuscleGroup, number>();
    for (const x of d.slots) for (const v of exById.get(x.exerciseId)?.volume ?? []) dose.set(v.group, (dose.get(v.group) ?? 0) + x.sets * v.weight);
    const over = [...dose].find(([g, n]) => !spot.includes(g) && n > MAX_SESSION_SETS + 1e-9);
    if (!over) break;
    const x = d.slots.filter((y) => !isSpotlightSlot(y) && y.sets > 2 && exById.get(y.exerciseId)?.volume.some((v) => v.group === over[0])).sort((a, b) => b.sets - a.sets)[0];
    if (!x) break;
    x.sets--;
  }
}

/** Back Spotlight: the lower back keeps its rest days (2, like the back) between days with lower-back work, the rest of
 *  the body's hinges (a deadlift for hamstrings) included. A Spotlight lower-back exercise too close to one becomes a
 *  lats or upper-back exercise not used yet that week. */
function lowerBackRest(days: RoutineDay[], exById: Map<string, Exercise>, pool: Exercise[], goal: Goal, reps: (e: Exercise) => Pick<Slot, "repMin" | "repMax" | "restSec">) {
  const lower = (x: Slot) => [exById.get(x.exerciseId)?.jobs?.back].flat().includes("lower back");
  const pos = (d: RoutineDay) => (d.weekday! + 6) % 7;
  const train = days.filter((d) => d.weekday != null && d.slots.length);
  for (let guard = 0; guard < 10; guard++) {
    const lb = train.filter((d) => d.slots.some(lower));
    const clash = lb.flatMap((a) => lb.filter((b) => a !== b && ((pos(b) - pos(a) + 7) % 7) - 1 < 2 && ((pos(b) - pos(a) + 7) % 7) > 0).map((b) => [a, b] as const))
      // The day whose lower-back work is a Spotlight exercise changes
      .find(([a, b]) => a.slots.some((x) => lower(x) && isSpotlightSlot(x)) || b.slots.some((x) => lower(x) && isSpotlightSlot(x)));
    if (!clash) break;
    const d = clash.find((x) => x.slots.some((y) => lower(y) && isSpotlightSlot(y)))!;
    const slot = d.slots.find((y) => lower(y) && isSpotlightSlot(y))!;
    const used = new Set(train.flatMap((x) => x.slots.map((y) => y.exerciseId)));
    const alt = pool.filter((e) => !used.has(e.id) && e.measure !== "time" && e.volume.some((v) => v.group === "back" && v.weight === 1) && ![e.jobs?.back].flat().includes("lower back"))
      .sort((a, b) => tierPoints(b) + (isTopPick(b, goal) ? 4 : 0) - tierPoints(a) - (isTopPick(a, goal) ? 4 : 0))[0];
    if (!alt) break;
    Object.assign(slot, { exerciseId: alt.id, ...reps(alt) });
  }
}
