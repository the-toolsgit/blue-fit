// "Last set to failure" flame, and the hook that works out this week's flames.
import { useMemo } from "react";
import { weekExtraSets, weekFailure } from "../../core/failure";
import type { Goal, Routine, VolumeTarget } from "../../core/types";
import { localDate } from "../../core/util";
import { useStore } from "../store";
import { Icon } from "./Icon";

/** This week's flames for a routine (the saved plan or an Edit plan draft): dayId → slotId → reasons. */
/** `goal`: a goal picked but not saved yet (Build my plan, the editor before Save) */
export function useWeekFailure(routine: Routine | undefined, targetsDraft?: VolumeTarget[], asIfAuto = false, goal?: Goal) {
  const { exMap, targets: saved, settings: real, finished } = useStore();
  const settings = useMemo(() => {
    const s = asIfAuto ? { ...real, autoAdjust: true } : real;
    return goal && s.profile && s.profile.goal !== goal ? { ...s, profile: { ...s.profile, goal } } : goal && !s.profile ? { ...s, profile: { goal, phase: "maintaining" as const, age: null, yearsTraining: null, sleepHours: null } } : s;
  }, [real, asIfAuto, goal]);
  const targets = targetsDraft ?? saved;
  const today = localDate(new Date());
  return useMemo(() => (routine ? weekFailure({ routine, exMap, targets, settings, finished, today }) : new Map<string, Map<string, string[]>>()),
    [routine, exMap, targets, settings, finished, today]);
}

/** Flame next to an exercise name. The reasons are shown on the exercise's page (tap the row). */
export function FailFlame({ why, size = 14 }: { why: string[] | undefined; size?: number }) {
  if (!why) return null;
  return <span className="fail-icon" title="Last set to failure" role="img" aria-label="Last set to failure"><Icon name="flame" size={size} /></span>;
}

/** This week's extra sets (work skipped earlier this week made up): dayId → slotId → reasons. */
export function useWeekExtraSets(routine: Routine | undefined, asIfAuto = false) {
  const { exMap, targets, settings: real, finished } = useStore();
  const settings = useMemo(() => (asIfAuto ? { ...real, autoAdjust: true } : real), [real, asIfAuto]);
  const today = localDate(new Date());
  return useMemo(() => (routine ? weekExtraSets({ routine, exMap, targets, settings, finished, today }) : new Map<string, Map<string, string[]>>()),
    [routine, exMap, targets, settings, finished, today]);
}

/** "+1" next to the sets of an exercise that gets an extra set this week. */
export function ExtraTag({ why }: { why: string[] | undefined }) {
  if (!why) return null;
  return <span className="extra-tag" title={why.join(" · ")} role="img" aria-label={`One extra set: ${why.join(", ")}`}>+1</span>;
}
