// Spotlight (Dec 7 2026): the block's week counter, sets per week, picks, supersets, the build and the failure weeks.
import { describe, expect, it } from "vitest";
import { buildSeed } from "./seed";
import { mergeCatalog } from "./catalog";
import { catalog } from "./seed/exercise-db/index";
import { generatePlan } from "./generator";
import { defaultRange, freshTargets, priorityOf } from "./volumeModel";
import { planFailure } from "./failure";
import { routineSchema } from "./io/exportFormat";
import { duplicateRoutine, setCurrent } from "./routineEdit";
import {
  isSpotlightSlot, routineOnWeek, slotSetsOn, SPOTLIGHT_DAY_EXERCISES, SPOTLIGHT_GROUPS, SPOTLIGHT_MAINTAIN, SPOTLIGHT_SINGLES,
  SPOTLIGHT_SETS, spotlightActive, spotlightGroups, spotlightPlannedRange, spotlightSlotIds, spotlightWeek, supersetOk,
} from "./spotlight";
import { slotsMinutes } from "./timeEstimate";
import { DEFAULT_SETTINGS, type Exercise, type MuscleGroup, type Routine, type Session } from "./types";
import { addDays } from "./util";

const cat = mergeCatalog(buildSeed().exercises, catalog());
const exMap = new Map(cat.exercises.map((e) => [e.id, e]));
const START = "2026-12-07"; // a Monday
const plan = (picks: string[], trainDays = [1, 2, 3, 4, 6, 0], maxMinutes = 75, seed = 1): Routine => {
  const days = generatePlan({ goal: "growth", trainDays, maxMinutes, restSec: 120, targets: freshTargets(null), exercises: cat.exercises, spotlight: spotlightGroups(picks as never), seed });
  return { id: "r1", name: "Spot", isCurrent: true, createdAt: START, days, spotlight: { picks, groups: spotlightGroups(picks as never), start: START } };
};

describe("Spotlight week counter", () => {
  const r = { id: "r1", spotlight: { picks: ["arms"], groups: ["biceps", "triceps"] as MuscleGroup[], start: START } };
  it("counts weeks from the start: 1–6 during the block, 7+ after, null before or without Spotlight", () => {
    expect(spotlightWeek(r, START)).toBe(1);
    expect(spotlightWeek(r, addDays(START, 6))).toBe(1);
    expect(spotlightWeek(r, addDays(START, 7))).toBe(2);
    expect(spotlightWeek(r, addDays(START, 41))).toBe(6);
    expect(spotlightWeek(r, addDays(START, 42))).toBe(7);
    expect(spotlightWeek(r, addDays(START, -1))).toBeNull();
    expect(spotlightWeek({ id: "x" }, START)).toBeNull();
    expect(spotlightActive(6)).toBe(true);
    expect(spotlightActive(7)).toBe(false);
  });
  it("a deload week of this plan pauses the block", () => {
    const deload: Pick<Session, "date" | "routineId" | "deload">[] = [{ date: addDays(START, 15), routineId: "r1", deload: true }];
    // Not retroactive: the week before the deload stays week 3
    expect(spotlightWeek(r, addDays(START, 14), deload)).toBe(3);
    expect(spotlightWeek(r, addDays(START, 21), deload)).toBe(3);
    expect(spotlightWeek(r, addDays(START, 28), deload)).toBe(4);
    // A deload week that crosses a block week pauses one week, not two
    const across = [{ date: addDays(START, 17), routineId: "r1", deload: true }, { date: addDays(START, 21), routineId: "r1", deload: true }];
    expect(spotlightWeek(r, addDays(START, 28), across)).toBe(4);
    // Another plan's deload doesn't count
    expect(spotlightWeek(r, addDays(START, 21), [{ ...deload[0], routineId: "other" }])).toBe(4);
  });
});

