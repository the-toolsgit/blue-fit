// The whole week of a plan at a glance: a tile per muscle, and whether the routine "checks all the boxes" for the
// user's goal (Plan → Week check). The rules are universal (training research), never taken from a plan.
// Pure and framework-free. Numbers marked *judgment* are our own reasoning; the rest cite their source.
import { ANGLES, NEEDS_HEAVY_LIGHT, restDaysOf, RULES, STRETCH_CHECKED } from "./muscles";
import { muscleLabel, MUSCLE_GROUPS, type Exercise, type Goal, type MuscleGroup, type Routine, type RoutineDay, type Slot, type VolumeTarget } from "./types";
import { formatTarget, isFocus, planVolume, slotVolumeSets } from "./volume";
import { fmtNum } from "./util";
import { slotsMinutes } from "./timeEstimate";

/**
 * The jobs (movement patterns / regions) each muscle needs to be fully trained, from anatomy. Varying exercises across
 * these grows a muscle more evenly than one exercise (Costa 2021; Kassiano 2022). Examples:
 * biceps: long head (arm behind the body, e.g. incline curl) + short head (arm in front, e.g. preacher curl) + brachialis
 *   (a separate muscle under the biceps that pushes it up; neutral or palms-down grip shifts work to it: hammer, reverse
 *   curl). Regional growth differs with arm position (Pedrosa 2023); Leo, Nov 18 2026: counted as biceps;
 * triceps: long head (arm overhead: overhead extensions grow it most, Maeo 2023) + lateral head + medial head (arm at the
 *   side: pushdown, kickback, dip; the medial head works in every extension, so it's tagged with the arm-down moves);
 * quads: squat/press + knee extension (only extensions grow the rectus femoris well, Ema 2016; Zabaleta-Korta 2021);
 * hamstrings: knee flexion + hip hinge (a hip exercise grew a part a knee exercise grew less, Bourne 2017);
 * calves: straight-knee (gastrocnemius) + bent-knee (soleus);
 * back (Nov 18 2026, by region): lats (pulldowns, straight-arm pulldowns, rows with the elbow tucked) + upper back
 *   (rows: rhomboids, mid traps, teres) + lower back (spinal erectors: hip hinges, back extensions);
 * glutes: glute max (hip extension: thrusts, squats, presses) + glute medius (abduction);
 * abs: rectus abs (crunches, leg raises: "upper/lower abs" is one muscle) + obliques (twists, side bends).
 * A muscle with one job has no job check.
 */
/** Angles per muscle, from the muscle database (seed/muscles.json; was hard-coded here until Nov 20 2026). */
export const JOBS = ANGLES;
/** Muscles the Stretch check asks about (database: muscles with a stretch rule that is checked). Studies: biceps
 *  (Pedrosa 2023), triceps (Maeo 2023), quads (Pedrosa 2022), hamstrings (Maeo 2021), calves (Kassiano 2023); chest
 *  and lats by analogy (*judgment*). */
export const STRETCH_MUSCLES = STRETCH_CHECKED;

/** Most sets for one muscle in one workout (indirect count ½) before extra sets add little: growth levels off at
 *  ~11 fractional sets per session (Remmert 2025 meta-regression, preprint). From the muscle database rules. */
export const MAX_SESSION_SETS = RULES.maxSetsPerWorkout.value;
/** Weekly sets above which a muscle needs 2+ days (muscle database rules.twoDaysAbove) */
export const TWO_DAYS_ABOVE = RULES.twoDaysAbove.value;
/** Up to this many sets over MAX_SESSION_SETS is only a warning (yellow), not a red miss; it still doesn't pass
 *  (Leo, Nov 20 2026: "not a huge deal"). */
export const SESSION_SETS_WARN = RULES.maxSetsPerWorkout.warnUpTo - RULES.maxSetsPerWorkout.value;
/** Sets for a muscle in one day that count as hard work for recovery (*judgment*, database rules). */
export const HARD_SETS = RULES.hardSets.value;
/** Rep ranges (middle of the range). Growth: similar results anywhere from ~6 to ~30 reps taken close to failure
 *  (Schoenfeld 2017, 2021). Heavy ≤ 10 and light ≥ 12 for the mix (*judgment*). From the database rules. */
