import { slotSetsOn, spotlightWeek } from "./spotlight";
// Session (logged workout) logic. Pure functions: every operation returns a new Session.
import { progressionHint } from "./progression";
import { prsForEntry, type PrKind } from "./records";
import { muscleLabel, type Exercise, type LoggedSet, type MuscleGroup, type Routine, type RoutineDay, type Session, type SessionEntry, type Slot } from "./types";
import { localDate, uid } from "./util";
import { deloadAssist, deloadSets, deloadWeight } from "./deload";
import { failureEligible, mainMuscle, MANUAL_WHY, TEST_WHY } from "./failure";
import { dropWeight, hasDrop } from "./dropSet";
import { freeGroup, HOLD_SLOT, NEW_SLOT } from "./routineEdit";
import { countsForLoad, countsForVolume, sessionsVolume, tonnage, type GroupTotals } from "./volume";

const byNewest = (a: Session, b: Session) => (b.startedAt > a.startedAt ? 1 : b.startedAt < a.startedAt ? -1 : 0);

/** Most recent finished, non-deload session that has done sets of this exercise (deload weeks are lighter on purpose). */
/** The workout before the last one for this exercise (same rules as lastEntryFor), for "two in a row" checks. */
export function prevEntryFor(history: Session[], exerciseId: string, excludeSessionId?: string): { session: Session; entry: SessionEntry } | null {
  const last = lastEntryFor(history, exerciseId, excludeSessionId);
  return last ? lastEntryFor(history.filter((s) => s.id !== last.session.id), exerciseId, excludeSessionId) : null;
}

export function lastEntryFor(history: Session[], exerciseId: string, excludeSessionId?: string): { session: Session; entry: SessionEntry } | null {
  for (const s of [...history].sort(byNewest)) {
    if (s.id === excludeSessionId || s.status !== "finished" || s.deload) continue;
    const entry = s.entries.find((e) => e.exerciseId === exerciseId && e.sets.some((x) => x.done));
    if (entry) return { session: s, entry };
  }
  return null;
}

/** An exercise's note stays until it's removed (Leo, Dec 14 2026): the note on the last workout that has the exercise
 *  (deload weeks count too; no note there = removed). */
export const stickyNote = (history: Session[], exerciseId: string): string | undefined =>
  history.filter((s) => s.status === "finished").sort(byNewest).flatMap((s) => s.entries).find((e) => e.exerciseId === exerciseId)?.notes || undefined;

const newSet = (weight: number | null, reps: number | null, type: LoggedSet["type"] = "working"): LoggedSet => ({ id: uid(), type, weight, reps, done: false, completedAt: null });

/**
 * Build an entry, pre-filled with last session's weights and reps (working sets, by position).
 * Deload: half the slot's sets (rounded up) and weights 10% lighter.
 */