describe("Spotlight sets", () => {
  it("stored 4 (time planned for weeks 4–6), 3 in weeks 1–3; other slots unchanged; applying twice changes nothing", () => {
    const s = { id: "slot-spot-abc", sets: SPOTLIGHT_SETS.late }, o = { id: "slot-xyz", sets: 4 };
    expect(isSpotlightSlot(s)).toBe(true);
    expect(isSpotlightSlot(o)).toBe(false);
    for (const w of [1, 2, 3]) expect(slotSetsOn(s, w)).toBe(3);
    for (const w of [4, 5, 6, 7]) expect(slotSetsOn(s, w)).toBe(4);
    expect(slotSetsOn(o, 1)).toBe(4);
    expect(slotSetsOn({ ...s, sets: slotSetsOn(s, 1) }, 1)).toBe(3);
    const r = plan(["arms"]);
    const w1 = routineOnWeek(r, 1);
    expect(spotlightSlotIds(w1.days).size).toBeGreaterThan(0);
    for (const d of w1.days) for (const x of d.slots) if (isSpotlightSlot(x)) expect(x.sets).toBe(3);
  });
  it("the planned weekly range: 3–4 sets a day on the days with the muscle (Shoulders: each head 2 days in 3)", () => {
    expect(spotlightPlannedRange("biceps", 6)).toEqual({ min: 18, max: 24 });
    expect(spotlightPlannedRange("frontDelts", 6)).toEqual({ min: 12, max: 16 });
    expect(spotlightPlannedRange("frontDelts", 5).min + spotlightPlannedRange("sideDelts", 5).min + spotlightPlannedRange("rearDelts", 5).min).toBe(30);
  });
});

describe("Spotlight plan edits", () => {
  it("Duplicate keeps the Spotlight tags; making a plan with no workouts current starts its week 1 that day", () => {
    const r = plan(["arms"]);
    const copy = duplicateRoutine(r, "Copy", new Date());
    expect(spotlightSlotIds(copy.days).size).toBe(spotlightSlotIds(r.days).size);
    const later = "2026-12-20";
    expect(setCurrent([{ ...copy, isCurrent: false }], copy.id, later, () => false)[0].spotlight!.start).toBe(later);
    expect(setCurrent([{ ...copy, isCurrent: false }], copy.id, later, () => true)[0].spotlight!.start).toBe(START);
  });
  it("a superset rests once per round; a first exercise with more sets still rests its extra ones", () => {
    const a = { sets: 3, restSec: 120, supersetGroup: "A" }, b = { sets: 3, restSec: 120, supersetGroup: "A" };
    expect(slotsMinutes([a, b])).toBeLessThan(slotsMinutes([{ ...a, supersetGroup: undefined }, { ...b, supersetGroup: undefined }]));
    expect(slotsMinutes([{ ...a, sets: 4 }, b])).toBeGreaterThan(slotsMinutes([a, b]));
  });
});

describe("Spotlight picks and Maintain", () => {
  it("picks are data: Arms, Shoulders, Back alone; 10 single muscles; 5 start on Maintain", () => {
    expect(SPOTLIGHT_GROUPS.map((g) => g.id)).toEqual(["arms", "shoulders", "back"]);
    expect(spotlightGroups(["arms"])).toEqual(["biceps", "triceps"]);
    expect(spotlightGroups(["chest", "traps"])).toEqual(["chest", "traps"]);
    expect(SPOTLIGHT_SINGLES).toHaveLength(10);
    expect(SPOTLIGHT_MAINTAIN).toEqual(["neck", "forearms", "abs", "adductors", "calves"]);
  });
  it("Maintain: about a third of the Normal minimum, at least 2 sets an angle, the usual ceiling", () => {
    for (const g of ["chest", "quads", "neck", "biceps"] as MuscleGroup[]) {
      const n = defaultRange(g, null, "normal"), m = defaultRange(g, null, "maintain");
      expect(m.min!).toBeGreaterThanOrEqual(Math.ceil(n.min! / 3));
      expect(m.min!).toBeLessThanOrEqual(n.min!);
      expect(m.max!).toBeGreaterThanOrEqual(n.max ?? 0);
    }
    expect(priorityOf("neck", { group: "neck", min: 6, max: 8, maintain: true })).toBe("maintain");
  });
});

