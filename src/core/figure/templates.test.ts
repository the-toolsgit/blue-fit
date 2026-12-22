import { describe, expect, it } from "vitest";
import { buildFigure, PLATE_R, TEMPLATES, withPlates } from "./templates";
import { figureBox, poseJoints } from "./engine";

// Joints at pose A or B, after the props that pin hands and feet (hold, leg2)
const joints = (spec: any, pose: "A" | "B") => poseJoints(spec, pose === "A" ? 0 : 1).J as any;

describe("movement templates", () => {
  for (const [id, t] of Object.entries(TEMPLATES)) {
    it(`${id}: renders inside the view${t.hold ? " (hold)" : ` and the first move goes ${t.firstMove.dir}`}`, () => {
      const spec = buildFigure(id)!;
      const [x, y, w, h] = figureBox(spec, 0);
      expect(x).toBeGreaterThanOrEqual(-2);
      expect(x + w).toBeLessThanOrEqual(122);
      expect(y).toBeGreaterThanOrEqual(-26);
      expect(y + h).toBeLessThanOrEqual(107);
      if (t.hold) return; // a still hold: only the small brace motion, no first-move direction
      const key = t.firstMove.joint === "sh" && spec.v === "f" ? "shR" : t.firstMove.joint;
      const a = joints(spec, t.startsAt), b = joints(spec, t.startsAt === "A" ? "B" : "A");
      const [dx, dy] = [b[key][0] - a[key][0], b[key][1] - a[key][1]];
      if (t.firstMove.dir === "up") expect(dy).toBeLessThan(-2);
      if (t.firstMove.dir === "down") expect(dy).toBeGreaterThan(2);
      if (t.firstMove.dir === "toward") expect(dx).toBeLessThan(-2);
      if (t.firstMove.dir === "away") expect(dx).toBeGreaterThan(2);
    });
  }
  it("unknown template gives no figure; adjustments add the right props", () => {
    expect(buildFigure("nope")).toBeNull();
    expect(buildFigure("curl-standing", { equipmentProp: "cable" })!.props!.some((p: any) => p.cable)).toBe(true);
    expect(buildFigure("row-chest-supported", { seated: true })).toEqual(buildFigure("row-chest-supported-seated"));
    expect(buildFigure("curl-incline", { bench: "flat" })).toEqual(buildFigure("curl-incline-flat"));
    expect(buildFigure("curl-standing", { seated: true })!.base.th).toBe(88);
    expect(buildFigure("row-cable")!.props!.some((p: any) => p.cable)).toBe(true);
  });
  it("new variants are picked by the adjustments", () => {
    expect(buildFigure("reverse-fly-bent", { seated: true })).toEqual(buildFigure("reverse-fly-bent-seated"));
    expect(buildFigure("reverse-fly-prone", { bench: "flat" })).toEqual(buildFigure("reverse-fly-prone-flat"));
    expect(buildFigure("cable-crunch", { seated: true })).toEqual(buildFigure("cable-crunch-seated"));
    expect(buildFigure("trunk-rotation", { seated: true })).toEqual(buildFigure("trunk-rotation-seated"));
    expect(buildFigure("neck-flexion", { seated: true })).toEqual(buildFigure("neck-flexion-seated"));
    expect(buildFigure("fly-lying", { equipmentProp: "cable" })!.props!.some((p: any) => p.cable)).toBe(true);
  });
  it("phase 3 variants: incline / decline benches, seated and kneeling forms", () => {
    expect(buildFigure("crunch", { bench: "decline" })).toEqual(buildFigure("crunch-decline"));
    expect(buildFigure("crunch", { bench: "incline" })).toEqual(buildFigure("crunch")); // no incline variant: the template itself
    expect(buildFigure("lateral-raise", { seated: true })).toEqual(buildFigure("lateral-raise-seated"));
    expect(buildFigure("lateral-raise-machine", { seated: true })).toEqual(buildFigure("lateral-raise-machine-seated"));
    expect(buildFigure("fly-cable", { seated: true })).toEqual(buildFigure("fly-cable-seated"));
    expect(buildFigure("overhead-extension-cable", { kneeling: true })).toEqual(buildFigure("overhead-extension-cable-kneeling"));
    expect(buildFigure("press-machine-seated", { equipmentProp: "cable" })!.props!.some((p: any) => p.cable)).toBe(true);
  });
  it("neck templates move only the head", () => {
    for (const id of ["neck-flexion-seated", "neck-extension-seated"]) {
      const s = buildFigure(id)!, a = joints(s, "A"), b = joints(s, "B");
      expect(b.sh).toEqual(a.sh);
      expect(b.head).not.toEqual(a.head);
    }
  });
});