export function buildEntry(ex: Exercise, history: Session[], opts: { sets?: number; repMin?: number; repMax?: number; restSec?: number; slot?: Slot; deload?: boolean; failure?: boolean } = {}): SessionEntry {
  const last = lastEntryFor(history, ex.id);
  const lastWork0 = last?.entry.sets.filter((x) => x.done && x.type !== "warmup" && x.type !== "drop") ?? [];
  // Last time's last set went to failure and this time it doesn't (Leo, Dec 8 2026): its reps were failure reps, so
  // that set starts at the reps of the set before it (or the top of the range), not the failure count.
  const lastFail = !!lastWork0.length && (last!.entry.toFailure || lastWork0.at(-1)!.type === "failure");
  const capReps = lastWork0.at(-2)?.reps ?? opts.slot?.repMax ?? opts.repMax ?? lastWork0.at(-1)?.reps ?? null;
  const lastWork = lastFail && !opts.failure ? lastWork0.map((x, k) => (k === lastWork0.length - 1 && x.reps != null && capReps != null ? { ...x, reps: Math.min(x.reps, capReps) } : x)) : lastWork0;
  const planned = opts.slot?.sets ?? opts.sets ?? (lastWork.length || 3);
  const n = opts.deload ? deloadSets(planned) : planned;
  const top = lastWork.length ? lastWork[lastWork.length - 1] : undefined;
  const w = (v: number | null | undefined) => (v == null ? null : opts.deload ? (ex.assisted ? deloadAssist(v, ex.incrementLb) : deloadWeight(v, ex.incrementLb)) : v);
  const sets = Array.from({ length: n }, (_, i) => newSet(w(lastWork[i]?.weight ?? top?.weight), lastWork[i]?.reps ?? top?.reps ?? opts.slot?.repMin ?? opts.repMin ?? null)); // no history: reps start at the low end of the plan's range
  // A planned drop set (Nov 24 2026) after the last working set: last time's drop, else ~22 % under the last set.
  // Not in deload weeks or supersets.
  if (hasDrop(opts.slot) && !opts.deload && !ex.assisted && ex.measure !== "time" && n > 0) {
    const lastDrop = last?.entry.sets.filter((x) => x.done && x.type === "drop").at(-1);
    const base = sets[n - 1].weight;
    const dw = lastDrop?.weight != null && base != null && lastDrop.weight < base ? lastDrop.weight : dropWeight(base, ex.incrementLb);
    sets.push(newSet(dw, lastDrop?.reps ?? null, "drop"));
  }
  const notes = stickyNote(history, ex.id);
  return {
    id: uid(),
    exerciseId: ex.id,
    ...(notes ? { notes } : {}),
    slotId: opts.slot?.id,
    supersetGroup: opts.slot?.supersetGroup,
    restSec: opts.slot?.restSec ?? opts.restSec ?? ex.defaultRestSec,
    repMin: opts.slot?.repMin ?? opts.repMin,
    repMax: opts.slot?.repMax ?? opts.repMax,
    sets,
  };
}

/** `failure`: the day's "last set to failure" picks (core/failure.ts planFailure); `extra`: slots that get one more set
 *  (planExtraSets). Both are stored on the entries so they stay fixed. */
export function createSessionFromDay(routine: Routine, day: RoutineDay, exercises: Map<string, Exercise>, history: Session[], now: Date, opts: { deload?: boolean; failure?: { slotId: string; why: string[] }[]; extra?: { slotId: string; why: string[] }[];
  /** Auto-adjust off: the picks the app would have made, stored as suggestions (not applied) */
  suggest?: { failure?: { slotId: string; why: string[] }[]; extra?: { slotId: string; why: string[] }[] } } = {}): Session {
  const fail = new Map((opts.failure ?? []).map((x) => [x.slotId, x.why]));
  const extra = new Map((opts.deload ? [] : opts.extra ?? []).map((x) => [x.slotId, x.why]));
  const sFail = new Map((opts.deload ? [] : opts.suggest?.failure ?? []).map((x) => [x.slotId, x.why]));
  const sExtra = new Map((opts.deload ? [] : opts.suggest?.extra ?? []).map((x) => [x.slotId, x.why]));
  const entries = day.slots.flatMap((slot) => {
    const ex = exercises.get(slot.exerciseId);
    if (!ex) return [];
    const more = extra.get(slot.id);
    const why = fail.get(slot.id);
    const e0 = buildEntry(ex, history, { slot: more ? { ...slot, sets: slot.sets + 1 } : slot, deload: opts.deload, failure: !!why });
    const e = more ? { ...e0, extraSet: more } : e0;
    const e2 = why ? { ...e, toFailure: true, failWhy: why } : e;
    const se = sExtra.get(slot.id), sf = why ? undefined : sFail.get(slot.id);
    // plannedSets: working sets at the start, so the summary can tell if a set was added by hand
    return [{ ...e2, ...(se ? { suggestExtra: se, plannedSets: e2.sets.filter((x) => x.type === "working").length } : {}), ...(sf ? { suggestFailure: sf } : {}) }];
  });
  return { id: uid(), date: localDate(now), title: day.title, routineId: routine.id, dayId: day.id, startedAt: now.toISOString(), finishedAt: null, status: "active", source: "app", entries, ...(opts.deload ? { deload: true } : {}) };
}