describe("Supersets: one spot in the gym (Leo's table)", () => {
  const e = (equipment: Exercise["equipment"], id: string) => ({ id, name: id, equipment } as Exercise);
  it.each([
    ["cable", "cable", true], ["dumbbell", "dumbbell", true], ["dumbbell", "machine", true], ["cable", "dumbbell", true],
    ["fixedBar", "smith", true], ["smith", "smith", true], ["barbell", "barbell", true],
    ["machine", "machine", false], ["cable", "machine", false], ["cable", "smith", false], ["cable", "barbell", false], ["plateMachine", "machine", false],
  ] as const)("%s + %s → %s", (a, b, ok) => { expect(supersetOk(e(a, a + "1"), e(b, b + "2"))).toBe(ok); });
  it("a dumbbell or EZ-bar curl on a preacher pad holds the preacher bench: not with a cable, yes with another preacher curl or a free dumbbell", () => {
    const zott = { id: "zottman-preacher-curl", name: "Zottman Preacher Curl", equipment: "dumbbell", setup: ["Upper arms flat on the pad, palms up."] } as Exercise;
    const dbPreacher = { id: "db-preacher", name: "Dumbbell Preacher Curl", equipment: "dumbbell" } as Exercise;
    expect(supersetOk(zott, e("cable", "pushdown"))).toBe(false);
    expect(supersetOk(zott, dbPreacher)).toBe(true);
    expect(supersetOk(zott, e("dumbbell", "db-kickback"))).toBe(true);
    // A bench isn't portable either (Leo, Dec 8 2026); two bench exercises share one bench; an optional bench doesn't count
    const incline = { id: "db-incline-curl", name: "DB Incline Curl", equipment: "dumbbell", setup: ["Bench at 45–60°, head and shoulders on it."] } as Exercise;
    const conc = { id: "conc", name: "Concentration Curl", equipment: "dumbbell", setup: ["Sit, elbow against your inner thigh."] } as Exercise;
    const kroc = { id: "kroc", name: "Kroc Row", equipment: "dumbbell", setup: ["Free hand on a bench or rack, feet split."] } as Exercise;
    expect(supersetOk(incline, e("cable", "pushdown"))).toBe(false);
    expect(supersetOk(conc, e("machine", "m"))).toBe(false);
    expect(supersetOk(incline, { ...incline, id: "skull", name: "Dumbbell Skullcrusher", setup: ["Lie flat, dumbbells straight up."] })).toBe(true);
    expect(supersetOk(kroc, e("cable", "pushdown"))).toBe(true);
  });
});

