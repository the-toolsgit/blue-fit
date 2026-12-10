// Weight units (Dec 10 2026). Saved weights are always lb; with kg chosen the app shows and takes kg.
// The workout logic runs on the numbers in the chosen unit, so the round numbers it suggests are unit-specific.
import type { Exercise, LoggedSet, Session } from "./types";

export type WeightUnit = "lb" | "kg";
export const LB_PER_KG = 2.20462262185;

/** lb → the unit (kg to 0.01, which kills float noise and shows back what was typed) */
export const toUnit = (lb: number, u: WeightUnit) => (u === "kg" ? Math.round((lb / LB_PER_KG) * 100) / 100 : lb);
/** The unit → lb (unrounded, so a typed kg value shows back exactly) */
export const fromUnit = (v: number, u: WeightUnit) => (u === "kg" ? v * LB_PER_KG : v);

/** Round numbers per unit: suggestions are multiples of `roundTo` from `roundFrom` up (lb: 10s from 40; kg: 5s from
 *  20), failure-set jumps add `jump` (small, big), and `step` is the fallback weight step. */
export const WEIGHT_RULES: Record<WeightUnit, { roundFrom: number; roundTo: number; jump: [number, number]; step: number }> = {
  lb: { roundFrom: 40, roundTo: 10, jump: [5, 10], step: 5 },
  kg: { roundFrom: 20, roundTo: 5, jump: [2.5, 5], step: 2.5 },
};

/** An exercise's weight step in the unit: half the lb step in kg (5 lb → 2.5 kg, 2.5 → 1.25, 10 → 5) */
export const stepIn = (incrementLb: number, u: WeightUnit) => (u === "kg" ? incrementLb / 2 : incrementLb);

/** "lb", "kg/side", "kg/hand" */
export const loadUnit = (ex: Pick<Exercise, "loadMode"> | undefined, u: WeightUnit) =>
  u + (ex?.loadMode === "perSide" ? "/side" : ex?.loadMode === "perHand" ? "/hand" : "");

const mapSets = (s: Session, f: (x: LoggedSet, e: string) => LoggedSet): Session =>
  ({ ...s, entries: s.entries.map((e) => ({ ...e, sets: e.sets.map((x) => f(x, e.id)) })) });

/** A workout with its weights in the unit (the same object in lb) */
export const sessionIn = (s: Session, u: WeightUnit): Session =>
  u === "lb" ? s : mapSets(s, (x) => (x.weight == null ? x : { ...x, weight: toUnit(x.weight, u) }));

/** A workout in the unit back to lb. A weight that still shows as the saved one keeps the saved lb value, so
 *  switching units and saving never changes a weight that wasn't edited. */
export function sessionToLb(s: Session, u: WeightUnit, saved?: Session): Session {
  if (u === "lb") return s;
  const old = new Map(saved?.entries.flatMap((e) => e.sets.map((x) => [e.id + "/" + x.id, x.weight] as const)) ?? []);
  return mapSets(s, (x, e) => {
    if (x.weight == null) return x;
    const o = old.get(e + "/" + x.id);
    return { ...x, weight: o != null && toUnit(o, u) === x.weight ? o : fromUnit(x.weight, u) };
  });
}
