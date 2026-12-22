// Strategic "last set to failure" (mass gain and endurance). The app picks, per workout, which exercises take their
// last working set to failure; the user's on/off choice in Edit plan always wins. Pure and framework-free.
// Evidence: growth rises as sets end closer to failure (Robinson 2024); true failure adds little over stopping just
// short and costs more fatigue (Refalo 2023); failure needs roughly 24–48 h more recovery (Morán-Navarro 2017).
// Numbers marked *judgment* are our own reasoning. Rules: spec §5.
import { muscleLabel, type Exercise, type Goal, type MuscleGroup, type ProfileDraft, type Routine, type RoutineDay, type Session, type Settings, type Slot, type VolumeTarget } from "./types";
import { countsForVolume, isFocus, planVolume, slotVolumeSets, volumeShare } from "./volume";
import { HARD_SETS, MAX_SESSION_SETS } from "./workoutCheck";
import { restDaysOf } from "./muscles";
import { priorityOf } from "./volumeModel";
import { addDays, parseLocalDate, weekStart } from "./util";
import { deloadActive } from "./deload";
import { failureSet } from "./effort";
import { needsTest, type PastSets } from "./progression";
import { hasDrop } from "./dropSet";
import { slotSetsOn, spotlightView } from "./spotlight";

/** Mass gain and endurance use it. Strength and maintain don't. No profile yet counts as mass gain. */
export const failureApplies = (goal: Goal | undefined) => { const g = goal ?? "growth"; return g === "growth" || g === "endurance"; };

/** A failed rep is harmless: the stack/carriage stops it (Smith: safety stops assumed set) or you just let go/step down. */
const SAFE_TO_FAIL = new Set(["machine", "plateMachine", "cable", "smith", "bodyweight"]);
/** Arm muscles: a move whose direct muscles are only these is still one joint (e.g. hammer curl: biceps + forearms). */
const ARM = new Set<MuscleGroup>(["biceps", "forearms"]);

/** Single-joint (isolation): from the exercise's compound flag; if unknown (older custom exercises), only a move that
 *  works one muscle and nothing else, or only arm muscles, counts (a free-weight compound is never let through by guess). */
export function isolationMove(ex: Exercise): boolean {
  if (ex.compound != null) return !ex.compound;
  const direct = ex.volume.filter((v) => v.weight === 1).map((v) => v.group);
  if (direct.length > 0 && ex.volume.every((v) => ARM.has(v.group))) return true;
  return direct.length === 1 && ex.volume.length === 1;
}

/**
 * Safe to take to failure (Nov 17 2026, agreed with Leo): a failed rep must be harmless. Machines, plate-loaded
 * machines, cables, the Smith machine and bodyweight moves: yes. Free weights (barbell, dumbbell, fixed bar, other):
 * only isolation moves. ★ doesn't matter. Never an exercise flagged unsafeFailure.
 * Basis: coaches keep heavy free-weight compounds 1–2 reps short (risk of a failed rep, bigger fatigue cost) and use
 * failure on machines, cables and isolation work (expert consensus; no injury study compares them).
 */
export function failureEligible(ex: Exercise | undefined): boolean {
  // "Not safe to fail" is data only (`unsafeFailure`: seed, database and phone copies; Dec 22 2026)
  if (!ex || ex.unsafeFailure || ex.measure === "time") return false;
  if (SAFE_TO_FAIL.has(ex.equipment)) return true;
  return isolationMove(ex);
}

/** The muscle an exercise is mainly for (its first direct group). */
export const mainMuscle = (ex: Exercise | undefined): MuscleGroup | undefined => ex?.volume.find((v) => v.weight === 1)?.group;

/** Failure sets per workout (*judgment*): 3; 2 when cutting, sleep < 6 h or age 40+; 1 when two or more apply. */
export function failureBudget(p: ProfileDraft | null | undefined): { sets: number; why: string[] } {
  const why: string[] = [];
  if (p?.phase === "cutting") why.push("cutting");
  if (p?.sleepHours != null && p.sleepHours < 6) why.push("sleep under 6 h");
  if (p?.age != null && p.age >= 40) why.push("age 40+");
  return { sets: why.length === 0 ? 3 : why.length === 1 ? 2 : 1, why };
}
/** A muscle trained again within this many days doesn't get a failure set (*judgment*, from the recovery research). */
export const FAILURE_GAP_DAYS = 2;
/** No app pick (test or auto) when the rep target tops out at this or fewer (*judgment*): failure adds little on heavy
 *  sets (Lasevicius et al., PubMed 31895290: no extra gain from failure at 80% 1RM) and a failed heavy rep costs the most. */