describe("Spotlight build", () => {
  for (const picks of [["arms"], ["shoulders"], ["back"], ["chest", "quads"], ["calves", "abs"]]) it(`${picks.join("+")}: rules hold`, () => {
    const r = plan(picks), spot = spotlightGroups(picks as never);
    const ids = spotlightSlotIds(r.days);
    for (const d of r.days.filter((x) => x.slots.length)) {
      const own = d.slots.filter((s) => ids.has(s.id));
      // Every training day: one exercise per Spotlight muscle (Shoulders: 2 of the 3 heads), stored at 4 sets
      expect(own.length).toBe(picks[0] === "shoulders" ? 2 : spot.length);
      for (const s of own) expect(s.sets).toBe(SPOTLIGHT_SETS.late);
      // First in the day (a superset partner counts with them)
      const firstOther = d.slots.findIndex((s) => !ids.has(s.id) && !(s.supersetGroup && d.slots.some((y) => y.supersetGroup === s.supersetGroup && ids.has(y.id))));
      if (firstOther >= 0) expect(d.slots.slice(firstOther).some((s) => ids.has(s.id))).toBe(false);
      // 6 exercises at most, nothing twice, no extra direct work for a Spotlight muscle, within the length
      expect(d.slots.length).toBeLessThanOrEqual(SPOTLIGHT_DAY_EXERCISES);
      expect(new Set(d.slots.map((s) => s.exerciseId)).size).toBe(d.slots.length);
      for (const s of d.slots) if (!ids.has(s.id)) expect(exMap.get(s.exerciseId)!.volume.some((v) => spot.includes(v.group) && v.weight === 1)).toBe(false);
      expect(slotsMinutes(d.slots)).toBeLessThanOrEqual(80);
      // Supersets: pairs that share one spot, two different muscles
      const groups = new Map<string, string[]>();
      for (const s of d.slots) if (s.supersetGroup) groups.set(s.supersetGroup, [...(groups.get(s.supersetGroup) ?? []), s.exerciseId]);
      for (const [, xs] of groups) { expect(xs).toHaveLength(2); expect(supersetOk(exMap.get(xs[0])!, exMap.get(xs[1])!)).toBe(true); }
    }
  });
  it("supersets: opposite muscles always; other pairs only on a day over its length", () => {
    const OPP = [["biceps", "triceps"], ["chest", "back"], ["quads", "hamstrings"], ["frontDelts", "rearDelts"], ["adductors", "glutes"]];
    for (const picks of [["arms"], ["shoulders"], ["calves", "abs"]]) for (const mins of [60, 90]) {
      const r = plan(picks, [1, 2, 3, 4, 6, 0], mins);
      for (const d of r.days) {
        const groups = new Map<string, string[]>();
        for (const x of d.slots) if (x.supersetGroup) groups.set(x.supersetGroup, [...(groups.get(x.supersetGroup) ?? []), x.exerciseId]);
        const unpaired = d.slots.map((x) => ({ ...x, supersetGroup: undefined }));
        for (const [, [a, b]] of groups) {
          const ma = exMap.get(a)!.volume.find((v) => v.weight === 1)!.group, mb = exMap.get(b)!.volume.find((v) => v.weight === 1)!.group;
          const opp = OPP.some(([x, y]) => (x === ma && y === mb) || (x === mb && y === ma));
          if (!opp) expect(slotsMinutes(unpaired)).toBeGreaterThan(mins + 5);
        }
      }
    }
  });
  it("Traditional plans are unchanged by Spotlight: no tagged slots", () => {
    const days = generatePlan({ goal: "growth", trainDays: [1, 2, 3, 4, 6, 0], maxMinutes: 75, restSec: 120, targets: freshTargets(null), exercises: cat.exercises, seed: 1 });
    expect(spotlightSlotIds(days).size).toBe(0);
  });
});

describe("Spotlight failure weeks", () => {
  const r = plan(["arms"]);
  const settings = { ...DEFAULT_SETTINGS, profile: { goal: "growth" as const, phase: "maintaining" as const, age: 30, yearsTraining: 3, sleepHours: 7 } };
  const ctx = (today: string) => ({ routine: r, exMap, targets: freshTargets(null), settings, finished: [], today });
  const arms = (id: string) => exMap.get(r.days.flatMap((d) => d.slots).find((s) => s.id === id)!.exerciseId)!.volume.some((v) => ["biceps", "triceps"].includes(v.group) && v.weight === 1);
  const day = r.days.find((d) => d.weekday === 1)!;
  it("week 1: no app-picked failure on Spotlight muscles", () => {
    const picks = planFailure(day, START, ctx(START));
    expect(picks.filter((p) => arms(p.slotId))).toEqual([]);
  });
  it("from week 2: a Spotlight muscle can fail though it's trained again tomorrow", () => {
    const d2 = addDays(START, 7);
    const picks = planFailure(day, d2, ctx(d2));
    expect(picks.some((p) => arms(p.slotId))).toBe(true);
    expect(picks.find((p) => arms(p.slotId))!.why).not.toContain("Spotlight muscle");
  });
});

describe("Spotlight backups", () => {
  it("routine.spotlight, Maintain and the build's picks survive a backup round trip", () => {
    const r = plan(["arms"]);
    const withTargets = { ...r, targets: [{ group: "neck" as const, min: 6, max: 8, maintain: true }], build: { version: "x", at: START, goal: "growth" as const, trainDays: [1], maxMinutes: 75, restSec: 120, seed: 1, avoid: [], targets: [], built: [], spotlight: ["arms"] } };
    const back = routineSchema.parse(JSON.parse(JSON.stringify(withTargets)));
    expect(back.spotlight).toEqual(r.spotlight);
    expect(back.targets?.[0].maintain).toBe(true);
    expect(back.build?.spotlight).toEqual(["arms"]);
  });
});
