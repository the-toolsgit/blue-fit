import { describe, expect, it } from "vitest";
import { fromUnit, sessionIn, sessionToLb, stepIn, toUnit } from "./units";
import { platesFor } from "./plates";
import { failureWeight, progressionHint } from "./progression";
import { effortLine } from "./effort";
import { roundUp } from "./notes";
import { fmtNum } from "./util";
import { buildBackup, parseBackup } from "./io/exportFormat";
import { DEFAULT_SETTINGS, type Exercise, type Session } from "./types";

const set = (id: string, weight: number | null) => ({ id, type: "working" as const, weight, reps: 10, done: true });
const session = (weights: (number | null)[]): Session => ({
  id: "s", date: "2026-12-10", title: "A", startedAt: "2026-12-10T10:00:00Z", status: "finished", source: "app",
  entries: [{ id: "e", exerciseId: "x", restSec: 90, sets: weights.map((w, i) => set("t" + i, w)) }],
});

describe("units", () => {
  it("a typed kg weight shows back exactly; lb stays as is", () => {
    for (const kg of [20, 22.5, 1.25, 102.5, 61.25]) expect(toUnit(fromUnit(kg, "kg"), "kg")).toBe(kg);
    expect(toUnit(45, "lb")).toBe(45);
    expect(toUnit(45, "kg")).toBe(20.41);
  });

  it("saving in kg keeps unedited weights' saved lb and converts edited ones", () => {
    const saved = session([45, 100, null]);
    const view = sessionIn(saved, "kg");
    expect(view.entries[0].sets.map((x) => x.weight)).toEqual([20.41, 45.36, null]);
    const edited = { ...view, entries: [{ ...view.entries[0], sets: view.entries[0].sets.map((x, i) => (i === 1 ? { ...x, weight: 50 } : x)) }] };
    const back = sessionToLb(edited, "kg", saved).entries[0].sets.map((x) => x.weight);
    expect(back[0]).toBe(45);
    expect(back[1]).toBeCloseTo(110.231, 3);
    expect(back[2]).toBeNull();
    expect(sessionIn(saved, "lb")).toBe(saved);
  });

  it("kg steps are half the lb step", () => {
    expect([5, 2.5, 10].map((s) => stepIn(s, "kg"))).toEqual([2.5, 1.25, 5]);
  });

  it("kg plates: fewest plates, 1.25 kg works", () => {
    expect(platesFor(45, "kg").plates).toEqual([25, 20]);
    expect(platesFor(41.25, "kg").plates).toEqual([25, 15, 1.25]);
    expect(platesFor(41.3, "kg").remainder).toBeCloseTo(0.05);
  });

  it("kg progression: round 5s from 20 kg, failure jumps 2.5 / 5 kg", () => {
    const sets = [10, 10, 10].map((r, i) => ({ ...set("a" + i, 60), reps: r }));
    const h = progressionHint(sets, 8, 10, 2.5, { unit: "kg", prev: { sets } });
    expect(h).toMatchObject({ kind: "addWeight", weight: 65 });
    expect(failureWeight(60, 13, 10, 2.5, "kg")).toBe(65);
    expect(failureWeight(12, 13, 10, 1.25, "kg")).toBe(14.5);
    expect(roundUp(61, { incrementLb: 2.5 } as Exercise, "kg")).toBe(65);
    expect(effortLine({ weight: 60, failReps: 16, min: 2, max: 4, all: true } as never, 10, 2.5, "kg")).toContain("add 5 kg");
  });

  it("fmtNum keeps quarter kilos", () => {
    expect([1.25, 21.25, 22.5, 20.41, 45].map(fmtNum)).toEqual(["1.25", "21.25", "22.5", "20.4", "45"]);
  });

  it("backups keep the unit; an unknown one falls back to lb", () => {
    const d = { exercises: [], routines: [], sessions: [], targets: [], jefitAliases: [], settings: { ...DEFAULT_SETTINGS, units: "kg" as const } };
    const unitOf = (b: unknown) => { const r = parseBackup(JSON.stringify(b)); return r.ok ? r.backup.data.settings.units : r.error; };
    const b = buildBackup(d, new Date());
    expect(unitOf(b)).toBe("kg");
    expect(unitOf({ ...b, data: { ...b.data, settings: { ...b.data.settings, units: "stone" } } })).toBe("lb");
  });
});