export const GROWTH_REPS = [RULES.growthReps.min, RULES.growthReps.max] as const;
export const HEAVY_REPS = RULES.heavyMaxReps, LIGHT_REPS = RULES.lightMinReps;
/** Rest: over ~60 s grows a little more, past ~90 s adds nothing (Singer 2024; Schoenfeld 2016); a Tip, never red.
 *  Strength: 3+ min (ACSM 2009). Endurance: ≤ 90 s (ACSM 2009). */
export const GROWTH_REST = 60, STRENGTH_REST = 180, ENDURANCE_REST = 90;

export type JobState = "hit" | "short" | "none";
export interface Tile {
  group: MuscleGroup;
  /** Planned sets for the week (indirect = ½) */
  week: number;
  /** Days that train it directly */
  days: number;
  target?: VolumeTarget;
  status: "ok" | "below" | "above" | "off";
  /** sets: effective weekly sets on that angle (direct 1, indirect ½) */
  jobs: { name: string; state: JobState; sets: number }[];
}
export type CheckId = "volume" | "jobs" | "stretch" | "frequency" | "dose" | "recovery" | "reps" | "mix" | "rest" | "heavy";
export interface Check { id: CheckId; label: string; pass: boolean; detail: string;
  /** What's missing, one per line: who (muscle or exercise) and what ("Back", "no lower back"). Empty when passed. */
  issues: { who: string; what: string }[];
  /** The rule in one line (what passing means), e.g. "11 or fewer sets per muscle per workout" */
  rule: string;
  /** Not passed, but only by a little: shown as a yellow warning instead of red (still not counted as passed) */
  warn?: boolean;
  /** Nothing to judge yet (the plan has no exercises): shown gray, not passed (Nov 21 2026) */
  pending?: boolean }
export interface ScorePart { id: "volume" | "parts" | "recovery" | "failure" | "twice" | "dose"; label: string; points: number; max: number; note: string }
export interface WeekScore { score: number; parts: ScorePart[] }
export interface WeekInsight { days: number; sets: number; minutes: number; muscles: number; tiles: Tile[]; checks: Check[]; score: WeekScore }

/** The week's score: starts at SCORE_BASE, the rest is earned (weights are *judgment*, Leo Nov 18 2026). */
export const SCORE_BASE = 20;
export const SCORE_WEIGHTS = { volume: 25, parts: 20, recovery: 15, failure: 10, twice: 10 } as const;
/** Points off for each muscle-workout over MAX_SESSION_SETS (*judgment*) */
export const DOSE_PENALTY = 2;

/** Two exercises that train this angle as direct work: top picks for the goal first, then ★, then by name. */
export function angleExamples(exMap: Map<string, Exercise>, g: MuscleGroup, job: string, goal: Goal = "growth"): string[] {
  // Exercises that train the muscle directly first; half-set ones count too (lower back is never trained directly)
  const pick = (e: Exercise) => (isDirect(e, g) ? 0 : 3) + (e.preferred?.goals.includes(goal === "strength" ? "strength" : "growth") ? 0 : e.isHeavy ? 1 : 2);
  const seen = new Set<string>();
  return [...exMap.values()].filter((e) => {
    if (seen.has(e.id) || e.archived || !e.volume.some((v) => v.group === g)) return false;
    seen.add(e.id);
    const j = e.jobs?.[g];
    return j != null && (Array.isArray(j) ? j.includes(job) : j === job);
  }).sort((a, b) => pick(a) - pick(b) || a.name.localeCompare(b.name))
    // Two versions of one exercise ("45° Back Extension (Glutes)" / "(Hamstrings)") read the same: keep the first
    .filter((e, _, all) => all.find((x) => base(x.name) === base(e.name)) === e).slice(0, 2).map((e) => e.name);
}

/** Effective sets an angle needs in a week to count as trained: direct sets 1, indirect ½ (Pelland 2024's ½ credit);
 *  2 matches the builder's floor per angle (*judgment*, Leo agreed Nov 23 2026). An angle no exercise trains directly
 *  (lower back: hinges count ½ for back) is covered by any set. */