export const FAILURE_MIN_TOP_REPS = 5;
/** …or was trained directly this many days before (*judgment*: normal sets 0–2 reps short are mostly recovered by 48 h). */
export const FAILURE_BEFORE_DAYS = 1;

/** The reason stored for a set the user turned on in Edit plan (the logger shows no "Why?" for it). */
export const MANUAL_WHY = "You turned this on in Edit plan";

export interface FailurePick { slotId: string; why: string[]; manual?: boolean }

/** The reason shown for a failure set that tests whether you're ready for more weight */
export const TEST_WHY = "Testing if you're ready for more weight";

/** The last two finished, non-deload workouts of an exercise before `date` (newest first), as sets + failure set. */
function pastOf(c: FailureContext, exerciseId: string, date: string): PastSets[] {
  return c.finished.filter((s) => s.status === "finished" && !s.deload && s.date < date)
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))
    .flatMap((s) => s.entries.filter((e) => e.exerciseId === exerciseId && e.sets.some((x) => x.done)).map((e) => ({ sets: e.sets, fail: failureSet(e) })))
    .slice(0, 2);
}

export interface FailureContext {
  routine: Routine;
  exMap: Map<string, Exercise>;
  targets: VolumeTarget[];
  settings: Settings;
  /** Finished sessions (any week; this training week's are used for the weekly totals) */
  finished: Session[];
  /** Today's local date: days from here on that aren't finished still count as planned */
  today: string;
  /** Set by spotlightContext: the Spotlight muscles and this week's number (the routine and targets already adjusted) */
  spot?: { groups: MuscleGroup[]; week: number };
}

/** A Spotlight plan seen as it is this week (Dec 7 2026): its Spotlight exercises at this week's sets, the Plan check's
 *  targets (the Spotlight muscles' own range), and the Spotlight muscles. Same context back for other plans. */
export function spotlightContext(c: FailureContext): FailureContext {
  if (c.spot || !c.routine.spotlight) return c;
  const v = spotlightView(c.routine, c.targets, c.exMap, c.today, c.finished);
  return v ? { ...c, routine: v.routine, targets: v.targets, spot: { groups: v.groups, week: v.week } } : c;
}

const dayOn = (r: Routine, date: string) => r.days.find((d) => d.weekday === parseLocalDate(date).getDay());

/** This training week's sets per muscle: what's been logged plus what's still planned (today on, not yet done). */
export function projectedWeek(c: FailureContext): Map<MuscleGroup, number> {
  const ws = weekStart(c.today, c.settings.weekStartDay), we = addDays(ws, 6);
  const out = new Map<MuscleGroup, number>();
  const add = (g: MuscleGroup, n: number) => out.set(g, (out.get(g) ?? 0) + n);
  const week = c.finished.filter((s) => s.status === "finished" && s.date >= ws && s.date <= we);
  for (const s of week) for (const e of s.entries) {
    const n = e.sets.reduce((a, x) => a + (x.done ? volumeShare(x.type) : 0), 0);
    for (const v of c.exMap.get(e.exerciseId)?.volume ?? []) add(v.group, n * v.weight);
  }
  for (let d = c.today; d <= we; d = addDays(d, 1)) {
    const day = dayOn(c.routine, d);
    // A plan day already done this week (on any date, e.g. moved earlier) isn't still to come
    if (!day || week.some((s) => s.dayId === day.id)) continue;
    for (const slot of day.slots) for (const v of c.exMap.get(slot.exerciseId)?.volume ?? []) add(v.group, slotVolumeSets(slot) * v.weight);
  }
  return out;
}

/** Days until the plan trains this muscle directly again after `date` (the plan repeats weekly); null = never. */
function nextTrained(r: Routine, exMap: Map<string, Exercise>, g: MuscleGroup, date: string): number | null {
  for (let i = 1; i <= 7; i++) {
    const day = dayOn(r, addDays(date, i));
    if (day?.slots.some((s) => exMap.get(s.exerciseId)?.volume.some((v) => v.group === g && v.weight === 1))) return i;
  }
  return null;
}

/** Whether the muscle was worked directly in the day before `date`: what was actually logged for past days
 *  (a skipped workout doesn't count), the plan for days still ahead. */