const mapEntry = (s: Session, entryId: string, f: (e: SessionEntry) => SessionEntry): Session => ({ ...s, entries: s.entries.map((e) => (e.id === entryId ? f(e) : e)) });

export const updateSet = (s: Session, entryId: string, setId: string, patch: Partial<LoggedSet>): Session =>
  mapEntry(s, entryId, (e) => ({ ...e, sets: e.sets.map((x) => (x.id === setId ? { ...x, ...patch } : x)) }));

/** Change a set's weight or reps. On a set not done yet, the later sets of the same type that aren't done take the same
 *  value too (Leo, Nov 23 2026: set 3 at 10 reps makes set 4 10 as well); a done set changes alone. */
export function editSet(s: Session, entryId: string, setId: string, patch: Pick<Partial<LoggedSet>, "weight" | "reps">): Session {
  return mapEntry(s, entryId, (e) => {
    const i = e.sets.findIndex((y) => y.id === setId), x = e.sets[i];
    if (!x) return e;
    return { ...e, sets: e.sets.map((y, k) => (k === i || (!x.done && k > i && !y.done && y.type === x.type) ? { ...y, ...patch } : y)) };
  });
}

/** Mark a set done (or undo). When marking done, later empty sets of the same type copy its weight and reps. */
export function toggleDone(s: Session, entryId: string, setId: string, now: Date, incrementLb?: number): Session {
  const x = s.entries.find((e) => e.id === entryId)?.sets.find((y) => y.id === setId);
  if (!x) return s;
  if (x.done) return updateSet(s, entryId, setId, { done: false, completedAt: null });
  return mapEntry(s, entryId, (e) => {
    const i = e.sets.findIndex((y) => y.id === setId);
    return {
      ...e,
      sets: e.sets.map((y, k) => {
        if (k === i) return { ...y, done: true, completedAt: now.toISOString() };
        if (k > i && !y.done && y.type === x.type) return { ...y, weight: y.weight ?? x.weight, reps: y.reps ?? x.reps };
        // The drop set right after a working or failure set starts ~22 % under what was really lifted
        if (k === i + 1 && !y.done && y.type === "drop" && x.type !== "drop" && x.type !== "warmup" && incrementLb != null
          && (y.weight == null || x.weight == null || y.weight >= x.weight)) return { ...y, weight: dropWeight(x.weight, incrementLb) ?? y.weight };
        return y;
      }),
    };
  });
}

/** Add a set. A warm-up goes at the top, after any warm-ups already there, and starts empty (it's lighter than the
 *  working weight); other sets go at the end, copying the last one. */
export const addSet = (s: Session, entryId: string, type: LoggedSet["type"] = "working"): Session =>
  mapEntry(s, entryId, (e) => {
    if (type === "warmup") {
      const at = e.sets.findIndex((x) => x.type !== "warmup");
      const i = at < 0 ? e.sets.length : at;
      return { ...e, sets: [...e.sets.slice(0, i), newSet(null, null, "warmup"), ...e.sets.slice(i)] };
    }
    // A working (or failure) set goes before any drop sets at the end and copies the last of its kind (Nov 24 2026)
    let i = e.sets.length;
    if (type !== "drop") while (i > 0 && e.sets[i - 1].type === "drop") i--;
    const prev = (type !== "drop" ? e.sets.slice(0, i).filter((x) => x.type !== "warmup").at(-1) : undefined) ?? e.sets[e.sets.length - 1];
    return { ...e, sets: [...e.sets.slice(0, i), newSet(prev?.weight ?? null, prev?.reps ?? null, type), ...e.sets.slice(i)] };
  });

