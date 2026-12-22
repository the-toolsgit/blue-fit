// Every cable pulley sits on its machine (Leo, Dec 22 2026: no made-up beams or floating pulleys): on a tower column,
// or on a high beam (lat pulldown, cable crunch, high side bend). Front views with the low pulley between the feet
// (upright row, shrug) draw no tower: it would stand in front of the body.
import { describe, expect, it } from "vitest";
import { buildFigure, withPlates } from "./figure/templates";
import { buildSeed } from "./seed";
import { applyMigrations } from "./migrations";

const mods = import.meta.glob("./seed/exercise-db/*.json", { eager: true }) as Record<string, { default: any[] }>;
const db = Object.values(mods).flatMap((m) => m.default);
const NO_TOWER = new Set(["upright-row", "shrug"]);

/** The pulleys of a figure that are on nothing */
export function loosePulleys(fig: any): string[] {
  const lines: number[][] = (fig?.props ?? []).filter((p: any) => p.line).map((p: any) => p.line);
  const out: string[] = [];
  for (const c of (fig?.props ?? []).filter((p: any) => p.cable)) {
    const [x, y] = c.cable;
    const col = lines.some((l) => Math.abs(l[0] - l[2]) < 0.5 && Math.abs(l[0] - x) < 0.5 && Math.min(l[1], l[3]) <= y + 0.5 && Math.max(l[1], l[3]) >= y - 0.5);
    const highBeam = y < 0 && lines.some((l) => Math.abs(l[1] - l[3]) < 0.5 && Math.abs(l[1] - y) < 0.5 && Math.min(l[0], l[2]) <= x + 0.5 && Math.max(l[0], l[2]) >= x - 0.5);
    if (!col && !highBeam) out.push(`${x},${y}`);
  }
  return out;
}

describe("cable pulleys sit on their machine", () => {
  for (const e of db.filter((x) => x.equipment === "cable" && !NO_TOWER.has(x.figureTemplate))) {
    it(e.id, () => expect(loosePulleys(withPlates(buildFigure(e.figureTemplate, e.figureAdjust ?? {}), e.equipment))).toEqual([]));
  }
  it("dumbbell, barbell, fixed bar and Smith exercises draw no cable", () => {
    const bad = db.filter((e) => ["dumbbell", "barbell", "fixedBar", "smith"].includes(e.equipment) && (buildFigure(e.figureTemplate, e.figureAdjust ?? {})?.props ?? []).some((p: any) => p.cable)).map((e) => e.id);
    expect(bad).toEqual([]);
  });
  it("phone copies after every migration", () => {
    const tmpl = new Map(db.map((x) => [x.id, x.figureTemplate]));
    const { data } = applyMigrations(buildSeed(), "2026-12-22");
    const bad = data.exercises.filter((e) => e.equipment === "cable" && !NO_TOWER.has(tmpl.get(e.id)) && loosePulleys(e.figure).length).map((e) => e.id);
    expect(bad).toEqual([]);
  });
});