export const ANGLE_MIN_SETS = 2;
const directJobs = new WeakMap<Map<string, Exercise>, Set<string>>();
/** Does any exercise train this angle of g directly? (cached per exercise map) */
const hasDirect = (exMap: Map<string, Exercise>, g: MuscleGroup, job: string) => {
  let set = directJobs.get(exMap);
  if (!set) {
    set = new Set();
    for (const e of exMap.values()) for (const v of e.volume) if (v.weight === 1) for (const j of [e.jobs?.[v.group]].flat()) if (j) set.add(v.group + "|" + j);
    directJobs.set(exMap, set);
  }
  return set.has(g + "|" + job);
};
/** Effective weekly sets per angle of g in these slots (direct 1, indirect ½). Pure. */
export function angleSets(slots: Slot[], exMap: Map<string, Exercise>, g: MuscleGroup): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of slots) {
    const e = exMap.get(s.exerciseId), j = e?.jobs?.[g];
    if (!e || j == null) continue;
    const w = e.volume.find((v) => v.group === g)?.weight ?? 0.5;
    for (const one of [j].flat()) if (one) out.set(one, (out.get(one) ?? 0) + slotVolumeSets(s) * w);
  }
  return out;
}
/** The angles of g these slots train enough (see ANGLE_MIN_SETS). Pure. */
export function anglesCovered(slots: Slot[], exMap: Map<string, Exercise>, g: MuscleGroup): Set<string> {
  const sets = angleSets(slots, exMap, g);
  return new Set([...sets].filter(([j, n]) => n >= ANGLE_MIN_SETS - 1e-9 || !hasDirect(exMap, g, j)).map(([j]) => j));
}

/** Exercise name without its "(…)" variant */
const base = (name: string) => name.replace(/\s*\(.*\)\s*$/, "").trim().toLowerCase();

const mid = (s: Slot) => (s.repMin + s.repMax) / 2;
const isDirect = (ex: Exercise | undefined, g: MuscleGroup) => !!ex?.volume.some((v) => v.group === g && v.weight === 1);

/**
 * `failure`: muscles that get a failure set this week (from the failure picks), and whether failure applies to the
 * goal at all. Without it, failure points are given in full.
 */