export const removeSet = (s: Session, entryId: string, setId: string): Session => mapEntry(s, entryId, (e) => ({ ...e, sets: e.sets.filter((x) => x.id !== setId) }));
/** Take the suggested extra set: one more working set, now an applied extra set. */
export const takeExtra = (s: Session, entryId: string): Session =>
  mapEntry(s, entryId, ({ suggestExtra, ...e }) => {
    // One more working set, copied from the last working set and placed after it (before any drop sets)
    const i = e.sets.map((x) => x.type).lastIndexOf("working");
    const src = e.sets[i];
    const at = i < 0 ? e.sets.length : i + 1;
    return { ...e, extraSet: suggestExtra, sets: [...e.sets.slice(0, at), newSet(src?.weight ?? null, src?.reps ?? null, "working"), ...e.sets.slice(at)] };
  });
/** Take the suggested failure set: the last set goes to failure. */
export const takeFailure = (s: Session, entryId: string): Session =>
  mapEntry(s, entryId, ({ suggestFailure, ...e }) => ({ ...e, toFailure: true, failWhy: suggestFailure }));

export const setEntry = (s: Session, entryId: string, patch: Partial<SessionEntry>): Session => mapEntry(s, entryId, (e) => ({ ...e, ...patch }));
export const addEntry = (s: Session, entry: SessionEntry): Session => ({ ...s, entries: [...s.entries, entry] });
export const removeEntry = (s: Session, entryId: string): Session => ({ ...s, entries: s.entries.filter((e) => e.id !== entryId) });

export function moveEntry(s: Session, entryId: string, dir: -1 | 1): Session {
  const i = s.entries.findIndex((e) => e.id === entryId), j = i + dir;
  if (i < 0 || j < 0 || j >= s.entries.length) return s;
  const entries = [...s.entries];
  [entries[i], entries[j]] = [entries[j], entries[i]];
  return { ...s, entries };
}

/** Move an exercise from one position to another (drag and drop). */
export function moveEntryTo(s: Session, from: number, to: number): Session {
  if (from === to || from < 0 || to < 0 || from >= s.entries.length || to >= s.entries.length) return s;
  const entries = [...s.entries];
  const [e] = entries.splice(from, 1);
  entries.splice(to, 0, e);
  return { ...s, entries };
}

/**
 * After a reorder or a done set: an app-picked failure set stays on its exercise whatever order the gym allows (Leo,
 * Nov 21 2026); only its reasons adapt. "Last <muscle> exercise" shows only while no other exercise for that muscle is
 * still to come (exercises already started count as done; not started ones count in list order).
 * Failure the user turned on, a test for more weight, or one already done are left alone.
 */
export function refitFailure(s: Session, exMap: Map<string, Exercise>): Session {
  const started = (x: SessionEntry) => x.sets.some((y) => y.done && (y.type === "working" || y.type === "failure"));
  const entries = s.entries.map((cur, i) => {
    if (!cur.toFailure || !cur.failWhy || cur.failWhy.includes(MANUAL_WHY) || cur.failWhy.includes(TEST_WHY)) return cur;
    const lastWork = [...cur.sets].reverse().find((x) => x.type === "working" || x.type === "failure");
    if (lastWork?.done) return cur;
    const g = mainMuscle(exMap.get(cur.exerciseId));
    if (!g) return cur;
    const same = (x: SessionEntry) => x.id !== cur.id && mainMuscle(exMap.get(x.exerciseId)) === g && !started(x);
    const isLast = started(cur) ? !s.entries.some(same) : !s.entries.slice(i + 1).some(same);
    const tag = `Last ${muscleLabel(g).toLowerCase()} exercise`;
    const rest = cur.failWhy.filter((w) => !/^Last .+ exercise$/.test(w));
    const why = isLast ? [tag, ...rest] : rest;
    return why.length === cur.failWhy.length && why.every((w, k) => w === cur.failWhy![k]) ? cur : { ...cur, failWhy: why };
  });
  return entries.every((e, k) => e === s.entries[k]) ? s : { ...s, entries };
}

