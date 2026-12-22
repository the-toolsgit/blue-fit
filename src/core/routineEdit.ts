import { isSpotlightSlot, supersetOk } from "./spotlight";
// Plan (routine) editing. Pure functions: every operation returns a new Routine.
import type { Exercise, Routine, RoutineDay, Session, Slot, VolumeTarget } from "./types";
import { uid, WEEKDAY_LONG, clone } from "./util";
import { dropEligible } from "./dropSet";
import { failureEligible } from "./failure";

export const NEW_SLOT = { sets: 3, repMin: 10, repMax: 12 };
/** Holds (sets in seconds): 20–60 s (*judgment*, coaching) */
export const HOLD_SLOT = { sets: 3, repMin: 20, repMax: 60 };
const WD = WEEKDAY_LONG;
/** A superset group id not used yet: A–Z, then A2, B2… (never runs out, so linking always works) */
export function freeGroup(used: Set<string | undefined>): string {
  for (let n = 1; ; n++) for (const c of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") { const g = n === 1 ? c : c + n; if (!used.has(g)) return g; }
}

const mapDay = (r: Routine, dayId: string, f: (d: RoutineDay) => RoutineDay): Routine => ({ ...r, days: r.days.map((d) => (d.id === dayId ? f(d) : d)) });
const move = <T>(a: T[], from: number, to: number): T[] => {
  if (from < 0 || from >= a.length || to < 0 || to >= a.length || from === to) return a;
  const b = [...a];
  const [x] = b.splice(from, 1);
  b.splice(to, 0, x);
  return b;
};

/** Weekdays already used by another day of the routine. */
export const takenWeekdays = (r: Routine, exceptDayId?: string) => new Set(r.days.filter((d) => d.id !== exceptDayId && d.weekday != null).map((d) => d.weekday!));

/** Add a day on the given weekday (or the first free one, or none). */
export function addDay(r: Routine, weekday?: number | null): { routine: Routine; dayId: string } {
  const taken = takenWeekdays(r);
  const wd = weekday !== undefined ? weekday : [1, 2, 3, 4, 5, 6, 0].find((d) => !taken.has(d)) ?? null;
  const id = "day-" + uid().slice(0, 8);
  const day: RoutineDay = { id, weekday: wd != null && !taken.has(wd) ? wd : null, title: "New day", slots: [] };
  return { routine: { ...r, days: [...r.days, day] }, dayId: id };
}
export const removeDay = (r: Routine, dayId: string): Routine => ({ ...r, days: r.days.filter((d) => d.id !== dayId) });
/** Remove every exercise from a day; the day stays (as a rest day) with its weekday and name. */
export const clearDay = (r: Routine, dayId: string): Routine => ({ ...r, days: r.days.map((d) => (d.id === dayId ? { ...d, slots: [] } : d)) });
export const renameDay = (r: Routine, dayId: string, title: string): Routine => mapDay(r, dayId, (d) => ({ ...d, title }));

/** Set a day's weekday. If another day has it, the two days swap weekdays. */
export function setDayWeekday(r: Routine, dayId: string, weekday: number | null): Routine {
  const me = r.days.find((d) => d.id === dayId);
  if (!me) return r;
  const other = weekday == null ? undefined : r.days.find((d) => d.id !== dayId && d.weekday === weekday);
  return { ...r, days: r.days.map((d) => (d.id === dayId ? { ...d, weekday } : other && d.id === other.id ? { ...d, weekday: me.weekday } : d)) };
}

export function addSlot(r: Routine, dayId: string, ex: Exercise, restSec: number): { routine: Routine; slotId: string } {
  const id = "slot-" + uid().slice(0, 8);
  // Rest is the user's pick (Nov 21 2026, Leo): the default rest passed in; the exercise's own rest only without one
  const slot: Slot = { id, exerciseId: ex.id, ...(ex.measure === "time" ? HOLD_SLOT : NEW_SLOT), restSec: restSec > 0 ? restSec : ex.defaultRestSec || 120 };
  return { routine: mapDay(r, dayId, (d) => ({ ...d, slots: [...d.slots, slot] })), slotId: id };
}
export const removeSlot = (r: Routine, dayId: string, slotId: string): Routine =>
  mapDay(r, dayId, (d) => ({ ...d, slots: cleanupSolo(d.slots.filter((s) => s.id !== slotId)) }));
/** Undo of a remove: put the slot back at its old place (later edits stay; a day that's gone gets nothing). */
export const insertSlot = (r: Routine, dayId: string, slot: Slot, index: number): Routine =>
  mapDay(r, dayId, (d) => (d.slots.some((s) => s.id === slot.id) ? d : { ...d, slots: cleanupSolo([...d.slots.slice(0, index), slot, ...d.slots.slice(index)]) }));
export const updateSlot = (r: Routine, dayId: string, slotId: string, patch: Partial<Slot>): Routine =>
  mapDay(r, dayId, (d) => ({ ...d, slots: d.slots.map((s) => (s.id === slotId ? { ...s, ...patch } : s)) }));
export const moveSlot = (r: Routine, dayId: string, from: number, to: number): Routine =>
  mapDay(r, dayId, (d) => ({ ...d, slots: regroup(move(d.slots, from, to)) }));
/** Put the day's slots in the order of `slotIds` (a reordered workout); slots not listed keep their places. */
export function orderSlotsLike(r: Routine, dayId: string, slotIds: string[]): Routine {
  const day = r.days.find((d) => d.id === dayId);
  if (!day) return r;
  const listed = slotIds.filter((id) => day.slots.some((s) => s.id === id));
  let k = 0;
  const slots = day.slots.map((s) => { if (!listed.includes(s.id)) return s; const id = listed[k++]; return day.slots.find((x) => x.id === id)!; });
  if (slots.every((s, i) => s === day.slots[i])) return r;
  return mapDay(r, dayId, (d) => ({ ...d, slots: regroup(slots) }));
}
/** Swap the exercise in a slot. Day-specific text overrides are dropped (they described the old exercise), and so is
 *  the drop set when the new exercise can't take one (barbell, plate-loaded, assisted…), and a manual "last set to
 *  failure" On when the new exercise isn't safe to fail. A hold's 20–60 s becomes the usual rep range for a rep exercise. */
export const swapSlotExercise = (r: Routine, dayId: string, slotId: string, ex: Exercise, exMap?: Map<string, Exercise>): Routine =>
  mapDay(r, dayId, (d) => {
    const fromHold = (s: Slot) => ex.measure !== "time" && s.repMin === HOLD_SLOT.repMin && s.repMax === HOLD_SLOT.repMax;
    let slots = d.slots.map((s) => (s.id === slotId ? { ...s, exerciseId: ex.id, whyOverride: undefined, tipsOverride: undefined, ...(ex.measure === "time" ? { repMin: HOLD_SLOT.repMin, repMax: HOLD_SLOT.repMax } : fromHold(s) ? { repMin: NEW_SLOT.repMin, repMax: NEW_SLOT.repMax } : {}), ...(s.dropSet && !dropEligible(ex) ? { dropSet: undefined } : {}), ...(s.toFailure === true && !failureEligible(ex) ? { toFailure: undefined } : {}) } : s));
    // A Spotlight plan's supersets share one gym spot (Leo, Dec 7 2026): one that no longer does comes apart
    const me = slots.find((s) => s.id === slotId);
    const mate = me?.supersetGroup ? slots.find((s) => s !== me && s.supersetGroup === me.supersetGroup) : undefined;
    const other = mate && exMap?.get(mate.exerciseId);
    if (r.spotlight && me && mate && other && !supersetOk(ex, other)) slots = slots.map((s) => (s.supersetGroup === me.supersetGroup ? { ...s, supersetGroup: undefined } : s));
    return { ...d, slots };
  });

/** Link a slot with the next one in a superset, or unlink if they already share a group. */
export function toggleSlotSuperset(r: Routine, dayId: string, slotId: string): Routine {
  return mapDay(r, dayId, (d) => {
    const i = d.slots.findIndex((s) => s.id === slotId);
    const a = d.slots[i], b = d.slots[i + 1];
    if (!a || !b) return d;
    if (a.supersetGroup && a.supersetGroup === b.supersetGroup) {
      const g = a.supersetGroup;
      return { ...d, slots: cleanupSolo(d.slots.map((s, k) => (k > i && s.supersetGroup === g ? { ...s, supersetGroup: undefined } : s))) };
    }
    const used = new Set(d.slots.map((s) => s.supersetGroup).filter(Boolean));
    const g = a.supersetGroup ?? b.supersetGroup ?? freeGroup(used);
    return { ...d, slots: d.slots.map((s, k) => (k === i || k === i + 1 || (b.supersetGroup && s.supersetGroup === b.supersetGroup) ? { ...s, supersetGroup: g } : s)) };
  });
}
/** A group needs at least two slots; a slot that moved away from its group leaves it. */
function regroup(slots: Slot[]): Slot[] {
  const out = slots.map((s, i) => {
    if (!s.supersetGroup) return s;
    const touches = slots[i - 1]?.supersetGroup === s.supersetGroup || slots[i + 1]?.supersetGroup === s.supersetGroup;
    return touches ? s : { ...s, supersetGroup: undefined };
  });
  return cleanupSolo(out);
}
function cleanupSolo(slots: Slot[]): Slot[] {
  const n = new Map<string, number>();
  slots.forEach((s) => s.supersetGroup && n.set(s.supersetGroup, (n.get(s.supersetGroup) ?? 0) + 1));
  return slots.map((s) => (s.supersetGroup && n.get(s.supersetGroup) === 1 ? { ...s, supersetGroup: undefined } : s));
}

/** Copy a routine with new ids for the routine, days and slots. The copy is not current. */
export function duplicateRoutine(r: Routine, name: string, now: Date): Routine {
  return {
    ...clone(r), id: "routine-" + uid().slice(0, 8), name, isCurrent: false, createdAt: now.toISOString(),
    days: r.days.map((d) => ({ ...clone(d), id: "day-" + uid().slice(0, 8), slots: d.slots.map((s) => ({ ...clone(s), id: (isSpotlightSlot(s) ? "slot-spot-" : "slot-") + uid().slice(0, 8) })) })),
  };
}
/** A new empty plan, not current: one empty day per weekday (Mon–Sun) so the editor has a chip for each to fill.
 *  Named "New plan", "New plan 2", … */
export function newRoutine(existing: string[], now: Date, targets?: VolumeTarget[]): Routine {
  let name = "New plan";
  for (let i = 2; existing.includes(name); i++) name = `New plan ${i}`;
  const days: RoutineDay[] = [1, 2, 3, 4, 5, 6, 0].map((wd) => ({ id: "day-" + uid().slice(0, 8), weekday: wd, title: "New day", slots: [] }));
  return { id: "routine-" + uid().slice(0, 8), name, isCurrent: false, createdAt: now.toISOString(), days, ...(targets ? { targets } : {}) };
}
/** Make a plan current. A Spotlight plan with no workouts logged yet starts its week 1 that day (`today`), so the block
 *  runs its full 6 weeks from when it's actually used (Dec 7 2026). */
export const setCurrent = (routines: Routine[], id: string, today?: string, used?: (routineId: string) => boolean): Routine[] =>
  routines.map((r) => ({ ...r, isCurrent: r.id === id, ...(r.id === id && r.spotlight && today && !used?.(r.id) ? { spotlight: { ...r.spotlight, start: today } } : {}) }));

/** Next free name like "Leo v3.1 copy", "Leo v3.1 copy 2". */
export function copyName(name: string, existing: string[]): string {
  const base = `${name} copy`;
  if (!existing.includes(base)) return base;
  for (let i = 2; ; i++) if (!existing.includes(`${base} ${i}`)) return `${base} ${i}`;
}

export interface RoutineIssue { dayId?: string; slotId?: string; message: string }
/** Problems that block saving. */
export function validateRoutine(r: Routine): RoutineIssue[] {
  const out: RoutineIssue[] = [];
  if (!r.name.trim()) out.push({ message: "The plan needs a name." });
  const seen = new Map<number, string>();
  for (const d of r.days) {
    if (!d.title.trim()) out.push({ dayId: d.id, message: "A day needs a name." });
    if (d.weekday != null) {
      if (seen.has(d.weekday)) out.push({ dayId: d.id, message: `Two days are on ${WD[d.weekday]}.` });
      seen.set(d.weekday, d.id);
    }
    for (const s of d.slots) {
      if (s.sets < 1) out.push({ dayId: d.id, slotId: s.id, message: "Every exercise needs at least 1 set." });
      if (s.repMin < 1) out.push({ dayId: d.id, slotId: s.id, message: "Rep range: the min must be at least 1." });
      else if (s.repMax < s.repMin) out.push({ dayId: d.id, slotId: s.id, message: "Rep range: the max must be at least the min." });
    }
  }
  return out;
}

/** Sessions keep a routine's history meaningful: a routine is "used" if any session references it. */
export const routineUsed = (id: string, sessions: Session[]) => sessions.some((s) => s.routineId === id);