export function weekInsight(routine: Routine, exMap: Map<string, Exercise>, targets: VolumeTarget[], goal: Goal = "growth",
  failure?: { muscles: Set<MuscleGroup>; eligible: (ex: Exercise) => boolean; applies: boolean },
  /** Build my plan's polish runs this hundreds of times: skip the "try …" suggestions (they scan every exercise) */
  opts?: { fast?: boolean; spotlight?: MuscleGroup[] }): WeekInsight {
  const days = routine.days.map((d) => ({ ...d, slots: d.slots.filter((s) => exMap.has(s.exerciseId)) })).filter((d) => d.slots.length);
  const slots = days.flatMap((d) => d.slots);
  const ex = (s: Slot) => exMap.get(s.exerciseId)!;
  const sets = slots.reduce((a, s) => a + s.sets, 0);
  const tmap = new Map(targets.map((t) => [t.group, t]));
  const week = new Map(planVolume(routine, exMap).map((v) => [v.group, v.sets]));
  // Holds are logged in seconds: left out of the rep checks
  const repSlots = slots.filter((s) => ex(s).measure !== "time");
  const jobsHit = (g: MuscleGroup) => anglesCovered(slots, exMap, g);
  const jobsSome = (g: MuscleGroup) => angleSets(slots, exMap, g);
  const directSets = (d: RoutineDay, g: MuscleGroup) => d.slots.filter((s) => isDirect(ex(s), g)).reduce((a, s) => a + slotVolumeSets(s), 0);
  const daysFor = (g: MuscleGroup) => days.filter((d) => directSets(d, g) > 0);
  /** Sets a muscle gets in one workout, indirect at ½ (as weekly volume counts them) */
  const daySets = (d: RoutineDay, g: MuscleGroup) => d.slots.reduce((a, s) => a + slotVolumeSets(s) * (ex(s).volume.find((v) => v.group === g)?.weight ?? 0), 0);

  // Every muscle the week trains, plus every focus muscle it doesn't (0 sets, below target) so an empty or thin plan still shows them
  for (const t of targets) if (isFocus(t) && !week.has(t.group)) week.set(t.group, 0);
  const tiles: Tile[] = [...week].filter(([g, n]) => n > 0 || isFocus(tmap.get(g))).sort((a, b) => b[1] - a[1]).map(([g, n]) => {
    const t = tmap.get(g), hit = jobsHit(g), some = jobsSome(g);
    return {
      group: g, week: n, days: daysFor(g).length, target: t,
      status: !isFocus(t) ? "off" : n < t.min ? "below" : t.max != null && n > t.max ? "above" : "ok",
      jobs: (JOBS[g] ?? []).map((name) => ({ name, state: hit.has(name) ? "hit" : (some.get(name) ?? 0) > 0 ? "short" : "none", sets: some.get(name) ?? 0 })),
    };
  });

  // Focus muscles the week trains directly (skipped muscles never fail a check)
  const main = [...new Set(slots.flatMap((s) => ex(s).volume.filter((v) => v.weight === 1).map((v) => v.group)))].filter((g) => isFocus(tmap.get(g)));
  const L = (g: MuscleGroup) => muscleLabel(g);
  const list = (xs: string[]) => xs.slice(0, 3).join(" · ") + (xs.length > 3 ? ` · +${xs.length - 3} more` : "");
  const issue = (b: string) => { const i = b.indexOf(": "); return i < 0 ? { who: "", what: b } : { who: b.slice(0, i), what: b.slice(i + 2) }; };
  const check = (id: CheckId, label: string, bad: string[], ok: string): Check => ({ id, label, pass: bad.length === 0, detail: bad.length ? list(bad) : ok, issues: bad.map(issue), rule: ok });
  const uniq = (xs: string[]) => [...new Set(xs)];

  // Weekly volume looks at every focus muscle, trained or not (a muscle the plan never trains is below its target)
  const focusAll = MUSCLE_GROUPS.map((m) => m.id).filter((g) => isFocus(tmap.get(g)));
  const volume = (minOnly: boolean) => check("volume", "Weekly volume", focusAll.flatMap((g) => {
    const t = tmap.get(g)!, w = week.get(g) ?? 0;
    const out = w < t.min! || (!minOnly && t.max != null && w > t.max);
    return out ? [`${L(g)}: ${fmtNum(w)} sets, target ${formatTarget(t)}`] : [];
  }), "Each muscle gets enough sets a week");

  // Every angle and Stretch look at every focus muscle too: one the plan doesn't train has none of its angles or stretch
  const jobs = check("jobs", "Every angle", focusAll.flatMap((g) => {
    const hit = jobsHit(g), some = jobsSome(g);
    const miss = (JOBS[g] ?? []).filter((j) => !hit.has(j));
    if (!miss.length) return [];
    const tries = opts?.fast ? [] : miss.flatMap((j) => angleExamples(exMap, g, j, goal));
    const none = miss.filter((j) => !some.get(j)), short = miss.filter((j) => some.get(j));
    const what = [...(none.length ? [`no ${none.join(", ")}`] : []), ...short.map((j) => `${j} only ${fmtNum(some.get(j)!)} of ${ANGLE_MIN_SETS} sets`)].join(", ");
    return [`${L(g)}: ${what}${tries.length ? ` · try ${tries.slice(0, 2).join(" or ")}` : ""}`];
  }), "Every muscle trained in all its movements");

  const stretch = check("stretch", "Stretch", focusAll.filter((g) => STRETCH_MUSCLES.has(g) && !slots.some((s) => ex(s).stretch?.includes(g)))
    .map((g) => `${L(g)}: no stretch exercise`), "Each muscle has an exercise that works it fully stretched (like incline curls for biceps)");

  // With the same weekly sets, once or twice a week grow a muscle about the same (Schoenfeld 2019; Pelland 2024); a
  // second day matters when the week's sets would be too many for one workout. So only muscles over MAX_SESSION_SETS a
  // week need 2+ days.
  // (the line is the muscle database's own rule, rules.twoDaysAbove: 11, the per-workout limit)
  const needsTwo = (g: MuscleGroup) => (week.get(g) ?? 0) > TWO_DAYS_ABOVE;
  const frequency = check("frequency", "Twice a week", main.filter((g) => needsTwo(g) && daysFor(g).length < 2).map((g) => `${L(g)}: ${fmtNum(week.get(g) ?? 0)} sets in one day`),
    "Muscles with many sets train on at least 2 days a week");

  const over = main.flatMap((g) => days.filter((d) => daySets(d, g) > MAX_SESSION_SETS).map((d) => ({ g, d, n: daySets(d, g) })));
  const dose0 = check("dose", "Sets per workout", uniq(over.map((o) => `${L(o.g)}: ${fmtNum(o.n)} sets on ${o.d.title}`)),
    `${MAX_SESSION_SETS} or fewer sets per muscle per workout`);
  const dose: Check = over.length && over.every((o) => o.n <= MAX_SESSION_SETS + SESSION_SETS_WARN) ? { ...dose0, warn: true } : dose0;

  // Hard work again before the muscle's full rest days are up (database: 2 for big muscles, 1 for the rest) → the shortest gap in days
  const tooSoon = (g: MuscleGroup): number | null => {
    // Spotlight muscles train almost every day on purpose: no recovery rule (Dec 7 2026), except the lower back of a Back
    // Spotlight: days with lower-back work (a hinge, a back extension) keep the back's rest days between them
    if (opts?.spotlight?.includes(g)) {
      if (g !== "back") return null;
      const lb = days.filter((d) => d.weekday != null && d.slots.some((s) => [ex(s).jobs?.back].flat().includes("lower back")));
      let worst: number | null = null;
      for (const a of lb) for (const b of lb) {
        if (a === b) continue;
        const gap = (b.weekday! - a.weekday! + 7) % 7;
        if (gap > 0 && gap - 1 < restDaysOf("back") && (worst == null || gap < worst)) worst = gap;
      }
      return worst;
    }
    const hard = days.filter((d) => d.weekday != null && directSets(d, g) >= HARD_SETS);
    const rest = restDaysOf(g);
    let worst: number | null = null;
    for (const a of hard) for (const b of hard) {
      if (a === b) continue;
      const gap = (b.weekday! - a.weekday! + 7) % 7;
      if (gap > 0 && gap - 1 < rest && (worst == null || gap < worst)) worst = gap;
    }
    return worst;
  };
  const recovery = check("recovery", "Recovery", main.flatMap((g) => {
    const gap = tooSoon(g);
    return gap ? [`${L(g)}: hard ${gap === 1 ? "two days in a row" : `${gap} days apart`}`] : [];
  }), "Every muscle rests long enough after hard work");

  // Growth is about the same from ~6 to ~30 reps, so nearly every plan passes: shown only when broken, as a Tip
  const reps0 = check("reps", "Rep range", uniq(repSlots.filter((s) => mid(s) < GROWTH_REPS[0] || mid(s) > GROWTH_REPS[1]).map((s) => `${ex(s).name}: ${s.repMin}–${s.repMax}`)),
    `Every exercise ${GROWTH_REPS[0]}–${GROWTH_REPS[1]} reps`);
  const reps: Check[] = reps0.pass ? [] : [{ ...reps0, warn: true }];

  // A nice-to-have, never a red miss: growth is about the same across rep ranges (Schoenfeld 2021); mixing helps joints,
  // recovery and strength, and is what most coaches do (Leo, Nov 20 2026)
  const mix0 = check("mix", "Heavy and light", main.flatMap((g) => {
    // Only muscles the database says need the mix (big muscles trained with compound lifts)
    if (!NEEDS_HEAVY_LIGHT.has(g)) return [];
    const own = repSlots.filter((s) => isDirect(ex(s), g));
    if (new Set(own.map((s) => s.exerciseId)).size < 2) return [];
    const heavy = own.some((s) => mid(s) <= HEAVY_REPS), light = own.some((s) => mid(s) >= LIGHT_REPS);
    return heavy && light ? [] : [`${L(g)}: ${!heavy && !light ? "no heavy or light sets" : heavy ? "no light sets" : "no heavy sets"}`];
  }), "Big muscles get some heavy and some light sets");
  const mix: Check = mix0.pass ? mix0 : { ...mix0, warn: true };

  const rest = (min: number | null, max: number | null, only?: Slot[]) => {
    const pool = only ?? slots;
    const bad = uniq(pool.filter((s) => (min != null && s.restSec < min) || (max != null && s.restSec > max)).map((s) => `${ex(s).name}: ${s.restSec} s`));
    return check("rest", min != null && max == null ? "Long rests" : "Short rests", bad,
      min === GROWTH_REST && !only ? `Rest at least ${min} seconds` : min != null ? `Rests ${min >= 120 ? `${min / 60} min` : `${min} s`} or more` : `Rests ${max} s or less`);
  };

  const tip = (c: Check): Check => (c.pass ? c : { ...c, warn: true });
  // Heavy lifts and their 3-min rests are for ★ compound lifts; ★ calf raises and shrugs go a little lighter (6–8,
  // Leo Nov 21 2026: most coaches load these small movements less)
  const stars = slots.filter((s) => ex(s).isHeavy && ex(s).compound);
  const checks0: Check[] =
    goal === "maintenance" ? [volume(true), recovery]
    : goal === "strength" ? [volume(false), jobs, frequency, recovery,
        check("heavy", "Heavy lifts", stars.length && stars.every((s) => s.repMin <= 6) ? [] : stars.length ? uniq(stars.filter((s) => s.repMin > 6).map((s) => `${ex(s).name}: ${s.repMin}+ reps`)) : ["No ★ heavy compound lift"], "★ compound lifts at 6 reps or less (calf raises and shrugs: 6–8 is fine)"),
        rest(STRENGTH_REST, null, stars)]
    : goal === "endurance" ? [volume(false), jobs, frequency, recovery,
        check("reps", "High reps", repSlots.filter((s) => mid(s) >= 15).length * 2 >= repSlots.length ? [] : ["Most exercises under 15 reps"], "Most exercises 15+ reps (ACSM 2009)"),
        rest(null, ENDURANCE_REST)]
    : [volume(false), jobs, stretch, frequency, dose, recovery, ...reps, mix, tip(rest(GROWTH_REST, null))];
  // No exercises yet: every check waits (gray), never passes; the map already shows each muscle at 0
  const checks = slots.length ? checks0 : checks0.map((c) => ({ ...c, pass: false, warn: undefined, pending: true, issues: [] }));

  // Score: each part earns its share of points
  const share = (good: number, all: number) => (all ? good / all : 1);
  // Like the Weekly volume check: every focus muscle, trained or not (Nov 22 2026; was trained ones only)
  const inTarget = focusAll.filter((g) => { const t = tmap.get(g)!, w = week.get(g) ?? 0; return w >= t.min! && (t.max == null || w <= t.max); }).length;
  const allJobs = main.flatMap((g) => (JOBS[g] ?? []).length > 1 ? (JOBS[g] ?? []).map((j) => jobsHit(g).has(j)) : []);
  const backToBack = (g: MuscleGroup) => tooSoon(g) != null;
  const failEligible = failure ? main.filter((g) => slots.some((s) => isDirect(ex(s), g) && failure.eligible(ex(s)))) : [];
  const twoNeeded = main.filter(needsTwo);
  const W = SCORE_WEIGHTS;
  const parts: ScorePart[] = [
    { id: "volume", label: "Weekly volume", max: W.volume, points: W.volume * share(inTarget, focusAll.length), note: `${inTarget} of ${focusAll.length} muscles in target` },
    { id: "parts", label: "Every angle", max: W.parts, points: W.parts * share(allJobs.filter(Boolean).length, allJobs.length), note: `${allJobs.filter(Boolean).length} of ${allJobs.length} angles trained` },
    { id: "recovery", label: "Recovery", max: W.recovery, points: W.recovery * share(main.filter((g) => !backToBack(g)).length, main.length), note: `${main.filter((g) => !backToBack(g)).length} of ${main.length} muscles rested` },
    { id: "failure", label: "Failure", max: W.failure, points: !failure || !failure.applies ? W.failure : W.failure * share(failEligible.filter((g) => failure.muscles.has(g)).length, failEligible.length),
      note: !failure || !failure.applies ? "Not used for your goal" : `${failEligible.filter((g) => failure.muscles.has(g)).length} of ${failEligible.length} muscles get a failure set` },
    { id: "twice", label: "Twice a week", max: W.twice, points: W.twice * share(twoNeeded.filter((g) => daysFor(g).length >= 2).length, twoNeeded.length), note: twoNeeded.length ? `${twoNeeded.filter((g) => daysFor(g).length >= 2).length} of ${twoNeeded.length} big muscles on 2+ days` : "No muscle needs it" },
    { id: "dose", label: "Sets per workout", max: 0, points: -DOSE_PENALTY * over.length, note: over.length ? `${over.length} over ${MAX_SESSION_SETS} in one workout` : `None over ${MAX_SESSION_SETS}` },
  ];
  // An empty plan earns nothing beyond the base
  const earned = main.length ? parts.reduce((a, p) => a + p.points, 0) : 0;
  const score = { score: Math.max(SCORE_BASE, Math.min(100, Math.round(SCORE_BASE + earned))), parts: parts.map((p) => ({ ...p, points: Math.round(p.points * 10) / 10 })) };

  const mins = days.map((d) => slotsMinutes(d.slots));
  return { days: days.length, sets, minutes: mins.length ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length / 5) * 5 : 0, muscles: main.length, tiles, checks, score };
}