function trainedRecently(c: FailureContext, g: MuscleGroup, date: string): boolean {
  const direct = (exId: string) => !!c.exMap.get(exId)?.volume.some((v) => v.group === g && v.weight === 1);
  for (let i = 1; i <= FAILURE_BEFORE_DAYS; i++) {
    const d = addDays(date, -i);
    const logged = c.finished.filter((s) => s.status === "finished" && s.date === d);
    if (logged.some((s) => s.entries.some((e) => direct(e.exerciseId) && e.sets.some((x) => x.done && countsForVolume(x.type))))) return true;
    if (logged.length || d < c.today) continue;
    if (dayOn(c.routine, d)?.slots.some((s) => direct(s.exerciseId))) return true;
  }
  return false;
}

/**
 * Which slots of `day` (on `date`) take their last set to failure, with the reasons.
 * Manual on/off (slot.toFailure) wins. The app picks the rest, best first:
 *   only the last exercise for its muscle in the workout · not if that muscle is above its weekly target ·
 *   not if it's trained again within 2 days, or was trained the day before (logged, or planned if still ahead) · priority muscles first · then muscles below target · then later in the workout.
 */
export function planFailure(day: RoutineDay, date: string, c0: FailureContext): FailurePick[] {
  const c = spotlightContext(c0);
  // A Spotlight plan: the day at this week's sets (as its routine was adjusted); other plans as passed
  if (c.spot && c !== c0) { const w = c.spot.week; day = { ...day, slots: day.slots.map((x) => ({ ...x, sets: slotSetsOn(x, w) })) }; }
  const p = c.settings.profile;
  // Spotlight (Dec 7 2026): week 1 every set stops 2–3 reps short (no app picks for its muscles); from week 2 they may
  // fail on back-to-back days (they train almost daily by design: the 2-day and day-before rules don't apply to them)
  const spotG = new Set(c.spot?.groups ?? []);
  const easyWeek = !!c.spot && c.spot.week === 1;
  if (!failureApplies(p?.goal) || deloadActive(c.settings, date)) return [];
  const label = (g: MuscleGroup) => muscleLabel(g).toLowerCase();
  // A manual On counts only on an exercise that is safe to fail (a hold, or one turned unsafe since, is left out)
  const manual: FailurePick[] = day.slots.filter((s) => s.toFailure === true && failureEligible(c.exMap.get(s.exerciseId)))
    .map((s) => ({ slotId: s.id, why: [MANUAL_WHY], manual: true }));
  // Auto-adjust off (Settings → Workout adjustments): only failure the user turned on
  if (c.settings.autoAdjust === false) return manual;
  // Beginners (< 1 year): they grow fine without it and are still learning form
  if (p?.yearsTraining != null && p.yearsTraining < 1) return manual;
  const budget = failureBudget(p);
  const left = budget.sets - manual.length;
  if (left <= 0) return manual;
  // Extra sets come first: a muscle they bring back to its target doesn't also need failure
  const week = projectedWeek(c);
  for (const x of planExtraSets(day, date, c)) {
    const slot = day.slots.find((sl) => sl.id === x.slotId);
    for (const v of c.exMap.get(slot?.exerciseId ?? "")?.volume ?? []) week.set(v.group, (week.get(v.group) ?? 0) + v.weight);
  }
  const tmap = new Map(c.targets.map((t) => [t.group, t]));
  type Cand = { slot: Slot; index: number; prio: number; below: number; why: string[] };
  const cands: Cand[] = [];
  // Tests first: an exercise that reached the top of its rep range once, with no failure set to prove it, takes its
  // last set to failure to check if it's ready for more weight. Same safety and recovery rules as any failure set;
  // tests take priority over the app's other picks (Edit plan choices always stay).
  const tests: FailurePick[] = [];
  day.slots.forEach((slot) => {
    if (slot.toFailure !== undefined || tests.length >= left || (slot.repMax ?? slot.repMin) <= FAILURE_MIN_TOP_REPS) return;
    const ex = c.exMap.get(slot.exerciseId);
    const g = mainMuscle(ex);
    if (!g || !failureEligible(ex)) return;
    const [last] = pastOf(c, slot.exerciseId, date);
    if (!needsTest(last, slot.repMax ?? slot.repMin)) return;
    if (spotG.has(g) && easyWeek) return;
    const gap = nextTrained(c.routine, c.exMap, g, date);
    if (!spotG.has(g) && gap != null && gap <= FAILURE_GAP_DAYS) return;
    if (!spotG.has(g) && trainedRecently(c, g, date)) return;
    tests.push({ slotId: slot.id, why: [TEST_WHY] });
  });
  const tested = new Set(tests.map((t) => t.slotId));
  day.slots.forEach((slot, index) => {
    // A planned drop set is already the hard set: no other failure pick there (a weight test still goes first)
    if (slot.toFailure !== undefined || tested.has(slot.id) || hasDrop(slot) || (slot.repMax ?? slot.repMin) <= FAILURE_MIN_TOP_REPS) return;
    const ex = c.exMap.get(slot.exerciseId);
    const g = mainMuscle(ex);
    if (!g || !failureEligible(ex)) return;
    // Only the last exercise for this muscle today (failure fatigue can't hurt later sets for it)
    if (day.slots.slice(index + 1).some((s) => mainMuscle(c.exMap.get(s.exerciseId)) === g)) return;
    const t = tmap.get(g);
    const sets = week.get(g) ?? 0;
    if (isFocus(t) && t.max != null && sets > t.max) return;
    if (spotG.has(g) && easyWeek) return;
    const gap = nextTrained(c.routine, c.exMap, g, date);
    if (!spotG.has(g) && gap != null && gap <= FAILURE_GAP_DAYS) return;
    if (!spotG.has(g) && trainedRecently(c, g, date)) return;
    const pr = priorityOf(g, t);
    const below = isFocus(t) && sets < t.min;
    const why = [`Last ${label(g)} exercise`];
    if (pr === "priority") why.push("Priority muscle");
    if (below) why.push("Below weekly target");
    // The plan repeats weekly, so the next time is usually the same day next week: say so when it's past this week
    const weekEnd = addDays(weekStart(date, c.settings.weekStartDay), 6);
    // Spotlight muscles: no rest line (they train daily by design; "Spotlight muscle" read as a reason, Leo Dec 22 2026)
    if (!spotG.has(g)) why.push(gap == null || addDays(date, gap) > weekEnd ? "Not trained again this week" : `${gap} days rest after`);
    cands.push({ slot, index, prio: pr === "priority" ? 2 : pr === "normal" ? 1 : 0, below: below ? 1 : 0, why });
  });
  cands.sort((a, b) => b.prio - a.prio || b.below - a.below || b.index - a.index);
  const note = budget.why.length ? [`Max ${budget.sets} today (${budget.why.join(", ")})`] : [];
  const auto = cands.slice(0, left - tests.length).map((x) => ({ slotId: x.slot.id, why: [...x.why, ...note] }));
  // Back in workout order
  const order = new Map(day.slots.map((s, i) => [s.id, i]));
  return [...manual, ...tests, ...auto].sort((a, b) => order.get(a.slotId)! - order.get(b.slotId)!);
}