/** Swap an exercise for this session only. Keeps set count, rest and rep range; pre-fills from the new exercise's history. */
export function swapEntry(s: Session, entryId: string, ex: Exercise, history: Session[]): Session {
  return mapEntry(s, entryId, (e) => {
    const time = ex.measure === "time"; // a hold gets a seconds range
    // A deload workout pre-fills the new exercise at deload weight too
    // A hold swapped for a rep exercise doesn't keep its seconds as reps (20–60 s → the new-exercise rep range)
    const fromHold = !time && e.repMin === HOLD_SLOT.repMin && e.repMax === HOLD_SLOT.repMax;
    const reps = time ? { repMin: HOLD_SLOT.repMin, repMax: HOLD_SLOT.repMax } : fromHold ? { repMin: NEW_SLOT.repMin, repMax: NEW_SLOT.repMax } : { repMin: e.repMin, repMax: e.repMax };
    const fresh = buildEntry(ex, history, { sets: e.sets.filter((x) => x.type === "working" || x.type === "failure").length || 1, restSec: e.restSec, ...reps, deload: s.deload });
    // A swap to a move that isn't safe to take to failure drops the flame; the weight test belonged to the old
    // exercise (its last workout), so it doesn't carry over
    const why = e.failWhy?.filter((w) => w !== TEST_WHY);
    const keep = e.toFailure && failureEligible(ex) && (!e.failWhy?.length || !!why?.length);
    return { ...e, ...(time || fromHold ? reps : {}), exerciseId: ex.id, swappedFromId: e.swappedFromId ?? e.exerciseId, notes: fresh.notes, sets: fresh.sets, toFailure: keep || undefined, failWhy: keep ? why : undefined };
  });
}

/** Link this entry with the next one in a superset, or unlink if they already share a group. */
export function toggleSupersetWithNext(s: Session, entryId: string): Session {
  const i = s.entries.findIndex((e) => e.id === entryId);
  const a = s.entries[i], b = s.entries[i + 1];
  if (!a || !b) return s;
  if (a.supersetGroup && a.supersetGroup === b.supersetGroup) {
    // split the group after a
    const g = a.supersetGroup;
    const entries = s.entries.map((e, k) => (k > i && e.supersetGroup === g ? { ...e, supersetGroup: undefined } : e));
    return { ...s, entries: cleanupSolo(entries) };
  }
  const used = new Set(s.entries.map((e) => e.supersetGroup).filter(Boolean));
  const g = a.supersetGroup ?? b.supersetGroup ?? freeGroup(used);
  const entries = s.entries.map((e, k) => (k === i || k === i + 1 || (b.supersetGroup && e.supersetGroup === b.supersetGroup) ? { ...e, supersetGroup: g } : e));
  return { ...s, entries };
}
function cleanupSolo(entries: SessionEntry[]): SessionEntry[] {
  const count = new Map<string, number>();
  entries.forEach((e) => e.supersetGroup && count.set(e.supersetGroup, (count.get(e.supersetGroup) ?? 0) + 1));
  return entries.map((e) => (e.supersetGroup && count.get(e.supersetGroup) === 1 ? { ...e, supersetGroup: undefined } : e));
}

/**
 * After a set is marked done: should the rest timer start, and which exercise is next?
 * Supersets alternate through the group and rest only after the last exercise of the group.
 */
