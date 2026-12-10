// Plates to load for a weight, assuming a standard gym: 45, 35, 25, 10, 5 and 2.5 lb plates (kg: 25, 20, 15, 10, 5,
// 2.5 and 1.25), as many as needed. The fewest plates win (quicker to load).
import type { WeightUnit } from "./units";

export const STANDARD_PLATES = [45, 35, 25, 10, 5, 2.5] as const;
export const KG_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25] as const;

export interface PlateResult { plates: number[]; loaded: number; remainder: number }

/** Plates for ONE sleeve (one side of a bar, or the single sleeve of a T-bar), heaviest first: the fewest plates that
 *  make the weight (Leo, Nov 23 2026: 60 = 35 + 25, not 45 + 10 + 5); on a tie, all one size
 *  if that works, else the heavier plates. A weight the
 *  plates can't make exactly loads the most they can under it. */
export function platesFor(weight: number, u: WeightUnit = "lb"): PlateResult {
  // In half pounds (quarter kg), so the smallest plate is a whole number
  const k = u === "kg" ? 4 : 2;
  const U = (x: number) => Math.round(x * k), target = Math.max(0, Math.floor(weight * k + 1e-6));
  const sizes = (u === "kg" ? KG_PLATES : STANDARD_PLATES).map(U);
  // best[w]: fewest plates for exactly w (Infinity if none); from[w]: the plate added last
  const best = new Array<number>(target + 1).fill(Infinity), from = new Array<number>(target + 1).fill(0);
  best[0] = 0;
  for (let w = 1; w <= target; w++) for (const p of sizes) if (p <= w && best[w - p] + 1 < best[w]) { best[w] = best[w - p] + 1; from[w] = p; }
  let w = target;
  while (w > 0 && best[w] === Infinity) w--;
  let plates: number[] = [];
  for (let x = w; x > 0; x -= from[x]) plates.push(from[x] / k);
  plates.sort((a, b) => b - a);
  // Same count, one plate size wins (Leo, Dec 1 2026: 70 = 35 × 2, not 45 + 25); the heaviest such size
  const same = sizes.find((p) => w > 0 && w % p === 0 && w / p === best[w]);
  if (same && best[w] > 1) plates = new Array<number>(best[w]).fill(same / k);
  const loaded = w / k;
  return { plates, loaded, remainder: Math.round((weight - loaded) * 100) / 100 };
}

/** The plates grouped: [{ weight: 45, count: 2 }, …] */
export const groupPlates = (plates: number[]) =>
  plates.reduce<{ weight: number; count: number }[]>((a, p) => { const g = a.find((x) => x.weight === p); if (g) g.count++; else a.push({ weight: p, count: 1 }); return a; }, []);