/** Planned date of a routine day in the current training week. */
export function dateInWeek(day: RoutineDay, today: string, weekStartDay: number): string | null {
  if (day.weekday == null) return null;
  const ws = weekStart(today, weekStartDay);
  return addDays(ws, (day.weekday - weekStartDay + 7) % 7);
}

/** Flames for every day of the routine this week: dayId → slotId → reasons. Days already finished show what was stored. */
export function weekFailure(c0: FailureContext): Map<string, Map<string, string[]>> {
  const c = spotlightContext(c0);
  const out = new Map<string, Map<string, string[]>>();
  const ws = weekStart(c.today, c.settings.weekStartDay), we = addDays(ws, 6);
  for (const day of c.routine.days) {
    const date = dateInWeek(day, c.today, c.settings.weekStartDay);
    if (!date) continue;
    const done = c.finished.find((s) => s.status === "finished" && s.dayId === day.id && s.date >= ws && s.date <= we);
    const m = new Map<string, string[]>();
    if (done) { for (const e of done.entries) if (e.toFailure && e.slotId) m.set(e.slotId, e.failWhy ?? []); }
    else for (const x of planFailure(day, date, c)) m.set(x.slotId, x.why);
    out.set(day.id, m);
  }
  return out;
}

// ── Extra set: make up work skipped earlier this week ────────────────────────────────────────────────────────────
// When a muscle is behind this week because sets or a whole day were skipped, the next workout that trains it adds
// one set to its last exercise for that muscle. More weekly sets grow muscle fairly reliably (Pelland 2024), so this
// comes before failure. Limits: at most EXTRA_SET_MAX sets on the exercise, +1 only; the muscle stays at
// MAX_SESSION_SETS or fewer that workout; not if it's trained hard (HARD_SETS+) again within its rest days; never above the weekly
// target's max; focus muscles only; never on a deload. Picking the last exercise for the muscle is *judgment*.

/** Most sets an exercise can have after the extra set (Leo, Nov 18 2026). */
export const EXTRA_SET_MAX = 4;
export interface ExtraPick { slotId: string; why: string[] }