export function afterSetDone(s: Session, entryId: string): { rest: boolean; nextEntryId: string | null } {
  const i = s.entries.findIndex((e) => e.id === entryId);
  const e = s.entries[i];
  if (!e) return { rest: false, nextEntryId: null };
  // The workout's last set: nothing left to rest for
  if (s.entries.every((x) => x.sets.every((y) => y.done))) return { rest: false, nextEntryId: e.id };
  // A drop set comes next: straight into it, no rest (Nov 24 2026)
  const k = e.sets.findIndex((x) => !x.done);
  if (k > 0 && e.sets[k].type === "drop" && e.sets[k - 1].done && e.sets[k - 1].type !== "drop") return { rest: false, nextEntryId: e.id };
  if (!e.supersetGroup) return { rest: true, nextEntryId: e.sets.some((x) => !x.done) ? e.id : s.entries[i + 1]?.id ?? null };
  const group = s.entries.filter((x) => x.supersetGroup === e.supersetGroup);
  const gi = group.findIndex((x) => x.id === e.id);
  const pending = (x: SessionEntry) => x.sets.some((y) => !y.done);
  for (let k = 1; k < group.length; k++) {
    const cand = group[(gi + k) % group.length];
    if (pending(cand)) {
      const wrapped = gi + k >= group.length;
      return { rest: wrapped, nextEntryId: cand.id };
    }
  }
  const lastIdx = s.entries.findIndex((x) => x.id === group[group.length - 1].id);
  return { rest: true, nextEntryId: pending(e) ? e.id : s.entries[lastIdx + 1]?.id ?? null };
}

/** Finish: drop sets that weren't done and exercises with no done sets. Undone sets that would have counted
 * toward weekly volume are remembered per exercise (`skipped`) for the finish screen. */
export function finishSession(s: Session, now: Date): Session {
  const skipped = s.entries
    .map((e) => ({ exerciseId: e.exerciseId, sets: e.sets.filter((x) => !x.done && countsForVolume(x.type)).length }))
    .filter((x) => x.sets > 0);
  const entries = s.entries.map((e) => ({ ...e, sets: e.sets.filter((x) => x.done) })).filter((e) => e.sets.length > 0);
  return { ...s, entries, status: "finished", finishedAt: now.toISOString(), ...(skipped.length ? { skipped } : {}) };
}

/** A recorded set counts once it has reps (an empty set added in Edit workout doesn't). */
export const isRecorded = (x: LoggedSet) => x.done && (x.reps ?? 0) > 0;

/** Editing a finished workout keeps `skipped` in line with what's recorded. For each exercise that was planned
 * (`planned`: working sets per exercise from the plan day; otherwise done + skipped before the edit is used as the
 * plan), skipped = planned − recorded, never below 0. Exercises outside the plan never get skipped sets. */
export function reconcileSkipped(before: Session, after: Session, planned?: Record<string, number>): Session {
  // A swapped-in exercise's sets count for the planned one it replaced (Change exercise keeps the sets)
  const done = (x: Session, id: string) => x.entries.filter((e) => e.exerciseId === id || e.swappedFromId === id).reduce((a, e) => a + e.sets.filter((y) => isRecorded(y) && countsForVolume(y.type)).length, 0);
  const skipBefore = (id: string) => before.skipped?.find((k) => k.exerciseId === id)?.sets ?? 0;
  const ids = new Set([...(before.skipped ?? []).map((k) => k.exerciseId), ...Object.keys(planned ?? {}), ...before.entries.filter((e) => e.slotId).map((e) => e.exerciseId)]);
  const skipped = [...ids]
    // With the plan day given, an exercise outside it (changed or added) gets no skipped sets
    .map((id) => ({ exerciseId: id, sets: Math.max(0, (planned ? planned[id] ?? 0 : done(before, id) + skipBefore(id)) - done(after, id)) }))
    .filter((k) => k.sets > 0);
  const { skipped: _drop, ...rest } = after;
  return skipped.length ? { ...after, skipped } : rest;
}

/** For workouts finished before `skipped` was saved: planned working sets of the day (from the plan) minus the
 * ones done, per slot. Approximate if the plan changed since. Empty when the workout has no plan day. */
export function deriveSkipped(s: Session, routine: Routine | undefined): { exerciseId: string; sets: number }[] {
  const day = routine && s.routineId === routine.id ? routine.days.find((d) => d.id === s.dayId) : undefined;
  if (!day) return [];
  return day.slots.map((slot) => {
    const e = s.entries.find((x) => x.slotId === slot.id);
    // A Spotlight exercise had 3 sets in weeks 1–3 (stored 4)
    const sets = slotSetsOn(slot, spotlightWeek(routine, s.date));
    const planned = s.deload ? deloadSets(sets) : sets;
    const done = e ? e.sets.filter((x) => x.done && countsForVolume(x.type)).length : 0;
    return { exerciseId: e?.exerciseId ?? slot.exerciseId, sets: Math.max(0, planned - done) };
  }).filter((x) => x.sets > 0);
}

