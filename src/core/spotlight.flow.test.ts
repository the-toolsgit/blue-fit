// Spotlight and Traditional plans after building: random edits (swap, remove, add, superset, duplicate, backup) and
// every week of a Spotlight block (workouts created, failure, extra sets, the Plan check). Nothing may crash; the rules
// that hold after building must still hold.
import { describe, expect, it } from "vitest";
import { buildSeed } from "./seed";
import { mergeCatalog } from "./catalog";
import { catalog } from "./seed/exercise-db/index";
import { generatePlan, swapOptions } from "./generator";
import { freshTargets } from "./volumeModel";
import { weekExtraSets, weekFailure } from "./failure";
import { createSessionFromDay } from "./session";
import { routineSchema } from "./io/exportFormat";
import { addSlot, duplicateRoutine, removeSlot, swapSlotExercise, toggleSlotSuperset } from "./routineEdit";
import { isSpotlightSlot, slotSetsOn, spotlightGroups, spotlightSlotIds, spotlightView, spotlightWeek } from "./spotlight";
import { editImpact, weekInsight } from "./workoutCheck";
import { DEFAULT_SETTINGS, type Routine } from "./types";
import { addDays } from "./util";

const cat = mergeCatalog(buildSeed().exercises, catalog());
const exMap = new Map(cat.exercises.map((e) => [e.id, e]));
const START = "2026-12-07";
const settings = { ...DEFAULT_SETTINGS, profile: { goal: "growth" as const, phase: "maintaining" as const, age: 30, yearsTraining: 3, sleepHours: 7 } };
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const SETUPS: { picks: string[] | null; days: number[] }[] = [
  { picks: ["arms"], days: [1, 2, 3, 4, 6, 0] }, { picks: ["shoulders"], days: [1, 2, 3, 4, 5] }, { picks: ["back"], days: [1, 2, 4, 5, 6, 0] },
  { picks: ["chest", "traps"], days: [1, 3, 5, 6] }, { picks: ["hamstrings", "glutes"], days: [0, 1, 2, 3, 4, 5, 6] }, { picks: null, days: [1, 2, 3, 4, 6, 0] }, { picks: null, days: [1, 3, 5] },
];
const build = (picks: string[] | null, days: number[], seed: number): Routine => {
  const targets = freshTargets(null);
  const out = generatePlan({ goal: "growth", trainDays: days, maxMinutes: 75, restSec: 120, targets, exercises: cat.exercises, seed, ...(picks ? { spotlight: spotlightGroups(picks as never) } : {}) });
  return { id: "r-" + seed, name: "T", isCurrent: true, createdAt: START, days: out, targets, ...(picks ? { spotlight: { picks, groups: spotlightGroups(picks as never), start: START } } : {}) };
};

describe("after building: random edits", () => {
  for (const [i, s] of SETUPS.entries()) it(`${s.picks?.join("+") ?? "traditional"} ${s.days.length}d`, () => {
    const r0 = rng(100 + i);
    let r = build(s.picks, s.days, 1 + i);
    const tagged0 = spotlightSlotIds(r.days).size;
    for (let k = 0; k < 40; k++) {
      const day = r.days.filter((d) => d.slots.length)[Math.floor(r0() * r.days.filter((d) => d.slots.length).length)];
      if (!day) break;
      const slot = day.slots[Math.floor(r0() * day.slots.length)];
      const op = Math.floor(r0() * 4);
      const before = r;
      if (op === 0 && slot) {
        const taken = new Set(r.days.flatMap((d) => d.slots.map((x) => x.exerciseId)));
        const alt = swapOptions(exMap.get(slot.exerciseId)!, cat.exercises, "growth", taken)[0];
        if (alt) r = swapSlotExercise(r, day.id, slot.id, alt, exMap);
        // The tag stays on a swapped Spotlight slot
        if (alt && isSpotlightSlot(slot)) expect(r.days.find((d) => d.id === day.id)!.slots.some((x) => x.id === slot.id && isSpotlightSlot(x))).toBe(true);
      } else if (op === 1 && slot && day.slots.length > 1) r = removeSlot(r, day.id, slot.id);
      else if (op === 2) r = addSlot(r, day.id, cat.exercises[Math.floor(r0() * cat.exercises.length)], 120).routine;
      else if (op === 3 && slot) r = toggleSlotSuperset(r, day.id, slot.id);
      // The check and the change notice never crash, Spotlight or not
      const v = r.spotlight ? spotlightView(r, r.targets!, exMap, START) : null;
      expect(() => weekInsight(v?.routine ?? r, exMap, v?.targets ?? r.targets!, "growth", undefined, v ? { spotlight: v.groups } : undefined)).not.toThrow();
      expect(() => editImpact(before, r, exMap, r.targets!)).not.toThrow();
    }
    // Duplicate and a backup round trip keep the Spotlight
    const copy = duplicateRoutine(r, "Copy", new Date());
    expect(spotlightSlotIds(copy.days).size).toBe(spotlightSlotIds(r.days).size);
    const back = routineSchema.parse(JSON.parse(JSON.stringify(r)));
    expect(back.spotlight).toEqual(r.spotlight);
    expect(spotlightSlotIds(back.days).size).toBe(spotlightSlotIds(r.days).size);
    if (s.picks) expect(tagged0).toBeGreaterThan(0); else expect(tagged0).toBe(0);
  });
});

describe("a Spotlight block week by week", () => {
  for (const picks of [["arms"], ["shoulders"], ["back"], ["calves", "abs"]]) it(picks.join("+"), () => {
    const r = build(picks, [1, 2, 3, 4, 6, 0], 7);
    for (let w = 1; w <= 8; w++) {
      const monday = addDays(START, (w - 1) * 7);
      expect(spotlightWeek(r, monday)).toBe(w);
      const c = { routine: r, exMap, targets: r.targets!, settings, finished: [], today: monday };
      const fail = weekFailure(c), extra = weekExtraSets(c);
      const groups = r.spotlight!.groups;
      for (const d of r.days.filter((x) => x.slots.length)) {
        // Week 1: no app failure on Spotlight muscles
        if (w === 1) for (const [slotId] of fail.get(d.id) ?? []) {
          const s = d.slots.find((x) => x.id === slotId)!;
          expect(exMap.get(s.exerciseId)!.volume.some((v) => groups.includes(v.group) && v.weight === 1) && isSpotlightSlot(s)).toBe(false);
        }
        // A workout created that week has this week's sets (+1 when an extra set was planned)
        const sess = createSessionFromDay(spotlightView(r, r.targets!, exMap, monday)!.routine, spotlightView(r, r.targets!, exMap, monday)!.routine.days.find((x) => x.id === d.id)!, exMap, [], new Date(monday + "T09:00:00"), { extra: [...(extra.get(d.id) ?? [])].map(([slotId, why]) => ({ slotId, why })) });
        for (const e of sess.entries) {
          const s = d.slots.find((x) => x.id === e.slotId);
          if (!s || !isSpotlightSlot(s)) continue;
          const working = e.sets.filter((x) => x.type === "working").length;
          expect(working).toBe(slotSetsOn(s, w) + (extra.get(d.id)?.has(s.id) ? 1 : 0));
        }
      }
    }
  });
});