describe("audit fixes (Dec 22 2026)", () => {
  it("grip sets the hand width on a bar, and the hands don't slide along it", () => {
    const w = (adj: any, pose: "A" | "B") => { const j = joints(buildFigure("pullup", adj), pose); return j.haR[0] - j.haL[0]; };
    expect(w({}, "A")).toBeCloseTo(w({}, "B"), 5);
    expect(w({ grip: "close" }, "A")).toBeLessThan(w({}, "A"));
    expect(w({ grip: "neutral" }, "A")).toBeLessThan(w({ grip: "close" }, "A"));
    expect(w({ grip: "wide" }, "A")).toBeGreaterThan(w({}, "A"));
    const pd = joints(buildFigure("pulldown"), "B");
    expect(pd.haR[1]).toBeGreaterThan(pd.shR[1]); // the bar ends at the upper chest, below the shoulders
  });
  it("hanging figures keep their feet off the floor", () => {
    for (const id of ["pullup", "leg-raise-hanging", "knee-raise-hanging", "pullup-scapular"]) {
      const j = joints(buildFigure(id), "A");
      expect(Math.max(j.an?.[1] ?? 0, j.anR?.[1] ?? 0, j.anL?.[1] ?? 0)).toBeLessThan(100);
    }
  });
  it("missing variants exist and are picked", () => {
    expect(buildFigure("pulldown", { kneeling: true })).toEqual(buildFigure("pulldown-kneeling"));
    expect(buildFigure("fly-lying", { bench: "incline" })).toEqual(buildFigure("fly-lying-incline"));
    expect(buildFigure("skullcrusher", { bench: "decline" })).toEqual(buildFigure("skullcrusher-decline"));
    expect(buildFigure("kickback-bent", { seated: true })).toEqual(buildFigure("kickback-bent-seated"));
    expect(buildFigure("straight-arm-pulldown", { bench: "incline" })).toEqual(buildFigure("straight-arm-pulldown-incline"));
  });
  it("equipment: dumbbells in both hands (front view), kettlebells, a bar on the back or the hips", () => {
    const db = buildFigure("lateral-raise", { equipmentProp: "db" })!.props as any[];
    expect(db.filter((p) => p.db).map((p) => p.db).sort()).toEqual(["haL", "haR"]);
    expect((buildFigure("row-bent-free", { equipmentProp: "kb" })!.props as any[]).some((p) => p.kb === "ha")).toBe(true);
    expect((buildFigure("lunge", { equipmentProp: "bar" })!.props as any[]).some((p) => p.pad === "sh")).toBe(true);
    expect((buildFigure("hip-thrust")!.props as any[]).some((p) => p.pad === "hip")).toBe(true);
    expect((buildFigure("curl-hammer", { grip: "neutral" })!.props as any[]).some((p) => p.db && p.turn)).toBe(true);
  });
  it("one arm, side view: the free hand rests where the exercise puts it", () => {
    const s = buildFigure("kickback-bent-seated", { oneArm: true, freeHand: "kn" })!, j = joints(s, "A");
    expect(s.props!.some((p: any) => p.hand2 === "kn")).toBe(true);
    expect(j.ha2[0]).toBeCloseTo(j.kn[0], 0);
  });
  it("a crunch curls the upper back while the hips stay down", () => {
    const s = buildFigure("crunch")!, a = joints(s, "A"), b = joints(s, "B");
    expect(b.hip).toEqual(a.hip);
    expect(Math.abs(b.mid[1] - a.mid[1])).toBeLessThan(1.5);
    expect(b.sh[1]).toBeLessThan(a.sh[1] - 8);
  });
  it("a decline bench leg roller gets no plate", () => {
    const f = withPlates(buildFigure("press-decline"), "barbell")!;
    expect((f.props as any[]).filter((p) => p.r === PLATE_R).length).toBe(1);
  });
});

describe("machine drawings", () => {
  it("a cable figure stands its pulley on a tower (or a beam over to one), unless the template says none", () => {
    const pd = buildFigure("pushdown")!.props as any[];
    expect(pd.some((p) => p.line && p.line[0] === 84 && p.line[2] === 84 && p.line[3] === 104)).toBe(true);
    const lat = buildFigure("pulldown")!.props as any[];
    expect(lat.some((p) => p.line && p.line[0] === 100 && p.line[3] === 104)).toBe(true); // column beside the body
    expect(lat.some((p) => p.line && p.line[1] === -22 && p.line[3] === -22)).toBe(true); // beam to the pulley
    expect((buildFigure("kickback-standing")!.props as any[]).filter((p) => p.line).length).toBe(1); // its own post only
  });
  it("hack squat: hips slide down the 45° rail, back on the sled pad, feet on the platform", () => {
    const s = buildFigure("hack-squat")!, a = joints(s, "A"), b = joints(s, "B");
    expect(b.an).toEqual(a.an);
    expect((b.hip[1] - a.hip[1]) / (b.hip[0] - a.hip[0])).toBeCloseTo(1, 1); // 45°
    expect((s.props as any[]).some((p) => p.along)).toBe(true);
  });
});