/** Sets per muscle that were skipped (same weights as weekly volume: direct 1, indirect ½). */
export function skippedVolume(s: Session, exercises: Map<string, Exercise>): Partial<Record<MuscleGroup, number>> {
  const t: Partial<Record<MuscleGroup, number>> = {};
  for (const k of s.skipped ?? []) for (const v of exercises.get(k.exerciseId)?.volume ?? []) t[v.group] = (t[v.group] ?? 0) + k.sets * v.weight;
  return t;
}

export const durationMin = (s: Session, now: Date = new Date()): number =>
  Math.max(0, Math.round(((s.finishedAt ? Date.parse(s.finishedAt) : now.getTime()) - Date.parse(s.startedAt)) / 60000));

export interface SessionSummary {
  durationMin: number;
  setsDone: number;
  tonnage: number;
  perGroup: GroupTotals;
  prs: { exerciseId: string; kinds: PrKind[] }[];
}

export function summarize(s: Session, exercises: Map<string, Exercise>, history: Session[]): SessionSummary {
  // One result per exercise, all its entries' sets in order: an exercise done twice in a workout is judged on both,
  // so the second time is measured against the first too
  const ids = [...new Set(s.entries.map((e) => e.exerciseId))];
  const prs = ids
    // Assisted machines: more weight = more help, so no PRs (spec §5.4)
    .filter((id) => !exercises.get(id)?.assisted)
    .map((id) => ({ exerciseId: id, kinds: prsForEntry(history, s.id, id, s.entries.filter((e) => e.exerciseId === id).flatMap((e) => e.sets), s.date, exercises.get(id)?.measure === "time") }))
    .filter((p) => p.kinds.length);
  return {
    durationMin: durationMin(s),
    setsDone: s.entries.reduce((a, e) => a + e.sets.filter((x) => x.done && countsForLoad(x.type)).length, 0),
    tonnage: tonnage([s], exercises),
    perGroup: sessionsVolume([s], exercises),
    prs,
  };
}

/** Apply a progression hint to the sets not done yet. */
export function applyHint(s: Session, entryId: string, weight: number, reps: number[] | number): Session {
  return mapEntry(s, entryId, (e) => {
    let w = 0;
    return {
      ...e,
      sets: e.sets.map((x) => {
        if (x.done || x.type !== "working") return x;
        const r = Array.isArray(reps) ? reps[w] ?? reps[reps.length - 1] : reps;
        w++;
        return { ...x, weight, reps: r };
      }),
    };
  });
}

export { progressionHint };

/**
 * A failure set that only tests "ready for more weight?" is moot once you've already gone heavier than last time's
 * top working weight in this workout (typed, or Use on the hint).
 */
export function testMoot(e: SessionEntry, lastSets: LoggedSet[] | undefined): boolean {
  if (!e.toFailure || e.failWhy?.length !== 1 || e.failWhy[0] !== TEST_WHY) return false;
  const work = (lastSets ?? []).filter((x) => x.done && (x.type === "working" || x.type === "failure") && x.weight != null);
  if (!work.length) return false;
  const top = Math.max(...work.map((x) => x.weight!));
  return e.sets.some((x) => (x.type === "working" || x.type === "failure") && x.weight != null && x.weight > top);
}

/** Drops a moot test (see testMoot) from the stored entry. */
export function dropTestIfRaised(s: Session, entryId: string, lastSets: LoggedSet[] | undefined): Session {
  return mapEntry(s, entryId, (e) => (testMoot(e, lastSets) ? { ...e, toFailure: undefined, failWhy: undefined } : e));
}