/** One exercise of the routine as it works a muscle: where and how much */
export interface MuscleExercise { exerciseId: string; name: string; days: string[]; sets: number; half?: boolean }
/** The routine's exercises for one muscle, grouped by the part (job) they train (½-credit ones too, marked `half`,
 *  since they count for the Every angle check); `other` = direct work with no job tag, `indirect` = the ½-credit
 *  exercises not listed under a part (e.g. rows for biceps). Pure. */
export function exercisesFor(routine: Routine, exMap: Map<string, Exercise>, g: MuscleGroup): { parts: { job: string; exercises: MuscleExercise[] }[]; other: MuscleExercise[]; indirect: MuscleExercise[] } {
  const found = new Map<string, MuscleExercise & { weight: number }>();
  for (const d of routine.days) for (const s of d.slots) {
    const ex = exMap.get(s.exerciseId), v = ex?.volume.find((x) => x.group === g);
    if (!ex || !v) continue;
    const cur = found.get(ex.id) ?? { exerciseId: ex.id, name: ex.name, days: [], sets: 0, weight: v.weight };
    if (!cur.days.includes(d.title)) cur.days.push(d.title);
    cur.sets += s.sets;
    found.set(ex.id, cur);
  }
  const jobsOf = (id: string) => { const j = exMap.get(id)?.jobs?.[g]; return j == null ? [] : Array.isArray(j) ? j : [j]; };
  const all = [...found.values()];
  const strip = ({ weight: _w, ...x }: MuscleExercise & { weight: number }) => x;
  const multi = (JOBS[g] ?? []).length > 1;
  const inPart = (x: { exerciseId: string }) => multi && jobsOf(x.exerciseId).some((j) => (JOBS[g] ?? []).includes(j));
  // Direct work first, then the ½ ones
  const parts = (JOBS[g] ?? []).map((job) => ({ job, exercises: [...all.filter((x) => x.weight === 1), ...all.filter((x) => x.weight < 1)]
    .filter((x) => jobsOf(x.exerciseId).includes(job)).map((x) => (x.weight < 1 ? { ...strip(x), half: true } : strip(x))) }));
  return {
    parts: multi ? parts : [],
    other: all.filter((x) => x.weight === 1 && !inPart(x)).map(strip),
    indirect: all.filter((x) => x.weight < 1 && !inPart(x)).map(strip),
  };
}