const directIn = (day: RoutineDay | undefined, g: MuscleGroup, exMap: Map<string, Exercise>) =>
  (day?.slots ?? []).filter((s) => exMap.get(s.exerciseId)?.volume.some((v) => v.group === g && v.weight === 1));

/** Slots of `day` (on `date`) that get one extra set, with the reasons. */
export function planExtraSets(day: RoutineDay, date: string, c0: FailureContext): ExtraPick[] {
  const c = spotlightContext(c0);
  // A Spotlight plan: the day at this week's sets (as its routine was adjusted); other plans as passed
  if (c.spot && c !== c0) { const w = c.spot.week; day = { ...day, slots: day.slots.map((x) => ({ ...x, sets: slotSetsOn(x, w) })) }; }
  if (c.settings.autoAdjust === false || deloadActive(c.settings, date) || date < c.today) return [];
  const ws = weekStart(c.today, c.settings.weekStartDay), we = addDays(ws, 6);
  if (date > we) return [];
  const doneThisWeek = (dayId: string) => c.finished.some((s) => s.status === "finished" && s.date >= ws && s.date <= we && s.dayId === dayId);
  if (doneThisWeek(day.id)) return [];
  const full = new Map(planVolume(c.routine, c.exMap).map((r) => [r.group, r.sets]));
  const week = projectedWeek(c);
  const tmap = new Map(c.targets.map((t) => [t.group, t]));
  const picks = new Map<string, string[]>();
  for (const [g, planned] of full) {
    const t = tmap.get(g);
    if (!isFocus(t)) continue;
    const now = week.get(g) ?? 0;
    if (planned - now < 1) continue; // nothing skipped
    if (t.max != null && now + 1 > t.max) continue;
    const mine = directIn(day, g, c.exMap);
    if (!mine.length) continue;
    // Only the first workout still ahead this week that trains it (later ones see the result)
    let first: string | null = null;
    for (let d = c.today; d <= we; d = addDays(d, 1)) {
      const dd = dayOn(c.routine, d);
      if (dd && !doneThisWeek(dd.id) && directIn(dd, g, c.exMap).length) { first = d; break; }
    }
    if (first !== date) continue;
    // The workout's dose for the muscle counts indirect sets as half, like the No overtraining check
    const dose = day.slots.reduce((a, s) => a + slotVolumeSets(s) * (c.exMap.get(s.exerciseId)?.volume.find((v) => v.group === g)?.weight ?? 0), 0);
    if (dose + 1 > MAX_SESSION_SETS) continue;
    // Not if the muscle is hard again within its rest days after this workout (database: 2 big muscles, 1 the rest)
    const rest = restDaysOf(g);
    let tooSoon = false;
    // (a Spotlight muscle trains almost daily by design: no rest-day rule for it)
    for (let k = 1; k <= rest && !c.spot?.groups.includes(g); k++) if (directIn(dayOn(c.routine, addDays(date, k)), g, c.exMap).reduce((a, s) => a + s.sets, 0) >= HARD_SETS) tooSoon = true;
    if (tooSoon) continue;
    const slot = [...mine].reverse().find((s) => s.sets < EXTRA_SET_MAX);
    if (!slot) continue;
    const why = `${muscleLabel(g)} behind this week`;
    picks.set(slot.id, [...(picks.get(slot.id) ?? []), why]);
  }
  return day.slots.filter((s) => picks.has(s.id)).map((s) => ({ slotId: s.id, why: picks.get(s.id)! }));
}

/** Extra sets for every day of the routine this week: dayId → slotId → reasons. Finished days show what was stored. */
export function weekExtraSets(c0: FailureContext): Map<string, Map<string, string[]>> {
  const c = spotlightContext(c0);
  const out = new Map<string, Map<string, string[]>>();
  const ws = weekStart(c.today, c.settings.weekStartDay), we = addDays(ws, 6);
  for (const day of c.routine.days) {
    const date = dateInWeek(day, c.today, c.settings.weekStartDay);
    if (!date) continue;
    const done = c.finished.find((s) => s.status === "finished" && s.dayId === day.id && s.date >= ws && s.date <= we);
    const m = new Map<string, string[]>();
    if (done) { for (const e of done.entries) if (e.extraSet && e.slotId) m.set(e.slotId, e.extraSet); }
    else for (const x of planExtraSets(day, date, c)) m.set(x.slotId, x.why);
    out.set(day.id, m);
  }
  return out;
}