/** What a plan edit (swap, removal, addition, sets) broke: muscles it pushed above their ceiling or below their
 *  minimum, and angles it left short, that were fine before. Short lines for a notice, e.g. "Traps 16 of 12–15:
 *  above target", "Traps mid/lower: 1.5 of 2 sets". Pure. */
export function editImpact(before: Routine, after: Routine, exMap: Map<string, Exercise>, targets: VolumeTarget[]): string[] {
  const vb = new Map(planVolume(before, exMap).map((v) => [v.group, v.sets])), va = new Map(planVolume(after, exMap).map((v) => [v.group, v.sets]));
  const sb = before.days.flatMap((d) => d.slots), sa = after.days.flatMap((d) => d.slots);
  const out: string[] = [];
  for (const t of targets) {
    if (!isFocus(t)) continue;
    const g = t.group, b = vb.get(g) ?? 0, a = va.get(g) ?? 0;
    if (t.max != null && a > t.max && !(b > t.max)) out.push(`${muscleLabel(g)} ${fmtNum(a)} of ${formatTarget(t)}: above target`);
    else if (t.min != null && a < t.min && !(b < t.min)) out.push(`${muscleLabel(g)} ${fmtNum(a)} of ${formatTarget(t)}: below target`);
    if ((JOBS[g] ?? []).length > 1) {
      const cb = anglesCovered(sb, exMap, g), ca = anglesCovered(sa, exMap, g), n = angleSets(sa, exMap, g);
      for (const j of JOBS[g] ?? []) if (cb.has(j) && !ca.has(j)) out.push(`${muscleLabel(g)} ${j}: ${n.get(j) ? `only ${fmtNum(n.get(j)!)} of ${ANGLE_MIN_SETS} sets` : "nothing trains it now"}`);
    }
  }
  return out;
}
