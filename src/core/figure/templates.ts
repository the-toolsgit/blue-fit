// Movement templates for the exercise database (spec §5.25): one figure per movement, built
// with the figure engine, plus a pure builder that adds an exercise's adjustments and equipment. Pose A is always where
// the tempo's first move starts (startsAt "A"), so the animation follows the tempo text. Pure and framework-free.
import type { FigureSpec } from "../types";

export interface Template {
  spec: FigureSpec;
  /** Pose the tempo's first move starts from */
  startsAt: "A" | "B";
  /** What the hands (or hips) do on the first move, checked by tests: "down" = moves down the screen, etc. */
  firstMove: { joint: "ha" | "hip" | "sh" | "haR" | "an" | "knR" | "head" | "tip" | "toe"; dir: "up" | "down" | "toward" | "away" };
  /** Default equipment prop */
  prop: "cable" | "bar" | "db" | "none";
  /** Where a cable comes from (pulley), when the prop is a cable */
  pulley?: [number, number];
  /** The joint the cable is fixed to (default: the hand), e.g. "an" for an ankle cuff */
  cableTo?: string;
  /** The cable tower drawn with the pulley: a column from the floor to the top at the pulley (default), at this x
   *  with a beam over to the pulley, or none (false) */
  post?: number | false;
  /** A static hold (tempo "Hold N s"): A and B differ only by a small brace/breathing motion, so firstMove isn't checked */
  hold?: boolean;
  /** Front view, hands on a bar or handles: [y at A, y at B, half grip width, elbow direction]. The hands stay that far
   *  apart for the whole rep (they don't slide along the bar) and the grip adjustment sets the width. A fixed bar
   *  (same y): the body hangs at arm's length under it at A. y at A null: the hands start at arm's length overhead.
   *  Narrow grips end lower, the elbows going back (drawn shorter). */
  hands?: [number | null, number, number, number];
  /** With a barbell (equipmentProp "bar"): the bar rests on the upper back, hands up beside the shoulders */
  backBar?: boolean;
  /** Side view: where a bar or dumbbell rests instead of the hand (e.g. "hip": a hip thrust bar on the hips) */
  barAt?: string;
}

const T = (spec: FigureSpec, firstMove: Template["firstMove"], prop: Template["prop"], pulley?: [number, number]): Template => ({ spec, startsAt: "A", firstMove, prop, pulley });
const H = (spec: FigureSpec, prop: Template["prop"]): Template => ({ spec, startsAt: "A", firstMove: { joint: "sh", dir: "up" }, prop, hold: true });

// ── Machine drawings (light layer, behind the figure) ──
type Prop = Record<string, unknown>;
/** A fixed line; `width` for pads and platforms */
const ln = (x1: number, y1: number, x2: number, y2: number, width?: number): Prop => (width ? { line: [x1, y1, x2, y2], width } : { line: [x1, y1, x2, y2] });
/** Front view, seated on a machine: hips low on the seat, short thighs toward the viewer, shins down to the floor */
const SEAT_F = { hy: 74, lf: 0.42, la: 45, sa: 0 };
/** Front view: the seat (cushion and post) under SEAT_F hips */
const seatF: Prop[] = [ln(42, 76, 78, 76, 3), ln(60, 76, 60, 104)];
/** Front view, seated: the back pad behind the torso, from the seat to above the head */
const backPadF = (top = 6, bottom = 74): Prop[] => [ln(51, bottom, 51, top), ln(69, bottom, 69, top), ln(51, top, 69, top)];
/** Front view: the machine's two side uprights */
const uprightsF = (xl: number, xr: number, top = -16): Prop[] => [ln(xl, top, xl, 104), ln(xr, top, xr, 104)];
/** Front view: a handle in each hand (short upright grips) */
const gripsF: Prop[] = [{ perp: "haR", ang: 0, len: 10 }, { perp: "haL", ang: 0, len: 10 }];
/** Front view, seated fly machine (pec deck / reverse fly): the back pad, a beam over the head and a lever arm from
 *  each pivot post across to a tall upright handle in each hand */
const flyMachineF = (arms: ("R" | "L")[] = ["R", "L"]): Prop[] => [
  ...backPadF(10), ln(60, 10, 60, -6), ln(40, -6, 80, -6, 3),
  ...arms.flatMap((a) => [{ lever: ["ha" + a, a === "R" ? 76 : 44], dy: -10, top: -6 }, { perp: "ha" + a, ang: 0, len: 20 }]),
];
/** A cable tower column (for cables set in a template's props) */
const tower = (x: number): Prop => ln(x, -22, x, 104);

export const TEMPLATES: Record<string, Template> = {
  // ── Back: lats ──
  // Hands keep their grip width on the bar (hands) and end at the upper chest, just under the shoulder line
  pulldown: { ...T({ v: "f", base: { hy: 70, lf: 0.5 }, A: { ua: 155, fa: 165 }, B: { ua: 45, fa: 170 }, props: [{ line: [44, 72, 76, 72] }, { line: [42, 80, 78, 80] }] }, { joint: "haR", dir: "down" }, "cable", [60, -22]), post: 100, hands: [null, 40, 24, 30] },
  // Kneeling on the floor under the high pulley (shins away from the viewer), no seat or knee pad
  "pulldown-kneeling": { ...T({ v: "f", base: { hy: 77, la: 4, sa: 0, sl: 0.15 }, A: { ua: 155, fa: 165 }, B: { ua: 45, fa: 170 }, props: [] }, { joint: "haR", dir: "down" }, "cable", [60, -22]), post: 100, hands: [null, 47, 24, 30] },
  // Plate-loaded / machine pulldown (front view, seated): knee pad, the handles on lever arms from the side uprights
  "pulldown-machine": T({ v: "f", base: { ...SEAT_F }, A: { ua: 155, fa: 165 }, B: { ua: 45, fa: 170 }, props: [...seatF, ...uprightsF(8, 112), ln(8, -16, 112, -16),
    { hold: [84.1, 4.5, 86, 44], kd: 90 }, { hold: [35.9, 4.5, 34, 44], arm: "L", kd: 270 }, { rod: [112, 17.1], to: "haR" }, { rod: [8, 17.1], to: "haL" }] }, { joint: "haR", dir: "down" }, "none"),
  "pulldown-single": { ...T({ base: { hx: 52, hy: 78, t: 5, th: 0, sh: -90, nofoot: 1 }, A: { ua: 170, fa: 172 }, B: { ua: -15, fa: 160 }, props: [] }, { joint: "ha", dir: "down" }, "cable", [62, -22]), post: 100 },
  // Dead hang with the knees bent (shins back, feet off the floor) → chin at the bar; the hands stay put on the bar
  pullup: { ...T({ v: "f", base: { lf: 1, la: 4, sa: 2, sl: 0.5 }, A: { hy: 60, ua: 165, fa: 170 }, B: { hy: 29, ua: 60, fa: 175 }, props: [{ line: [22, -10, 98, -10] }] }, { joint: "sh", dir: "up" }, "none"), hands: [-10, -10, 20, 30] },
  // Kneeling straight-arm pulldown (lat prayer)
  "straight-arm-pulldown-kneeling": T({ base: { hx: 50, hy: 78, t: 30, th: 0, sh: -90, nofoot: 1 }, A: { ua: 150, fa: 150 }, B: { ua: 20, fa: 20 }, props: [] }, { joint: "ha", dir: "down" }, "cable", [112, -20]),
  "straight-arm-pulldown": T({ base: { hx: 50, hy: 57, t: 30, th: 5, sh: -3 }, A: { ua: 150, fa: 150 }, B: { ua: 5, fa: 5 }, props: [] }, { joint: "ha", dir: "down" }, "cable", [112, -20]),
  // Lat prayer (standing): facing a high pulley, hinged ~90° at the hips with the arms reaching up toward it, then
  // almost straight arms sweep down to the hips while the torso lifts a little
  "lat-prayer-standing": T({ base: { anchor: 1, ax: 46, th: 14, sh: -8 }, A: { t: 84, ua: 150, fa: 155 }, B: { t: 62, ua: -35, fa: -30 }, props: [] }, { joint: "ha", dir: "down" }, "cable", [112, -20]),
  // Bent-arm pullover lying along the bench: elbows stay bent, arms go back until in line with the body
  // Across a flat bench: upper back on the bench end, hips low, feet flat; arms over the chest → in line with the body
  "pullover-cross": T({ base: { hx: 72, hy: 89.6, t: -70, th: 110, sh: -10 }, A: { ua: 180, fa: 180 }, B: { ua: 250, fa: 250 }, props: [ln(28, 82, 52, 82, 3), ln(32, 82, 32, 104), ln(48, 82, 48, 104)] }, { joint: "ha", dir: "toward" }, "db"),
  "pullover-cross-bent": T({ base: { hx: 72, hy: 89.6, t: -70, th: 110, sh: -10 }, A: { ua: 180, fa: 210 }, B: { ua: 250, fa: 280 }, props: [ln(28, 82, 52, 82, 3), ln(32, 82, 32, 104), ln(48, 82, 48, 104)] }, { joint: "ha", dir: "toward" }, "db"),
  pullover: T({ base: { hx: 78, hy: 72, t: -90, th: 70, sh: 0 }, A: { ua: -180, fa: -150 }, B: { ua: -90, fa: -60 }, props: [{ line: [36, 80, 86, 80] }, { line: [52, 80, 52, 104] }] }, { joint: "ha", dir: "down" }, "db", [6, 80]),
  // Seated machine pullover: arms from overhead down to the body
  "pullover-machine": T({ base: { hx: 50, hy: 80, t: 0, th: 88, sh: 0 }, A: { ua: 168, fa: 160 }, B: { ua: 15, fa: 40 }, props: [{ line: [38, 84, 62, 84] }, { line: [50, 84, 50, 104] }, { line: [44, 82, 44, 40] }, { pad: "el", r: 3 }, { pad: "ha", r: 2.2 }] }, { joint: "ha", dir: "down" }, "none"),
  // ── Back: rows ──
  "row-cable": T({ base: { hx: 40, hy: 88, th: 95, sh: 78 }, A: { t: 15, ua: 85, fa: 88 }, B: { t: 0, ua: -40, fa: 85 }, props: [{ line: [20, 92, 50, 92] }, { line: [93, 70, 93, 95] }] }, { joint: "ha", dir: "toward" }, "cable", [118, 72]),
  "row-bent-barbell": T({ base: { hx: 46, hy: 58, t: 62, th: 14, sh: -8 }, A: { ua: 0, fa: 0 }, B: { ua: -65, fa: -5 }, props: [] }, { joint: "ha", dir: "up" }, "bar"),
  // Smith bent-over row: the bar goes straight up and down in the rail
  "row-bent-smith": T({ base: { hx: 46, hy: 58, t: 62, th: 14, sh: -8 }, A: { ua: 0, fa: 0 }, B: { ua: -65, fa: -5 }, props: [{ hold: [70, 80, 70, 66], kd: 200 }, ln(73, -18, 73, 104)] }, { joint: "ha", dir: "up" }, "bar"),
  // The plates on the bar end at the hands; the handle ends at the lower chest
  "row-tbar": T({ base: { hx: 48, hy: 58, t: 50, th: 12, sh: -8 }, A: { ua: 0, fa: 0 }, B: { ua: -80, fa: 60 }, props: [{ rod: [6, 104], to: "ha" }, { pad: "ha", r: 9, hi: 1 }, { pad: "ha", r: 2.4 }] }, { joint: "ha", dir: "up" }, "none"),
  "row-db-one-arm": T({ base: { hx: 40, hy: 56, t: 80, th: 8, sh: 0 }, A: { ua: 0, fa: 0 }, B: { ua: -75, fa: 0 }, props: [{ line: [80, 85, 114, 85] }, { line: [84, 85, 84, 104] }, { line: [110, 85, 110, 104] }, { arm2: [25, 25] }] }, { joint: "ha", dir: "up" }, "db"),
  // Seated chest-supported machine row: chest on the pad, feet on the floor
  "row-chest-supported-seated": T({ base: { hx: 44, hy: 80, t: 30, th: 88, sh: 0 }, A: { ua: 70, fa: 75 }, B: { ua: -45, fa: 70 }, props: [{ line: [32, 84, 56, 84] }, { line: [44, 84, 44, 104] }, { line: [70, 40, 70, 78] }, { hold: [97.2, 62.1, 63.8, 70.9], kd: 0 }, ln(70, 59, 104, 59), ln(104, 59, 104, 104), { rod: [90.4, 104], to: "ha" }, { pad: "ha", r: 2.2 }] }, { joint: "ha", dir: "toward" }, "none"),
  // Seal row: lying face down on a flat bench, arms hanging
  "row-chest-supported-flat": T({ base: { hx: 68, hy: 58, t: -90, th: 90, sh: 90, nofoot: 1 }, A: { ua: 0, fa: 0 }, B: { ua: 105, fa: 0 }, props: [{ line: [40, 66, 104, 66] }, { line: [48, 66, 48, 104] }, { line: [96, 66, 96, 104] }] }, { joint: "ha", dir: "up" }, "bar"),
  // Standing one-arm cable row (split stance)
  "row-cable-standing": T({ base: { t: 8 }, A: { ua: 82, fa: 86 }, B: { ua: -40, fa: 86 }, props: [] }, { joint: "ha", dir: "toward" }, "cable", [116, 62]),
  // Low pulley, wide split stance (shotgun row)
  "row-cable-split": T({ base: { t: 14, th: 20, sh: -5 }, A: { ua: 70, fa: 75 }, B: { ua: -40, fa: 86 }, props: [{ leg2: [34, 104], kd: 90 }] }, { joint: "ha", dir: "toward" }, "cable", [116, 96]),
  // Plank row (renegade): straight body from the feet, hands on dumbbells under the shoulders, one arm rows
  "row-plank": T({ base: { anchor: 1, ax: 100, th: 62, sh: 62, t: -62 }, A: { ua: 0, fa: 0 }, B: { ua: 135, fa: 0 }, props: [{ arm2: [0, 0] }] }, { joint: "ha", dir: "up" }, "db"),
  "row-chest-supported": T({ base: { hx: 44, hy: 57, t: 45, th: 10, sh: -6 }, A: { ua: 5, fa: 5 }, B: { ua: -60, fa: 15 }, props: [{ line: [54, 61, 76, 39] }, { line: [58, 61, 58, 104] }] }, { joint: "ha", dir: "up" }, "db"),
  // Chest-supported T-bar row (plate loaded): the bar runs from a floor pivot to the handles
  "row-tbar-chest": T({ base: { hx: 44, hy: 57, t: 45, th: 10, sh: -6 }, A: { ua: 5, fa: 5 }, B: { ua: -80, fa: 67 }, props: [{ line: [54, 61, 76, 39] }, { line: [58, 61, 58, 104] }, { rod: [6, 104], to: "ha" }, { pad: "ha", r: 2.4 }] }, { joint: "ha", dir: "up" }, "none"),
  // Straight body from the heels (fixed on the floor) to the head; hands stay on the bar (seen end-on)
  "row-inverted": T({ base: { anchor: 1, ax: 102 }, A: { th: 76, sh: 76, t: -76 }, B: { th: 58, sh: 58, t: -58 }, props: [{ line: [36, 40, 36, 104] }, { hold: [36, 48], kd: 0 }] }, { joint: "sh", dir: "up" }, "bar"),
  // With straps: the strap from the hands up to its anchor
  "row-inverted-straps": T({ base: { anchor: 1, ax: 102 }, A: { th: 76, sh: 76, t: -76 }, B: { th: 58, sh: 58, t: -58 }, props: [{ line: [30, -20, 30, 104] }, { line: [24, -20, 36, -20] }, { hold: [36, 48], kd: 0 }, { cable: [30, -20], to: "ha" }] }, { joint: "sh", dir: "up" }, "none"),
  // ── Back: lower back and hinges ──
  // A small knee bend held all rep; hips go back, the load stays close to the legs over mid-foot
  hinge: T({ base: { anchor: 1, ax: 60 }, A: { th: 12, sh: -4, t: 0, ua: 0, fa: 0 }, B: { th: 22, sh: 2, t: 75, ua: -25, fa: -25 }, props: [] }, { joint: "ha", dir: "down" }, "bar"),
  // Smith stiff-legged deadlift: the bar goes straight down in the rail
  "hinge-smith": T({ base: { anchor: 1, ax: 60 }, A: { th: 12, sh: -4, t: 0, ua: 0, fa: 0 }, B: { th: 22, sh: 2, t: 75, ua: -25, fa: -25 }, props: [{ hold: [70, 60, 70, 96], straight: 1 }, ln(70, -18, 70, 104)] }, { joint: "ha", dir: "down" }, "bar"),
  deadlift: T({ base: { anchor: 1, ax: 60 }, A: { th: 62, sh: -28, t: 58, ua: 0, fa: 0 }, B: { th: 0, sh: 0, t: 0, ua: 0, fa: 0 }, props: [] }, { joint: "ha", dir: "up" }, "bar"),
  // Trap bar deadlift: the hex frame and its plates at the hands
  "deadlift-trap-bar": T({ base: { anchor: 1, ax: 60 }, A: { th: 62, sh: -28, t: 58, ua: 0, fa: 0 }, B: { th: 0, sh: 0, t: 0, ua: 0, fa: 0 }, props: [{ perp: "ha", ang: 90, len: 28 }, { pad: "ha", r: 9 }] }, { joint: "ha", dir: "up" }, "none"),
  // Lever deadlift (plate loaded): handles on a lever from the front pivot
  "deadlift-lever": T({ base: { anchor: 1, ax: 60 }, A: { th: 62, sh: -28, t: 58, ua: 0, fa: 0 }, B: { th: 0, sh: 0, t: 0, ua: 0, fa: 0 }, props: [ln(95.1, 61.5, 95.1, 104), { rod: [95.1, 61.5], to: "ha" }, { pad: "ha", r: 2.4 }] }, { joint: "ha", dir: "up" }, "none"),
  shrug: { ...T({ v: "f", base: { ua: 4, fa: 4 }, A: { shr: 0 }, B: { shr: 7 }, props: [] }, { joint: "haR", dir: "up" }, "bar", [60, 104]), post: false },
  // Smith shrug: the bar runs in the rails
  "shrug-smith": T({ v: "f", base: { ua: 4, fa: 4 }, A: { shr: 0 }, B: { shr: 7 }, props: [...uprightsF(42, 78)] }, { joint: "haR", dir: "up" }, "bar"),
  // Shrug in a standing calf machine: shoulders under the pads
  "shrug-calf-machine": T({ v: "f", base: { ua: 4, fa: 4 }, A: { shr: 0 }, B: { shr: 7 }, props: [...uprightsF(12, 108), { rod: [108, 19.5], to: "shR" }, { rod: [12, 19.5], to: "shL" }, { pad: "shR", r: 3, dy: -3 }, { pad: "shL", r: 3, dy: -3 }] }, { joint: "haR", dir: "up" }, "none"),
  // ── Biceps ──
  "curl-standing": T({ base: { ua: 0 }, A: { fa: 0 }, B: { fa: 145 }, props: [] }, { joint: "ha", dir: "up" }, "db", [84, 100]),
  "curl-hammer": T({ base: { ua: 0 }, A: { fa: 0 }, B: { fa: 145 }, props: [] }, { joint: "ha", dir: "up" }, "db", [84, 100]),
  "curl-cable-standing": T({ base: { ua: 0, t: -4 }, A: { fa: 10 }, B: { fa: 145 }, props: [] }, { joint: "ha", dir: "up" }, "cable", [84, 100]),
  "curl-incline": { ...T({ base: { hx: 52, hy: 80, t: -45, th: 88, sh: 0, ua: -5 }, A: { fa: -5 }, B: { fa: 140 }, props: [{ line: [49, 85, 25, 61] }, { line: [48, 84, 70, 85] }, { line: [58, 85, 58, 104] }] }, { joint: "ha", dir: "up" }, "db", [34, 104]) },
  "curl-bayesian": T({ base: { t: 6, ua: -28, th: 14, sh: -6 }, A: { fa: -28 }, B: { fa: 115 }, props: [{ leg2: [46, 104], kd: 90 }] }, { joint: "ha", dir: "up" }, "cable", [16, 84]),
  // Upper arm flat on the pad (pad top at the armpit), sitting on the seat
  "curl-preacher": T({ base: { hx: 45, hy: 78, t: 12, th: 88, sh: 0, ua: 45 }, A: { fa: 60 }, B: { fa: 165 }, props: [{ line: [50, 47, 70, 67] }, { line: [66, 67, 66, 104] }, ln(34, 82, 56, 82), ln(45, 82, 45, 104)] }, { joint: "ha", dir: "up" }, "db", [100, 100]),
  // Preacher curl machine: a handle on the lever
  "curl-preacher-machine": T({ base: { hx: 45, hy: 78, t: 12, th: 88, sh: 0, ua: 45 }, A: { fa: 60 }, B: { fa: 165 }, props: [{ line: [54, 53, 70, 68] }, { line: [66, 68, 66, 104] }, { pad: "ha", r: 2.4 }] }, { joint: "ha", dir: "up" }, "none"),
  "curl-spider": T({ base: { hx: 44, hy: 58, t: 48, th: 20, sh: -10, ua: 0 }, A: { fa: 0 }, B: { fa: 140 }, props: [{ line: [52, 62, 74, 38] }, { line: [56, 62, 56, 104] }] }, { joint: "ha", dir: "up" }, "db", [94, 100]),
  "curl-concentration": T({ base: { hx: 44, hy: 78, t: 38, th: 88, sh: 0, ua: 14 }, A: { fa: 14 }, B: { fa: 150 }, props: [{ line: [30, 82, 52, 82] }, { line: [40, 82, 40, 104] }] }, { joint: "ha", dir: "up" }, "db"),
  // Lying, head toward a high pulley, arms pointing up; curls the bar toward the forehead
  "curl-lying-high-pulley": T({ base: { hx: 70, hy: 82, t: -90, th: 90, sh: 90, nofoot: 1, ua: 180 }, A: { fa: 200 }, B: { fa: 300 }, props: [ln(18, 86, 96, 86), ln(26, 86, 26, 104), ln(88, 86, 88, 104)] }, { joint: "ha", dir: "toward" }, "cable", [8, -10]),
  // Lying on a flat bench, arms hanging toward the floor (lying supine curl)
  "curl-incline-flat": T({ base: { hx: 74, hy: 61, t: -90, th: 40, sh: 0, ua: 0 }, A: { fa: 0 }, B: { fa: -140 }, props: [{ line: [44, 67, 78, 67] }, { line: [50, 67, 50, 104] }, { line: [72, 67, 72, 104] }] }, { joint: "ha", dir: "up" }, "db"),
  "curl-lying-cable": T({ base: { hx: 64, hy: 98, t: 90, th: -90, sh: -90, nofoot: 1, ua: -90 }, A: { fa: -95 }, B: { fa: -215 }, props: [] }, { joint: "ha", dir: "away" }, "cable", [4, 88]),
  "curl-overhead-cable": T({ base: { ua: 88 }, A: { fa: 88 }, B: { fa: 190 }, props: [] }, { joint: "ha", dir: "up" }, "cable", [116, 20]),
  "curl-drag": T({ base: {}, A: { ua: 0, fa: 0 }, B: { ua: -48, fa: 120 }, props: [] }, { joint: "ha", dir: "up" }, "bar", [84, 100]),

  // ── Shoulders and traps ──
  "press-overhead": T({ v: "f", base: { hy: 66, lf: 0.45, la: 12, sa: 4 }, A: { ua: 60, fa: 170 }, B: { ua: 160, fa: 175 }, props: [...backPadF(14, 68), { line: [44, 68, 76, 68] }, { db: "haR" }, { db: "haL" }] }, { joint: "haR", dir: "up" }, "none"),
  // Machine shoulder press (front view, seated): back pad behind, the handles on lever arms that pivot at the top of
  // the side uprights; the hands follow the handles' path
  "press-overhead-machine": T({ v: "f", base: { ...SEAT_F }, A: { ua: 60, fa: 170 }, B: { ua: 160, fa: 175 }, props: [...seatF, ...backPadF(12), ...uprightsF(12.7, 107.3),
    { hold: [86, 35, 79.4, 3.3], kd: 90 }, { hold: [34, 35, 40.6, 3.3], arm: "L", kd: 270 }, { rod: [107.3, -1.1], to: "haR" }, { rod: [12.7, -1.1], to: "haL" }] }, { joint: "haR", dir: "up" }, "none"),
  // Smith shoulder press: the bar runs in the two rails
  "press-overhead-smith": T({ v: "f", base: { ...SEAT_F }, A: { ua: 60, fa: 170 }, B: { ua: 160, fa: 175 }, props: [...seatF, ...uprightsF(20, 100)] }, { joint: "haR", dir: "up" }, "bar"),
  // Cable shoulder presses: a low pulley on each side
  "press-overhead-cable": T({ v: "f", base: { ...SEAT_F }, A: { ua: 60, fa: 170 }, B: { ua: 160, fa: 175 }, props: [...seatF, tower(6), tower(114), { cable: [6, 100], to: "haL" }, { cable: [114, 100], to: "haR" }] }, { joint: "haR", dir: "up" }, "none"),
  "press-overhead-cable-standing": T({ v: "f", base: {}, A: { ua: 60, fa: 170 }, B: { ua: 160, fa: 175 }, props: [tower(6), tower(114), { cable: [6, 100], to: "haL" }, { cable: [114, 100], to: "haR" }] }, { joint: "haR", dir: "up" }, "none"),
  "press-overhead-standing": T({ v: "f", base: {}, A: { ua: 60, fa: 170 }, B: { ua: 160, fa: 175 }, props: [] }, { joint: "haR", dir: "up" }, "bar"),
  "lateral-raise": T({ v: "f", base: {}, A: { ua: 8, fa: 8 }, B: { ua: 88, fa: 90 }, props: [{ db: "haR" }, { db: "haL" }] }, { joint: "haR", dir: "up" }, "none"),
  // Super ROM: out to the sides and on up until the hands meet overhead
  "lateral-raise-overhead": T({ v: "f", base: {}, A: { ua: 8, fa: 8 }, B: { ua: 175, fa: 205 }, props: [{ db: "haR" }, { db: "haL" }] }, { joint: "haR", dir: "up" }, "none"),
  "lateral-raise-full": T({ v: "f", base: {}, A: { ua: 8, fa: 8 }, B: { ua: 165, fa: 165 }, props: [{ db: "haR" }, { db: "haL" }] }, { joint: "haR", dir: "up" }, "none"),
  "lateral-raise-cable": T({ v: "f", base: { L: { ua: 45, fa: 45 }, cx: 60 }, A: { ua: -30, fa: -32 }, B: { ua: 90, fa: 92 }, props: [{ line: [22, -14, 22, 104] }, { line: [16, 104, 30, 104] }, { cable: [22, 96], to: "haR" }] }, { joint: "haR", dir: "up" }, "none"),
  "lateral-raise-lean-away": T({ v: "f", base: { cx: 36, la: 0, sa: 0, hw: 1.5, rot: 20, L: { ua: 22, fa: 22 } }, A: { ua: -10, fa: -10 }, B: { ua: 98, fa: 98 }, props: [{ line: [28, -14, 28, 104] }, { line: [22, 104, 36, 104] }, { cable: [28, 96], to: "haR" }] }, { joint: "haR", dir: "up" }, "none"),
  // Cable version: low pulley behind, facing away, the cable running back between the legs
  "front-raise": { ...T({ base: { ua: 0 }, A: { ua: 0, fa: 0 }, B: { ua: 95, fa: 95 }, props: [] }, { joint: "ha", dir: "up" }, "db", [34, 102]) },
  // Plate held at 3 and 9 o'clock, raised from the waist to eye height
  "front-raise-plate": T({ base: {}, A: { ua: 10, fa: 10 }, B: { ua: 110, fa: 110 }, props: [{ perp: "ha", ang: 0, len: 12 }] }, { joint: "ha", dir: "up" }, "none"),
  "upright-row": { ...T({ v: "f", base: {}, A: { ua: 6, fa: 6, al: 1 }, B: { ua: 100, fa: -35, al: 0.8 }, props: [] }, { joint: "haR", dir: "up" }, "bar", [60, 104]), post: false },
  // Smith upright row: the bar runs in the rails
  "upright-row-smith": T({ v: "f", base: {}, A: { ua: 6, fa: 6, al: 1 }, B: { ua: 100, fa: -35, al: 0.8 }, props: [...uprightsF(42, 78)] }, { joint: "haR", dir: "up" }, "bar"),
  "reverse-fly-machine": T({ v: "f", base: { ...SEAT_F, ua: 90, fa: 90 }, A: { al: 0.2, fl: 0.2 }, B: { al: 1, fl: 1 }, props: [...seatF, ...flyMachineF()] }, { joint: "haR", dir: "away" }, "none"),
  // Sitting sideways on the reverse pec deck, one arm: from across the chest out to the side (machine column on the left)
  "reverse-fly-machine-single": T({ v: "f", base: { ...SEAT_F, L: { ua: 4, fa: 4 }, ua: 90, fa: 90 }, A: { al: -0.55, fl: -0.55 }, B: { al: 1, fl: 1 }, props: [...seatF, ...flyMachineF(["R"])] }, { joint: "haR", dir: "away" }, "none"),
  // Both arms, cables crossed (each hand holds the far pulley's handle): arms cross in front, then open out wide
  "reverse-fly-cable-both": T({ v: "f", base: {}, A: { ua: 105, fa: 105, al: -0.6, fl: -0.6 }, B: { ua: 90, fa: 90, al: 1, fl: 1 }, props: [tower(12), tower(108), { cable: [12, 24], to: "haR" }, { cable: [108, 24], to: "haL" }] }, { joint: "haR", dir: "away" }, "none"),
  "reverse-fly-cable": T({ v: "f", base: { L: { ua: 4, fa: 4 }, ua: 90, fa: 90 }, A: { al: -0.55, fl: -0.55 }, B: { al: 1, fl: 1 }, props: [tower(12), { cable: [12, 24], to: "haR" }] }, { joint: "haR", dir: "away" }, "none"),
  "reverse-fly-bent": { ...T({ base: { hx: 46, hy: 58, t: 70, th: 14, sh: -8 }, A: { ua: 0, fa: 0 }, B: { ua: -80, fa: -80 }, props: [] }, { joint: "ha", dir: "up" }, "db", [80, 104]) },
  "face-pull": T({ base: { hx: 48, th: 4, sh: -3 }, A: { t: 0, ua: 95, fa: 95, al: 1, fl: 1 }, B: { t: 0, ua: 92, al: 0.3, fa: 168, fl: 0.75 }, props: [{ line: [110, -16, 110, 104] }, { line: [100, 104, 116, 104] }, { line: [104, -16, 110, -16] }, { cable: [110, 16], to: "ha" }] }, { joint: "ha", dir: "toward" }, "none"),
  "kelso-shrug": T({ base: { hx: 46, hy: 59, t: 42, th: 10, sh: -6, ua: 35, fa: 35 }, A: { sb: 0, tq: 0 }, B: { sb: -4, tq: 1 }, props: [{ line: [56, 63, 78, 41] }, { trap: true }] }, { joint: "ha", dir: "toward" }, "db"),
  "y-raise": T({ v: "f", base: { L: { ua: 4, fa: 4 } }, A: { ua: 15, fa: 15 }, B: { ua: 155, fa: 155 }, props: [tower(114), { cable: [114, 104], to: "haR" }] }, { joint: "haR", dir: "up" }, "none"),
  // One arm, cable across the body (One-arm Cable Y-Raise, Dec 10 2026): the tower on the far side
  "y-raise-cross": T({ v: "f", base: { L: { ua: 4, fa: 4 } }, A: { ua: -20, fa: -20 }, B: { ua: 155, fa: 155 }, props: [tower(6), { cable: [6, 104], to: "haR" }] }, { joint: "haR", dir: "up" }, "none"),
  // Both arms, cables crossed (Cable Y-Raise, Dec 10 2026): a tower each side, each cable to the opposite hand
  "y-raise-both": T({ v: "f", base: {}, A: { ua: -20, fa: -20 }, B: { ua: 155, fa: 155 }, props: [tower(6), tower(114), { cable: [6, 104], to: "haR" }, { cable: [114, 104], to: "haL" }] }, { joint: "haR", dir: "up" }, "none"),
  // Lateral shrug: the arms lift out a little with the shrug
  "shrug-db-lateral": T({ v: "f", base: {}, A: { ua: 6, fa: 6, shr: 0 }, B: { ua: 22, fa: 22, shr: 7 }, props: [{ db: "haR" }, { db: "haL" }] }, { joint: "haR", dir: "up" }, "none"),
  "shrug-db": T({ v: "f", base: {}, A: { ua: 6, fa: 6, shr: 0 }, B: { ua: 6, fa: 6, shr: 7 }, props: [{ db: "haR" }, { db: "haL" }] }, { joint: "haR", dir: "up" }, "none"),
  // Trap bar shrug: the hex bar in both hands
  "shrug-trap-bar": T({ v: "f", base: {}, A: { ua: 6, fa: 6, shr: 0 }, B: { ua: 6, fa: 6, shr: 7 }, props: [{ hex: 1 }] }, { joint: "haR", dir: "up" }, "none"),
  // Lever shrug machine: handles on lever arms from the side uprights
  "shrug-machine": T({ v: "f", base: {}, A: { ua: 6, fa: 6, shr: 0 }, B: { ua: 6, fa: 6, shr: 7 }, props: [...gripsF, ...uprightsF(12, 108), { rod: [108, 57.3], to: "haR" }, { rod: [12, 57.3], to: "haL" }] }, { joint: "haR", dir: "up" }, "none"),
  // ── Chest ──
  // Bottom: the bar touches at the nipple line (a little toward the hips), not over the shoulder
  "press-flat": T({ base: { hx: 70, hy: 72, t: -90, th: 70, sh: 0, ua: 180, fa: 180 }, A: { al: 1 }, B: { al: -0.35, fa: 155 }, props: [{ line: [28, 80, 82, 80] }, { line: [44, 80, 44, 104] }] }, { joint: "ha", dir: "down" }, "bar"),
  // Smith bench press: the bar runs in the rail
  // JM press: the forearms fold back so the bar ends above the chin
  "press-jm": T({ base: { hx: 70, hy: 72, t: -90, th: 70, sh: 0, ua: 180, fa: 180 }, A: { al: 1 }, B: { al: -0.35, fa: 210 }, props: [{ line: [28, 80, 82, 80] }, { line: [44, 80, 44, 104] }] }, { joint: "ha", dir: "down" }, "bar"),
  "press-flat-smith": T({ base: { hx: 70, hy: 72, t: -90, th: 70, sh: 0, ua: 180, fa: 180 }, A: { al: 1 }, B: { al: -0.35 }, props: [{ line: [28, 80, 82, 80] }, { line: [44, 80, 44, 104] }, ln(40, -18, 40, 104)] }, { joint: "ha", dir: "down" }, "bar"),
  // Top: arms straight up over the shoulders; bottom: the bar at the upper chest
  "press-incline": T({ base: { hx: 66, hy: 80, t: -55, th: 88, sh: 0, ua: 170, fa: 170 }, A: { al: 1 }, B: { al: -0.35, fa: 135 }, props: [{ line: [64, 86, 34, 64] }, { line: [62, 84, 82, 84] }, { line: [66, 86, 66, 104] }] }, { joint: "ha", dir: "down" }, "bar"),
  // Smith incline press: the bar goes straight up and down in the rail
  "press-incline-smith": T({ base: { hx: 66, hy: 80, t: -55, th: 88, sh: 0, ua: 150, fa: 150 }, A: { al: 1 }, B: { al: -0.35 }, props: [{ line: [64, 86, 34, 64] }, { line: [62, 84, 82, 84] }, { line: [66, 86, 66, 104] }, { hold: [46, 24, 46, 56], kd: 300 }, ln(50, -18, 50, 104)] }, { joint: "ha", dir: "down" }, "bar"),
  "press-decline": T({ base: { hx: 50, hy: 61, t: -110, th: 60, sh: 0, ua: 185, fa: 185 }, A: { al: 1 }, B: { al: -0.35, fa: 160 }, props: [{ line: [16, 80, 62, 66] }, { line: [36, 74, 36, 104] }, { pad: "an", noPlate: 1 }] }, { joint: "ha", dir: "down" }, "bar"),
  // Smith decline press: the bar runs in the rail
  "press-decline-smith": T({ base: { hx: 50, hy: 61, t: -110, th: 60, sh: 0, ua: 185, fa: 185 }, A: { al: 1 }, B: { al: -0.35 }, props: [{ line: [16, 80, 62, 66] }, { line: [36, 74, 36, 104] }, { pad: "an", noPlate: 1 }, ln(21, -18, 21, 104)] }, { joint: "ha", dir: "down" }, "bar"),
  "press-machine-seated": T({ base: { hx: 48, hy: 80, t: 0, th: 88, sh: 0 }, A: { ua: -50, fa: 92 }, B: { ua: 90, fa: 90 }, props: [{ line: [36, 84, 60, 84] }, { line: [48, 84, 48, 104] }, { line: [44, 82, 44, 40] }] }, { joint: "ha", dir: "away" }, "none", [12, 46]),
  // Machine chest press (side view): seat, back pad, a column behind and a beam over the head to the lever's pivot;
  // the hands follow the handles from beside the chest straight forward
  "press-chest-machine": T({ base: { hx: 48, hy: 80, t: 0, th: 88, sh: 0 }, A: { ua: -50, fa: 92 }, B: { ua: 90, fa: 90 }, props: [ln(36, 84, 60, 84), ln(48, 84, 48, 104), ln(44, 82, 44, 40, 3), ln(36, -14, 36, 104), ln(36, -14, 67.1, -14),
    { hold: [62, 52, 84, 50], kd: 300 }, { rod: [67.1, -14], to: "ha" }, { pad: "ha", r: 2.2 }] }, { joint: "ha", dir: "away" }, "none"),
  fly: T({ v: "f", base: {}, A: { ua: 92, fa: 92 }, B: { ua: 35, fa: -15 }, props: [{ db: "haR" }, { db: "haL" }] }, { joint: "haR", dir: "toward" }, "none"),
  // Two high pulleys: hands meet low in front at the midline, elbows soft
  "fly-cable": T({ v: "f", base: {}, A: { ua: 120, fa: 115 }, B: { ua: -5, fa: -30 }, props: [tower(112), tower(8), { cable: [112, -12], to: "haR" }, { cable: [8, -12], to: "haL" }] }, { joint: "haR", dir: "toward" }, "none"),
  pushup: T({ base: { anchor: 1, ax: 102 }, A: { th: 60, sh: 60, t: -60 }, B: { th: 83, sh: 83, t: -83 }, props: [{ hold: [32, 103], kd: 135 }] }, { joint: "sh", dir: "down" }, "none"),
  "dip-machine": T({ base: { hx: 50, hy: 78, t: 0, th: 88, sh: 0 }, A: { ua: -55, fa: 28 }, B: { ua: -3, fa: 3 }, props: [{ line: [38, 81, 64, 81] }, { db: "ha" }, ln(46, 80, 46, 42, 3), ln(21.9, 40, 21.9, 104), { rod: [21.9, 94.5], to: "ha" }] }, { joint: "ha", dir: "down" }, "none"),
  // Upright (triceps) dip, down until the upper arms are level; knees bent
  dip: T({ base: { th: 20, sh: -80 }, A: { hy: 48, t: 6 }, B: { hy: 66, t: 10 }, props: [{ line: [44, 52, 82, 52] }, { line: [82, 52, 82, 104] }, { hold: [64, 52], kd: 270 }] }, { joint: "sh", dir: "down" }, "none"),
  // Chest dip: leaning forward all the way, down until the shoulders are about level with the elbows
  "dip-chest": T({ base: { th: 20, sh: -80 }, A: { hy: 48, t: 22 }, B: { hy: 66, t: 28 }, props: [{ line: [44, 52, 82, 52] }, { line: [82, 52, 82, 104] }, { hold: [64, 52], kd: 270 }] }, { joint: "sh", dir: "down" }, "none"),
  // ── Triceps ──
  pushdown: T({ base: { hx: 55, hy: 57, t: 12, th: 4, sh: -2, ua: -5 }, A: { fa: 115 }, B: { fa: 2 }, props: [] }, { joint: "ha", dir: "down" }, "cable", [84, -22]),
  "overhead-extension-cable": T({ base: { hx: 52, hy: 57, t: 22, th: 8, sh: -4, ua: 155 }, A: { fa: 305 }, B: { fa: 155 }, props: [] }, { joint: "ha", dir: "up" }, "cable", [4, 100]),
  "overhead-extension-db": T({ base: { hx: 50, hy: 80, t: 0, th: 88, sh: 0, ua: 172 }, A: { fa: 330 }, B: { fa: 172 }, props: [{ line: [38, 84, 62, 84] }, { line: [50, 84, 50, 104] }, ln(46, 82, 46, 44, 3)] }, { joint: "ha", dir: "up" }, "db"),
  skullcrusher: T({ base: { hx: 70, hy: 72, t: -90, th: 70, sh: 0, ua: 195 }, A: { fa: 195 }, B: { fa: 320 }, props: [{ line: [28, 80, 82, 80] }, { line: [44, 80, 44, 104] }] }, { joint: "ha", dir: "down" }, "bar", [6, 96]),
  // Behind the head: upper arms angled back, the bar goes past the top of the head
  "skullcrusher-behind": T({ base: { hx: 74, hy: 72, t: -90, th: 70, sh: 0, ua: 215 }, A: { fa: 215 }, B: { fa: 335 }, props: [{ line: [32, 80, 86, 80] }, { line: [48, 80, 48, 104] }] }, { joint: "ha", dir: "down" }, "bar", [6, 96]),
  "skullcrusher-incline": T({ base: { hx: 58, hy: 78, t: -55, th: 80, sh: 0, ua: 200 }, A: { fa: 200 }, B: { fa: 350 }, props: [{ line: [56, 84, 26, 64] }, { line: [52, 82, 72, 82] }] }, { joint: "ha", dir: "down" }, "bar"),
  "kickback-standing": { ...T({ base: { hx: 66, hy: 58, t: -12, th: 12, sh: 12, ua: -15 }, A: { fa: 80 }, B: { fa: -15 }, props: [{ line: [94, -14, 94, 104] }, { arm2: [106, 106] }] }, { joint: "ha", dir: "toward" }, "cable", [94, -8]), post: false },
  "kickback-bent": T({ base: { hx: 46, hy: 58, t: 60, th: 14, sh: -8, ua: -80 }, A: { fa: 0 }, B: { fa: -80 }, props: [] }, { joint: "ha", dir: "toward" }, "db", [100, 100]),
  // ── Quads ──
  squat: T({ base: { anchor: 1, ax: 60, ua: -25, fa: 150 }, A: { th: 0, sh: 0, t: 8 }, B: { th: 95, sh: -32, t: 40 }, props: [{ pad: "sh", r: 3 }] }, { joint: "hip", dir: "down" }, "none"),
  "squat-smith": T({ base: { anchor: 1, ax: 60, ua: -25, fa: 150 }, A: { th: 0, sh: 0, t: 8 }, B: { th: 95, sh: -32, t: 40 }, props: [{ line: [67, -18, 67, 104] }, { pad: "sh", r: 3 }] }, { joint: "hip", dir: "down" }, "none"),
  // Front rack: elbows high and forward, hands at the front of the shoulders
  // Box squat: sits back onto a box at the bottom
  "squat-box": T({ base: { anchor: 1, ax: 60, ua: -25, fa: 150 }, A: { th: 0, sh: 0, t: 8 }, B: { th: 95, sh: -32, t: 40 }, props: [{ pad: "sh", r: 3 }, ln(32, 90, 50, 90, 3), ln(34, 90, 34, 104), ln(48, 90, 48, 104)] }, { joint: "hip", dir: "down" }, "none"),
  // Safety squat bar: the bar on the back, hands forward on its handles in front of the chest
  "squat-ssb": T({ base: { anchor: 1, ax: 60, ua: 60, fa: 165 }, A: { th: 0, sh: 0, t: 8 }, B: { th: 95, sh: -32, t: 40 }, props: [{ pad: "sh", r: 3 }] }, { joint: "hip", dir: "down" }, "none"),
  "squat-front": T({ base: { anchor: 1, ax: 60, ua: 80, fa: 250 }, A: { th: 0, sh: 0, t: 4 }, B: { th: 95, sh: -36, t: 22 }, props: [] }, { joint: "hip", dir: "down" }, "db"),
  // Bodyweight squat: arms reach forward as a counterbalance
  "squat-bw": T({ base: { anchor: 1, ax: 60, ua: 90, fa: 90 }, A: { th: 0, sh: 0, t: 4 }, B: { th: 95, sh: -36, t: 22 }, props: [] }, { joint: "hip", dir: "down" }, "none"),
  // Zercher: the bar in the crook of the elbows, hands together in front of the chest
  "squat-zercher": { ...T({ base: { anchor: 1, ax: 60, ua: 15, fa: 160 }, A: { th: 0, sh: 0, t: 4 }, B: { th: 95, sh: -36, t: 22 }, props: [] }, { joint: "hip", dir: "down" }, "bar"), barAt: "el" },
  // Hack squat (plate machine): back on a sled that slides down 45° rails, shoulders under the pads, feet on an
  // angled platform at the bottom of the rails; the hips travel straight down the rails
  "hack-squat": T({ base: { t: -45, ua: 60, fa: 223 }, A: { hx: 48.4, hy: 46 }, B: { hx: 64.4, hy: 62.1 }, props: [{ foot: [84, 76], kd: 135, toe: 110 },
    ln(12, 25.2, 66, 79.2), ln(12, 25.2, 12, 104), ln(66, 79.2, 66, 104), ln(66, 79.2, 82.6, 78.1), ln(82.6, 78.1, 94.8, 73.7, 3), ln(90, 75.6, 90, 104),
    { along: ["hip", "sh"], off: 3, ext: [6, 2] }, { along: ["hip", "sh"], off: 7.3, ext: [-37, 18] }, { pad: "sh", dx: 2.1, dy: -2.1, r: 3 }] }, { joint: "hip", dir: "down" }, "none"),
  // Pendulum squat (Leo, Dec 22 2026: not the hack squat's sled): shoulders under the pads of a long lever that swings
  // from a pivot on the frame behind; the back pad rides with the torso. Pivot placed so the lever keeps its length.
  "pendulum-squat": T({ base: { anchor: 1, ax: 60, ua: -25, fa: 150 }, A: { th: 0, sh: 0, t: 6 }, B: { th: 100, sh: -38, t: 22 }, props: [{ line: [14, 40.9, 14, 104] }, { line: [6, 104, 22, 104] }, { rod: [14, 40.9], to: "sh" }, { along: ["hip", "sh"], off: 3, ext: [-2, 2] }, { pad: "sh", r: 3 }] }, { joint: "hip", dir: "down" }, "none"),
  "leg-press": T({ base: { hx: 40, hy: 80, t: -45, ua: 20, fa: 40 }, A: { th: 125, sh: 128 }, B: { th: 168, sh: 78 }, props: [ln(42.5, 86, 12, 55.5, 3), ln(42, 86, 42, 104), { pad: "ha", r: 2.2 },
    ln(57.4, 72.5, 93.2, 40.5), ln(93.2, 40.5, 93.2, 104), ln(57.4, 72.5, 57.4, 104), { foot: [72.8, 50.7, 59.4, 62.7], kd: 222, toe: 222 }, { along: ["an", "toe"], off: -1.8, ext: [6, 4] }] }, { joint: "an", dir: "toward" }, "none"),
  lunge: { ...T({ base: { anchor: 1, ax: 72 }, A: { th: 39.6, sh: 11.8, t: 2 }, B: { th: 87.4, sh: -4.9, t: 6 }, props: [{ leg2: [30, 100], kd: 0, toe: 120 }] }, { joint: "hip", dir: "down" }, "db"), backBar: true },
  // Smith reverse lunge: bar on the back, running in the rail
  "lunge-smith": T({ base: { anchor: 1, ax: 72, ua: -25, fa: 150 }, A: { th: 39.6, sh: 11.8, t: 2 }, B: { th: 87.4, sh: -4.9, t: 6 }, props: [{ leg2: [30, 100], kd: 0, toe: 120 }, { pad: "sh", r: 3 }, ln(57, -18, 57, 104)] }, { joint: "hip", dir: "down" }, "none"),
  "split-squat": { ...T({ base: { anchor: 1, ax: 74 }, A: { th: 37.5, sh: 3.5, t: 4 }, B: { th: 82.1, sh: -9.4, t: 8 }, props: [{ line: [8, 78, 38, 78] }, { line: [16, 78, 16, 104] }, { line: [32, 78, 32, 104] }, { leg2: [33, 76], kd: 0, toe: 270 }] }, { joint: "hip", dir: "down" }, "db"), backBar: true },
  // Smith split squat: bar on the back, running in the rail
  "split-squat-smith": T({ base: { anchor: 1, ax: 74, ua: -25, fa: 150 }, A: { th: 37.5, sh: 3.5, t: 4 }, B: { th: 82.1, sh: -9.4, t: 8 }, props: [{ line: [8, 78, 38, 78] }, { line: [16, 78, 16, 104] }, { line: [32, 78, 32, 104] }, { leg2: [33, 76], kd: 0, toe: 270 }, { pad: "sh", r: 3 }, ln(63, -18, 63, 104)] }, { joint: "hip", dir: "down" }, "none"),
  "step-up": { ...T({ base: { anchor: 1, ax: 70, ah: 22 }, A: { th: 80, sh: -20, t: 20 }, B: { th: 0, sh: 0, t: 0 }, props: [{ line: [56, 82, 90, 82] }, { line: [56, 82, 56, 104] }, { line: [90, 82, 90, 104] }, { leg2: [40, 104], kd: 0 }] }, { joint: "hip", dir: "up" }, "db"), backBar: true },
  // One leg: the resting leg bent, shin down, behind the working leg
  "leg-extension-single": T({ base: { hx: 45, hy: 72, t: -50, th: 90, ua: 40, fa: 60 }, A: { sh: 0 }, B: { sh: 85 }, props: [{ line: [43, 77, 70, 77] }, { line: [43, 77, 16, 54] }, { line: [56, 77, 56, 104] }, { pad: "an" }, ln(69, 72, 86, 104), { leg2: [68, 95], kd: 90 }] }, { joint: "an", dir: "up" }, "none"),
  "leg-extension": T({ base: { hx: 45, hy: 72, t: -50, th: 90, ua: 40, fa: 60 }, A: { sh: 0 }, B: { sh: 85 }, props: [{ line: [43, 77, 70, 77] }, { line: [43, 77, 16, 54] }, { line: [56, 77, 56, 104] }, { pad: "an" }, ln(69, 72, 86, 104)] }, { joint: "an", dir: "up" }, "none"),
  // ── Hamstrings ──
  "leg-curl-lying": T({ base: { hx: 58, hy: 67, t: 90, th: -90, ua: 10, fa: 80 }, A: { sh: -90 }, B: { sh: -215 }, props: [{ line: [8, 75, 106, 75] }, { line: [30, 75, 30, 104] }, { line: [90, 75, 90, 104] }, { pad: "an" }] }, { joint: "an", dir: "up" }, "none"),
  "leg-curl-seated": T({ base: { hx: 45, hy: 72, t: 15, th: 90, ua: 20, fa: 40 }, A: { sh: 85 }, B: { sh: -15 }, props: [{ line: [36, 75, 66, 75] }, { line: [50, 67, 70, 67] }, { line: [52, 75, 52, 104] }, { pad: "an" }] }, { joint: "an", dir: "toward" }, "none"),
  nordic: T({ base: { sh: -90, nofoot: 1, ua: 20, fa: 120 }, A: { hx: 42, hy: 78, th: 0, t: 0 }, B: { hx: 65.2, hy: 95.8, th: -75, t: 75 }, props: [{ line: [18, 104, 30, 104] }] }, { joint: "sh", dir: "down" }, "none"),
  // Glute-ham raise on a GHD (Leo, Dec 22 2026: the machine, not the floor): knees just behind the round thigh pad,
  // feet against the foot plate under the ankle roller; same motion as the Nordic curl, raised to the machine
  "glute-ham-raise": T({ base: { sh: -90, nofoot: 1, ua: 20, fa: 120 }, A: { hx: 42, hy: 48, th: 0, t: 0 }, B: { hx: 65.2, hy: 65.8, th: -75, t: 75 }, props: [{ pad: "kn", dx: 4, dy: 3.5, r: 4 }, { pad: "an", dy: -3, r: 2.6 }, { line: [14, 62, 14, 80] }, { line: [14, 80, 14, 104] }, { line: [46, 80, 46, 104] }, { line: [14, 88, 46, 88] }, { line: [8, 104, 52, 104] }] }, { joint: "sh", dir: "down" }, "none"),
  "good-morning": T({ base: { anchor: 1, ax: 60, ua: -25, fa: 150 }, A: { th: 12, sh: -4, t: 0 }, B: { th: 22, sh: 2, t: 78 }, props: [{ pad: "sh", r: 3 }] }, { joint: "sh", dir: "down" }, "none"),
  // ── Glutes ──
  // Shoulder blades stay on the bench edge, feet planted; hips low → body level; the load on the hips, hands on it
  "hip-thrust": { ...T({ base: { ua: 45, fa: 110 }, A: { hx: 61.5, hy: 99.9, t: -35 }, B: { hx: 76, hy: 72, t: -90 }, props: [{ line: [22, 74, 44, 74] }, { line: [32, 74, 32, 104] }, { foot: [90, 104], kd: 180, toe: 90 }, { hold: "hip", kd: 0 }] }, { joint: "hip", dir: "up" }, "bar"), barAt: "hip" },
  // Smith hip thrust: the bar on the hips runs in the rail
  "hip-thrust-smith": T({ base: { ua: 45, fa: 110 }, A: { hx: 76, hy: 100, t: -41.5 }, B: { hx: 76, hy: 75, t: -90 }, props: [ln(22, 74, 56, 74), ln(32, 74, 32, 104), { foot: [90, 104], kd: 180, toe: 90 }, { pad: "hip", r: 3, dy: -3 }, ln(79, -18, 79, 104)] }, { joint: "hip", dir: "up" }, "none"),
  // Hip thrust machine: a pad over the hips, belted to the base
  "hip-thrust-machine": T({ base: { ua: 45, fa: 110 }, A: { hx: 61.5, hy: 99.9, t: -35 }, B: { hx: 76, hy: 72, t: -90 }, props: [{ line: [22, 74, 44, 74] }, { line: [32, 74, 32, 104] }, { foot: [90, 104], kd: 180, toe: 90 }, { hold: "hip", kd: 0 }, { pad: "hip", r: 3, dy: -3 }, { cable: [76, 104], to: "hip" }] }, { joint: "hip", dir: "up" }, "none"),
  "glute-bridge": { ...T({ base: { anchor: 1, ax: 88, ua: 88, fa: 88 }, A: { th: 126.7, sh: 27.9, t: -90, hn: 0 }, B: { th: 107.2, sh: 0, t: -107.1, hn: 17.1 }, props: [] }, { joint: "hip", dir: "up" }, "none"), barAt: "hip" },
  // Single leg: the other leg held straight up
  "glute-bridge-single": T({ base: { anchor: 1, ax: 88, ua: 88, fa: 88 }, A: { th: 126.7, sh: 27.9, t: -90, hn: 0 }, B: { th: 107.2, sh: 0, t: -107.1, hn: 17.1 }, props: [{ leg2: [80, 40], kd: 180, toe: 180 }] }, { joint: "hip", dir: "up" }, "none"),
  "hip-abduction": T({ v: "f", base: { hy: 71, lf: 0.4, ua: 20, fa: 20 }, A: { la: 6, sa: 4 }, B: { la: 40, sa: 10 }, props: [ln(42, 73, 78, 73, 3), { pad: "knR" }, { pad: "knL" }, ln(60, 73, 60, 104), ...backPadF(10, 71)] }, { joint: "knR", dir: "away" }, "none"),
  "hip-adduction": T({ v: "f", base: { hy: 71, lf: 0.4, ua: 20, fa: 20 }, A: { la: 40, sa: 10 }, B: { la: 6, sa: 4 }, props: [ln(42, 73, 78, 73, 3), { pad: "knR" }, { pad: "knL" }, ln(60, 73, 60, 104), ...backPadF(10, 71)] }, { joint: "knR", dir: "toward" }, "none"),
  "kickback-glute": { ...T({ base: { hx: 60, hy: 57, t: 22, ua: 30, fa: 30 }, A: { th: 0, sh: 0 }, B: { th: -45, sh: -35 }, props: [{ leg2: [61, 104], kd: 90 }] }, { joint: "an", dir: "toward" }, "cable", [104, 100]), cableTo: "an" },
  // Glute kickback machine: hands on the frame in front, a pad behind the working foot
  "kickback-glute-machine": T({ base: { hx: 60, hy: 57, t: 22, ua: 30, fa: 30 }, A: { th: 45, sh: 10 }, B: { th: -45, sh: -35 }, props: [{ leg2: [61, 104], kd: 90 }, ln(98, 30, 98, 104), ln(91.7, 58.4, 98, 58.4), { pad: "an", r: 2.6, dx: -2.5 }] }, { joint: "an", dir: "toward" }, "none"),
  // ── Calves ──
  "calf-raise-standing": T({ base: { anchor: 1, ax: 60, ua: -25, fa: 150, fh: 6 }, A: { ah: 15 }, B: { ah: 2 }, props: [ln(63, 101, 76, 101, 5), { pad: "sh", r: 3 }] }, { joint: "hip", dir: "down" }, "none"),
  // Smith calf raise: the bar runs in the rail
  "calf-raise-smith": T({ base: { anchor: 1, ax: 60, ua: -25, fa: 150, fh: 6 }, A: { ah: 15 }, B: { ah: 2 }, props: [ln(63, 101, 76, 101, 5), { pad: "sh", r: 3 }, ln(64, -18, 64, 104)] }, { joint: "hip", dir: "down" }, "none"),
  // Standing calf raise machine: shoulder pad on an arm from the column behind
  "calf-raise-machine": T({ base: { anchor: 1, ax: 60, ua: -25, fa: 150, fh: 6 }, A: { ah: 15 }, B: { ah: 2 }, props: [ln(63, 101, 76, 101, 5), { pad: "sh", r: 3 }, ln(34, -10, 34, 104), { rod: [34, 19.5], to: "sh" }] }, { joint: "hip", dir: "down" }, "none"),
  "calf-raise-seated": T({ base: { anchor: 1, ax: 70, sh: 0, t: 0, ua: 20, fa: 60 }, A: { ah: 6, th: 104.5 }, B: { ah: 0, th: 90 }, props: [{ line: [34, 85, 56, 85] }, { line: [44, 85, 44, 104] }, { pad: "kn", r: 3 }] }, { joint: "an", dir: "down" }, "none"),
  // Seated calf machine: the knee pad on a lever from the front column
  "calf-raise-seated-machine": T({ base: { anchor: 1, ax: 70, sh: 0, t: 0, ua: 20, fa: 60 }, A: { ah: 6, th: 104.5 }, B: { ah: 0, th: 90 }, props: [{ line: [34, 85, 56, 85] }, { line: [44, 85, 44, 104] }, { pad: "kn", r: 3 }, ln(94, 72, 94, 104), { rod: [94, 72], to: "kn" }] }, { joint: "an", dir: "down" }, "none"),
  // ── Abs ──
  // The upper back curls (ub) while the lower back stays on the floor; fingertips stay by the head
  crunch: T({ base: { hx: 62, hy: 98, th: 140, sh: 0, ua: 150, fa: 230 }, A: { t: -90, ub: 0 }, B: { t: -88, ub: 50 }, props: [{ hold: "head", kd: 120 }] }, { joint: "sh", dir: "up" }, "none"),
  // Plate held on the chest
  "crunch-weighted": T({ base: { hx: 62, hy: 98, th: 140, sh: 0, ua: 150, fa: 230 }, A: { t: -90, ub: 0 }, B: { t: -88, ub: 50 }, props: [{ hold: "chest", kd: 120 }, { pad: "ha", r: 5 }] }, { joint: "sh", dir: "up" }, "none"),
  // Lower back on a ball, the upper back draped back over it → curled up
  "crunch-ball": T({ base: { hx: 62, hy: 84, th: 98, sh: 0, ua: 150, fa: 230 }, A: { t: -90, ub: -20 }, B: { t: -88, ub: 45 }, props: [{ pad: "hip", dy: 11, r: 10 }, { hold: "head", kd: 120 }] }, { joint: "sh", dir: "up" }, "none"),
  // Thighs straight up, shins forward; shoulders curl up toward the knees
  "crunch-tuck": T({ base: { hx: 62, hy: 98, th: 180, sh: 110, ua: 150, fa: 230 }, A: { t: -90, ub: 0 }, B: { t: -88, ub: 50 }, props: [{ hold: "head", kd: 120 }] }, { joint: "sh", dir: "up" }, "none"),
  // Full sit-up: flat → chest near the knees, arms crossed on the chest
  "sit-up": T({ base: { hx: 62, hy: 98, th: 140, sh: 0, ua: 150, fa: 230 }, A: { t: -90, ub: 0 }, B: { t: 10, ub: 30 }, props: [{ hold: "chest", kd: 120 }] }, { joint: "sh", dir: "up" }, "none"),
  // Sit up and press: bar on the chest lying flat → sitting tall, bar overhead
  "sit-up-press": T({ base: { hx: 62, hy: 98, th: 140, sh: 0 }, A: { t: -90, ub: 0, ua: 80, fa: 202 }, B: { t: -5, ub: 10, ua: 180, fa: 180 }, props: [] }, { joint: "sh", dir: "up" }, "bar"),
  "cable-crunch": { ...T({ base: { hx: 52, hy: 78, th: 0, sh: -90, nofoot: 1, ua: 170, fa: 300 }, A: { t: 10 }, B: { t: 75 }, props: [{ hold: "head", kd: 150 }] }, { joint: "sh", dir: "down" }, "cable", [96, -20]), post: 112 },
  // Hands stay on the bar; at the top the pelvis curls (torso tips back a little)
  "leg-raise-hanging": T({ base: { hx: 60, ua: 180, fa: 180 }, A: { hy: 52, t: 0, th: 0, sh: 0 }, B: { hy: 50, t: -15, th: 110, sh: 110 }, props: [{ line: [44, -21, 76, -21] }, { hold: [60, -19], kd: 90 }] }, { joint: "an", dir: "up" }, "none"),
  // On a bench, legs off the end held just above level → straight up; hands grip the bench behind the head
  "leg-raise-lying": T({ base: { hx: 70, hy: 82, t: -90, ua: 86, fa: 86 }, A: { th: 95, sh: 95 }, B: { th: 175, sh: 175 }, props: [ln(16, 86, 74, 86), ln(44, 86, 44, 104), { hold: [22, 86], kd: 180 }] }, { joint: "an", dir: "up" }, "none"),
  // Kneeling rollout: knees stay put, hands on the wheel on the floor roll out until the body is long and low
  // Rolls out until knees, hips and shoulders are close to one line, body low over the floor
  "ab-wheel": T({ base: { sh: -90, nofoot: 1 }, A: { hx: 25, hy: 78, th: 0, t: 68, ua: 36, fa: 36 }, B: { hx: 46.4, hy: 93.1, th: -63, t: 68, ua: 66, fa: 66 }, props: [{ pad: "ha", r: 9 }] }, { joint: "ha", dir: "away" }, "none"),
  woodchop: T({ v: "f", base: {}, A: {}, B: {}, props: [tower(112), { hold: [84, 18, 50, 54], kd: 90, straight: 1 }, { hold: "haR", arm: "L", kd: 270, straight: 1 }, { cable: [112, -12], to: "haR" }] }, { joint: "haR", dir: "down" }, "none"),
  // The free hand on the hip (with a bar on the back, both hands hold the bar)
  "side-bend": { ...T({ v: "f", base: { L: { ua: 4, fa: 4 }, wb: 1 }, A: { tl: 0, ua: 4, fa: 4 }, B: { tl: 16, ua: 4, fa: 4 }, props: [{ db: "haR" }, { hold: "hipL", arm: "L", kd: -90 }] }, { joint: "haR", dir: "down" }, "none", [84, 104]), cableTo: "haR", backBar: true },
  // ── Forearms and neck ──
  "wrist-curl": T({ base: { hx: 50, hy: 80, t: 20, th: 88, sh: 0, ua: 30 }, A: { fa: 70 }, B: { fa: 100 }, props: [{ line: [38, 84, 62, 84] }, { line: [50, 84, 50, 104] }] }, { joint: "ha", dir: "up" }, "db", [96, 104]),
  "neck-flexion": T({ base: { hx: 74, hy: 81, t: -90, th: 92, sh: 0 }, A: { hn: -10 }, B: { hn: 50 }, props: [{ line: [40, 88, 86, 88] }, { line: [56, 88, 56, 104] }, { hold: "head", kd: 180 }] }, { joint: "head", dir: "up" }, "none"),
  "neck-extension": T({ base: { hx: 44, hy: 81, t: 90, th: -92.4, sh: 0 }, A: { hn: 45 }, B: { hn: -10 }, props: [{ line: [30, 88, 78, 88] }, { line: [62, 88, 62, 104] }, { hold: "head", kd: 180 }] }, { joint: "head", dir: "up" }, "none"),

  // ── Added for the writers' poor fits (phase 2) ──
  "lateral-raise-lean-in": T({ v: "f", base: { cx: 52, la: 0, sa: 0, hw: 1.5, rot: -14, L: { ua: 29, fa: 29 } }, A: { ua: -8, fa: -8 }, B: { ua: 92, fa: 92 }, props: [{ line: [12, -14, 12, 104] }, { line: [6, 104, 18, 104] }] }, { joint: "haR", dir: "up" }, "db"),
  // Side-lying lateral raise (front view turned on its side, on a bench): the top arm from across the belly up to the ceiling
  "lateral-raise-lying": T({ v: "f", base: { rot: -90, cx: 106, lift: 28, la: 3, sa: 2, L: { ua: 178, fa: 178, al: 0.6, fl: 0.6 } }, A: { ua: -50, fa: -40, al: 0.55, fl: 0.55 }, B: { ua: 90, fa: 90, al: 1, fl: 1 }, props: [{ line: [10, 80, 112, 80] }, { line: [18, 80, 18, 104] }, { line: [104, 80, 104, 104] }, { db: "haR" }] }, { joint: "haR", dir: "up" }, "none"),
  // Incline side-lying raise (Leo, Dec 22 2026: on its incline bench, not flat): lying on the side on the inclined back
  // pad, legs along the seat
  "lateral-raise-lying-incline": T({ v: "f", base: { rot: -60, cx: 100, lift: 28, la: 3, sa: 2, L: { ua: 178, fa: 178, al: 0.6, fl: 0.6 } }, A: { ua: -50, fa: -40, al: 0.55, fl: 0.55 }, B: { ua: 90, fa: 90, al: 1, fl: 1 }, props: [{ line: [18, 38, 60, 56] }, { line: [60, 56, 100, 81] }, { line: [60, 56, 60, 104] }, { line: [96, 79, 96, 104] }, { db: "haR" }] }, { joint: "haR", dir: "up" }, "none"),
  "landmine-press": T({ base: { t: 10 }, A: { ua: -20, fa: 160 }, B: { ua: 130, fa: 130 }, props: [{ rod: [110, 104], to: "ha" }] }, { joint: "ha", dir: "up" }, "none"),
  "y-raise-incline": T({ base: { hx: 44, hy: 58, t: 48, th: 20, sh: -10 }, A: { ua: 0, fa: 0 }, B: { ua: 140, fa: 140 }, props: [{ line: [52, 62, 74, 38] }, { line: [56, 62, 56, 104] }] }, { joint: "ha", dir: "up" }, "db"),
  // Arms stay straight; the shoulders pull down away from the ears and the body rises a little; knees bent, feet up
  "pullup-scapular": T({ v: "f", base: { lf: 1, la: 4, sa: 2, sl: 0.5, ua: 172, fa: 172 }, A: { hy: 58, shr: 0 }, B: { hy: 51, shr: -7 }, props: [{ line: [22, -14, 98, -14] }] }, { joint: "head", dir: "up" }, "none"),
  "handstand-pushup": T({ base: { nofoot: 1 }, A: { hx: 60, hy: 32, t: 186.7, th: 150.7, sh: 150.7 }, B: { hx: 58, hy: 52, t: 190, th: 148, sh: 148 }, props: [{ line: [84, -20, 84, 104] }, { hold: [58, 103], kd: 270 }] }, { joint: "sh", dir: "down" }, "none"),
  "overhead-extension-standing": T({ base: { ua: 172 }, A: { fa: 330 }, B: { fa: 172 }, props: [] }, { joint: "ha", dir: "up" }, "db", [16, 100]),
  // Two low pulleys: hands come up and together in front of the face (elbows out)
  "fly-cable-low": T({ v: "f", base: {}, A: { ua: 40, fa: 30 }, B: { ua: 130, fa: 190 }, props: [tower(112), tower(8), { hold: [92.9, 53.9, 62, 14], kd: 90 }, { hold: [27.1, 53.9, 58, 14], arm: "L", kd: -90 }, { cable: [112, 100], to: "haR" }, { cable: [8, 100], to: "haL" }] }, { joint: "haR", dir: "up" }, "none"),
  "press-floor": T({ base: { hx: 70, hy: 98, t: -90, th: 135, sh: 0 }, A: { ua: 180, fa: 180 }, B: { ua: 90, fa: 178 }, props: [] }, { joint: "ha", dir: "down" }, "bar"),
  "pallof-press": T({ base: { t: 0 }, A: { ua: -40, fa: 90 }, B: { ua: 90, fa: 90 }, props: [] }, { joint: "ha", dir: "away" }, "cable", [116, 62]),
  "woodchop-up": T({ v: "f", base: {}, A: {}, B: {}, props: [tower(112), { hold: [66, 56, 36, 18], kd: 90, straight: 1 }, { hold: "haR", arm: "L", kd: 270, straight: 1 }, { cable: [112, 100], to: "haR" }] }, { joint: "haR", dir: "up" }, "none"),
  "leg-lower-lying": T({ base: { hx: 70, hy: 98, t: -90, ua: 180, fa: 180 }, A: { th: 175, sh: 175 }, B: { th: 100, sh: 100 }, props: [] }, { joint: "an", dir: "down" }, "none"),
  "reverse-nordic": T({ base: { sh: -90, nofoot: 1, ua: 20, fa: 120 }, A: { hx: 52, hy: 78, th: 0, t: 0 }, B: { hx: 41.9, hy: 80.2, th: 25, t: -25 }, props: [] }, { joint: "sh", dir: "down" }, "none"),
  // Knees travel forward while knees-hips-shoulders stay one line leaning back; a hand holds the post
  "sissy-squat": T({ base: { anchor: 1, ax: 56, ah: 6, ua: 60, fa: 120 }, A: { th: 0, sh: 0, t: 0 }, B: { th: 60, sh: -40, t: -60 }, props: [{ line: [70, 30, 70, 104] }, { hold: [70, 34], kd: 90 }] }, { joint: "hip", dir: "down" }, "none"),
  "calf-press": T({ base: { hx: 40, hy: 80, t: -45, ua: 20, fa: 40 }, A: { th: 127, sh: 120 }, B: { th: 120, sh: 138 }, props: [ln(42.5, 86, 12, 55.5, 3), ln(42, 86, 42, 104), { pad: "ha", r: 2.2 },
    ln(57.4, 72.5, 93.2, 40.5), ln(93.2, 40.5, 93.2, 104), ln(57.4, 72.5, 57.4, 104), { foot: [74.5, 49.2], kd: 222, toe: [192, 242] }, { perp: "toe", ang: 42, len: 28 }] }, { joint: "toe", dir: "toward" }, "none"),
  "calf-raise-donkey": T({ base: { anchor: 1, ax: 46, t: 80, th: 0, sh: 0, ua: 10, fa: 10 }, A: { ah: 7 }, B: { ah: 0 }, props: [{ line: [84, 70, 104, 70] }, { line: [96, 70, 96, 104] }, { pad: "hip", r: 3, dy: -3 }, ln(20, 40, 20, 104), { rod: [20, 53.5], to: "hip" }] }, { joint: "hip", dir: "down" }, "none"),
  "kickback-quadruped": T({ base: { hx: 50, hy: 80, t: 65, ua: 0, fa: 0, nofoot: 1 }, A: { th: 0, sh: -90 }, B: { th: -100, sh: -190 }, props: [{ leg2: [27, 104], kd: 0, toe: 270 }] }, { joint: "an", dir: "up" }, "none", [4, 100]),
  "hip-abduction-standing": T({ v: "f", base: { laL: 4, saL: 2 }, A: { la: 4, sa: 2 }, B: { la: 26, sa: 6 }, props: [{ line: [16, -14, 16, 104] }, { cable: [16, 100], to: "anR" }] }, { joint: "knR", dir: "away" }, "none"),
  "pull-through": T({ base: { anchor: 1, ax: 60 }, A: { th: 0, sh: 0, t: 0, ua: 0, fa: 0 }, B: { th: 20, sh: -8, t: 75, ua: -48, fa: -48 }, props: [tower(8), { cable: [8, 100], to: "ha" }] }, { joint: "ha", dir: "down" }, "none"),

  // ── Added by the review fixes (phase 2) ──
  // Lean-in cable raise: post and low pulley on the working side, body leaning toward the free hand's post
  "lateral-raise-lean-in-cable": T({ v: "f", base: { cx: 52, la: 0, sa: 0, hw: 1.5, rot: -14, L: { ua: 29, fa: 29 } }, A: { ua: -20, fa: -22 }, B: { ua: 92, fa: 92 }, props: [{ line: [12, -14, 12, 104] }, { line: [6, 104, 18, 104] }, { cable: [12, 96], to: "haR" }] }, { joint: "haR", dir: "up" }, "none"),
  // Lying fly (flat bench): arms up over the chest, then open wide (side view: the arms drop and shorten as they go out)
  "fly-lying": { ...T({ base: { hx: 70, hy: 72, t: -90, th: 70, sh: 0 }, A: { ua: 180, fa: 180, al: 1, fl: 1 }, B: { ua: 190, fa: 205, al: 0.3, fl: 0.45 }, props: [{ line: [28, 80, 82, 80] }, { line: [44, 80, 44, 104] }, { db: "ha" }] }, { joint: "ha", dir: "down" }, "none", [30, 104]) },
  // Standing front raise all the way overhead
  "front-raise-full": T({ base: {}, A: { ua: 0, fa: 0 }, B: { ua: 170, fa: 170 }, props: [] }, { joint: "ha", dir: "up" }, "db", [86, 100]),
  // Chest on an incline bench, arms hanging, raised out to the sides (drawn like reverse-fly-bent)
  "reverse-fly-prone": T({ base: { hx: 44, hy: 58, t: 48, th: 20, sh: -10 }, A: { ua: 0, fa: 0, al: 1, fl: 1 }, B: { ua: -80, fa: -80, al: 0.7, fl: 0.7 }, props: [{ line: [52, 62, 74, 38] }, { line: [56, 62, 56, 104] }] }, { joint: "ha", dir: "up" }, "db"),
  // Face down on a flat bench (variant for bench: "flat")
  "reverse-fly-prone-flat": T({ base: { hx: 68, hy: 58, t: -90, th: 90, sh: 90, nofoot: 1 }, A: { ua: 0, fa: 0, al: 1, fl: 1 }, B: { ua: -20, fa: -20, al: 0.25, fl: 0.25 }, props: [{ line: [40, 66, 104, 66] }, { line: [48, 66, 48, 104] }, { line: [96, 66, 96, 104] }] }, { joint: "ha", dir: "up" }, "db"),
  // Seated on a bench end, chest on the thighs, arms from under the knees out to the sides (variant for seated)
  "reverse-fly-bent-seated": { ...T({ base: { hx: 40, hy: 76, t: 72, th: 88, sh: 0 }, A: { ua: 0, fa: 0, al: 1, fl: 1 }, B: { ua: -80, fa: -80, al: 0.7, fl: 0.7 }, props: [{ line: [26, 80, 50, 80] }, { line: [36, 80, 36, 104] }] }, { joint: "ha", dir: "up" }, "db", [76, 104]) },
  // Seated cable row to the neck, elbows high and wide
  "row-rear-delt-seated": T({ base: { hx: 40, hy: 88, th: 85, sh: 85, t: 0 }, A: { ua: 90, fa: 90, al: 1, fl: 1 }, B: { ua: 90, fa: 170, al: 0.3, fl: 0.75 }, props: [tower(118), { line: [20, 92, 50, 92] }, { line: [93, 70, 93, 95] }, { cable: [118, 52], to: "ha" }] }, { joint: "ha", dir: "toward" }, "none"),
  // Back extension starting at the top: body straight in line with the bench, then hinge down
  "back-extension": T({ base: { hx: 46, hy: 56, th: -45, sh: -45 }, A: { t: 45, ua: 315, fa: 135 }, B: { t: 158, ua: 202, fa: 22 }, props: [{ pad: "hip", r: 3, dy: 4 }, { line: [12, 103, 48, 67] }, { line: [31, 84, 31, 104] }] }, { joint: "sh", dir: "down" }, "none"),
  // Reverse hyper: face down on a high pad, legs hanging, swung up in line with the body
  "reverse-hyper": T({ base: { hx: 70, hy: 51, t: -90, ua: 0, fa: 0, nofoot: 1 }, A: { th: 0, sh: 0 }, B: { th: 86, sh: 86 }, props: [{ line: [30, 58, 72, 58] }, { line: [46, 58, 46, 104] }, { pad: "an", r: 3 }] }, { joint: "an", dir: "up" }, "none"),
  // Reverse crunch: lying, thighs straight up, knees bent; the hips curl up off the floor
  "reverse-crunch": { ...T({ base: { ua: 90, fa: 90 }, A: { hx: 70, hy: 98, t: -90, th: 180, sh: 90 }, B: { hx: 70, hy: 90, t: -104, th: 222, sh: 120 }, props: [] }, { joint: "hip", dir: "up" }, "none", [116, 98]), cableTo: "an" },
  // Decline bench, head at the top, hands gripping the bench behind the head: knees in and hips curl off the bench
  "reverse-crunch-decline": T({ base: { ua: 200, fa: 200 }, A: { hx: 66, hy: 86, t: -66, th: 160, sh: 90 }, B: { hx: 68, hy: 78, t: -84, th: 215, sh: 120 }, props: [ln(14, 64, 74, 92), ln(60, 86, 60, 104), { hold: [16, 61], kd: 180 }] }, { joint: "hip", dir: "up" }, "none"),
  // Smith hip raise: lying on a bench, legs straight up, soles under the bar; the hips curl up and push the bar up
  "hip-raise-smith": T({ base: { ua: 90, fa: 90 }, A: { hx: 70, hy: 82, t: -90, th: 178, sh: 178 }, B: { hx: 70, hy: 74, t: -104, th: 192, sh: 192 }, props: [ln(16, 86, 80, 86), ln(44, 86, 44, 104), { pad: "an", r: 3 }, ln(61, -18, 61, 104)] }, { joint: "hip", dir: "up" }, "none"),
  // Dead bug: lying, arm up and knee bent 90°; the arm goes overhead and the leg straightens toward the floor
  "dead-bug": T({ base: { hx: 70, hy: 98, t: -90 }, A: { ua: 180, fa: 180, th: 180, sh: 90 }, B: { ua: 255, fa: 255, th: 105, sh: 100 }, props: [] }, { joint: "ha", dir: "down" }, "none"),
  // Bench dip: hands on a bench behind, heels on the floor; the hips drop until the upper arms are level
  // Legs straight, heels on the floor: only the hips drop as the elbows bend; hands on the bench edge
  "bench-dip": T({ base: { anchor: 1, ax: 86 }, A: { th: 50, sh: 50, t: 0, ua: -14, fa: -20 }, B: { th: 64, sh: 64, t: 5, ua: -60, fa: 21 }, props: [{ line: [18, 77, 46, 77] }, { line: [26, 77, 26, 104] }, { hold: [44, 77], kd: -90 }] }, { joint: "sh", dir: "down" }, "none"),
  // Lying cable extension, head toward a low pulley: upper arms up, elbows bent first, then straighten
  "lying-cable-extension": T({ base: { hx: 70, hy: 72, t: -90, th: 70, sh: 0, ua: 195 }, A: { fa: 320 }, B: { fa: 195 }, props: [{ line: [28, 80, 82, 80] }, { line: [44, 80, 44, 104] }] }, { joint: "ha", dir: "up" }, "cable", [6, 96]),
  // Incline cable extension, back to a high pulley: elbows bent first, then straighten
  "lying-cable-extension-incline": T({ base: { hx: 58, hy: 78, t: -55, th: 80, sh: 0, ua: 200 }, A: { fa: 350 }, B: { fa: 200 }, props: [{ line: [56, 84, 26, 64] }, { line: [52, 82, 72, 82] }] }, { joint: "ha", dir: "up" }, "cable", [6, -16]),
  // Trunk rotation (front view): arms out in front, the torso turns to one side
  "trunk-rotation": T({ v: "f", base: { la: 8, sa: 4 }, A: {}, B: {}, props: [{ hold: [60, 34, 86, 30], straight: 1 }, { hold: "haR", arm: "L", straight: 1 }] }, { joint: "haR", dir: "away" }, "none"),
  // Cable rotation: the cable from a tower at the side, at chest height
  "trunk-rotation-cable": T({ v: "f", base: { la: 8, sa: 4 }, A: {}, B: {}, props: [{ hold: [60, 34, 86, 30], straight: 1 }, { hold: "haR", arm: "L", straight: 1 }, tower(114), { cable: [114, 34], to: "haR" }] }, { joint: "haR", dir: "away" }, "none"),
  // Seated version (variant for seated): sitting on the floor or a bench
  "trunk-rotation-seated": T({ v: "f", base: { hy: 66, lf: 0.45, la: 12, sa: 4 }, A: {}, B: {}, props: [{ line: [44, 68, 76, 68] }, { hold: [60, 43, 86, 39], straight: 1 }, { hold: "haR", arm: "L", straight: 1 }] }, { joint: "haR", dir: "away" }, "none"),
  // Seated barbell twist (Leo, Dec 22 2026: show the bar): bar across the upper back, hands out on it; the twist
  // turns the bar, so in the front view it looks shorter at the end of the turn
  "trunk-rotation-bar-seated": { ...T({ v: "f", base: { hy: 66, lf: 0.45, la: 12, sa: 4 }, A: { al: 1, fl: 1 }, B: { al: 0.45, fl: 0.45 }, props: [{ line: [44, 68, 76, 68] }] }, { joint: "haR", dir: "toward" }, "bar"), backBar: true },
  // Landmine rotation (180s): the trunk rotation holding the end of a landmine bar that pivots on the floor
  "landmine-rotation": T({ v: "f", base: { la: 8, sa: 4 }, A: {}, B: {}, props: [{ hold: [60, 34, 86, 30], straight: 1 }, { hold: "haR", arm: "L", straight: 1 }, { rod: [60, 104], to: "haR" }] }, { joint: "haR", dir: "away" }, "none"),
  // Rotary torso machine: seated, back pad behind
  "trunk-rotation-machine": T({ v: "f", base: { ...SEAT_F }, A: {}, B: {}, props: [...seatF, { hold: [60, 51, 86, 47], straight: 1 }, { hold: "haR", arm: "L", straight: 1 }, ...backPadF(10)] }, { joint: "haR", dir: "away" }, "none"),
  // Standing cable crunch, back to a high pulley: the spine curls down from a slight arch
  "cable-crunch-standing": T({ base: { anchor: 1, ax: 62, th: 4, sh: -2 }, A: { t: -6, ua: 25, fa: 165 }, B: { t: 55, ua: 85, fa: 225 }, props: [] }, { joint: "sh", dir: "down" }, "cable", [8, -20]),
  // Seated version (variant for seated): sitting on a bench, back to a high pulley
  "cable-crunch-seated": T({ base: { hx: 52, hy: 80, th: 88, sh: 0 }, A: { t: -6, ua: 25, fa: 165 }, B: { t: 55, ua: 85, fa: 225 }, props: [{ line: [40, 84, 64, 84] }, { line: [52, 84, 52, 104] }] }, { joint: "sh", dir: "down" }, "cable", [8, -20]),
  // Ab crunch machine: seat, back pad, handles by the head
  "crunch-machine-seated": T({ base: { hx: 52, hy: 80, th: 88, sh: 0 }, A: { t: -6, ua: 25, fa: 165 }, B: { t: 55, ua: 85, fa: 225 }, props: [{ line: [40, 84, 64, 84] }, { line: [52, 84, 52, 104] }, ln(48, 82, 44.4, 46, 3), ln(36, 23.3, 36, 104), ln(36, 23.3, 76.9, 23.3), { rod: [76.9, 23.3], to: "ha" }, { pad: "ha", r: 2.4 }] }, { joint: "sh", dir: "down" }, "none"),
  // Seated neck machine (variants for seated): torso still, only the head tips forward, or back
  // Neck machines (Leo, Dec 22 2026: a machine, not a cable): the head presses a pad on a lever that pivots on the frame
  "neck-flexion-seated": T({ base: { hx: 50, hy: 80, t: 0, th: 88, sh: 0, ua: 20, fa: 80 }, A: { hn: 0 }, B: { hn: 40 }, props: [{ line: [38, 84, 62, 84] }, { line: [50, 84, 50, 104] }, { line: [84, 20, 84, 104] }, { rod: [84, 34], to: "head", rdx: 7 }, { pad: "head", dx: 6, r: 2 }] }, { joint: "head", dir: "away" }, "none"),
  "neck-extension-seated": T({ base: { hx: 50, hy: 80, t: 0, th: 88, sh: 0, ua: 20, fa: 80 }, A: { hn: 12 }, B: { hn: -24 }, props: [{ line: [38, 84, 62, 84] }, { line: [50, 84, 50, 104] }, { line: [16, 20, 16, 104] }, { rod: [16, 34], to: "head", rdx: -7 }, { pad: "head", dx: -6, r: 2 }] }, { joint: "head", dir: "toward" }, "none"),
  // Standing leg curl: one leg, thigh against a pad, heel curls up behind
  "leg-curl-standing": T({ base: { hx: 56, hy: 57, t: 10, th: 0, ua: 70, fa: 80 }, A: { sh: 0 }, B: { sh: -120 }, props: [{ leg2: [57, 104], kd: 90 }, { pad: "an" }, { line: [86, 30, 86, 104] }] }, { joint: "an", dir: "up" }, "none"),
  // Standing cable hip adduction (front view): leg pulled in across the body from a low pulley on its side
  // The stance leg stays straight under the hip; the near hand holds the frame
  "hip-adduction-standing": T({ v: "f", base: { laL: 4, saL: 2 }, A: { la: 26, sa: 6 }, B: { la: -8, sa: -4 }, props: [{ line: [104, -14, 104, 104] }, { cable: [104, 100], to: "anR" }, { hold: [104, 46], kd: 0 }] }, { joint: "knR", dir: "toward" }, "none"),
  // Belt squat: upright squat, hands free, a chain from the hips to the platform
  "belt-squat": T({ base: { anchor: 1, ax: 60, ua: 60, fa: 80 }, A: { th: 0, sh: 0, t: 2 }, B: { th: 86, sh: -30, t: 14 }, props: [{ cable: [64, 104], to: "hip" }, { line: [36, 104, 96, 104] }] }, { joint: "hip", dir: "down" }, "none"),
  // Copenhagen adduction (front view turned on its side, like the side plank): forearm on the floor, top leg on a
  // bench, bottom leg under it; the hips lift into a straight line and the bottom leg comes up to the bench
  copenhagen: T({ v: "f", base: { cx: 108, hw: 2, la: 0, sa: 0, al: 0.8, fl: 0.8, L: { al: 0.8, fl: 0.8 } }, A: { rot: -98, tl: 28, laL: 22, saL: 22, lift: 0 }, B: { rot: -83, tl: 0, laL: 4, saL: 4, lift: 16 }, props: [{ line: [94, 84, 118, 84] }, { line: [114, 84, 114, 104] }, { hold: [10, 103], arm: "L", kd: 0 }, { hold: "hipR", kd: 180 }] }, { joint: "sh", dir: "up" }, "none"),
  // ── Added for the poor fits (phase 3) ──
  // Forearm rotation (front view, seated): forearm forward, a dumbbell held by one end turns from flat to thumb up
  "forearm-pronation": T({ v: "f", base: { hy: 66, lf: 0.45, la: 12, sa: 4, ua: 28, fa: 10, fl: 0.35, pl: 12, L: { ua: 10, fa: 20, fl: 0.35 } }, A: { pa: 90 }, B: { pa: 180 }, props: [{ line: [44, 68, 76, 68] }, { tip: 1 }] }, { joint: "tip", dir: "up" }, "none"),
  "forearm-supination": T({ v: "f", base: { hy: 66, lf: 0.45, la: 12, sa: 4, ua: 28, fa: 10, fl: 0.35, pl: 12, L: { ua: 10, fa: 20, fl: 0.35 } }, A: { pa: 270 }, B: { pa: 180 }, props: [{ line: [44, 68, 76, 68] }, { tip: 1 }] }, { joint: "tip", dir: "up" }, "none"),
  // Seated neck harness: leaning forward, hands on the knees, a plate hanging from the head; the head lifts
  "neck-harness-seated": T({ base: { hx: 44, hy: 80, t: 35, th: 88, sh: 0, ua: 20, fa: 20 }, A: { hn: 45 }, B: { hn: -25 }, props: [{ line: [30, 84, 54, 84] }, { line: [40, 84, 40, 104] }, { hold: "kn", kd: 90 }, { hang: "head", len: 26, plate: 8 }] }, { joint: "head", dir: "up" }, "none"),
  // Incline front raise: back on an incline bench, arms from the thighs up to shoulder height
  "front-raise-incline": T({ base: { hx: 52, hy: 80, t: -35, th: 88, sh: 0 }, A: { ua: 50, fa: 50 }, B: { ua: 95, fa: 95 }, props: [{ line: [49, 85, 28, 55] }, { line: [48, 84, 70, 85] }, { line: [58, 85, 58, 104] }] }, { joint: "ha", dir: "up" }, "db"),
  // Prone Kelso shrug: chest on an incline bench, arms hanging; only the shoulder blades squeeze
  "kelso-shrug-prone": T({ base: { hx: 44, hy: 58, t: 48, th: 20, sh: -10, ua: 0, fa: 0 }, A: { tq: 0, al: 1, fl: 1, sb: 0 }, B: { tq: 1, al: 0.88, fl: 0.88, sb: -2 }, props: [{ line: [52, 62, 74, 38] }, { line: [56, 62, 56, 104] }, { trap: true }] }, { joint: "ha", dir: "up" }, "db"),
  // Seated lateral raise (variant for seated)
  "lateral-raise-seated": T({ v: "f", base: { hy: 66, lf: 0.45, la: 12, sa: 4 }, A: { ua: 8, fa: 8 }, B: { ua: 88, fa: 90 }, props: [{ line: [44, 68, 76, 68] }, { db: "haR" }, { db: "haL" }] }, { joint: "haR", dir: "up" }, "none"),
  // Machine lateral raise: elbows bent, pads on the outside of the arms
  "lateral-raise-machine": T({ v: "f", base: { fl: 0.4 }, A: { ua: 8, fa: 20 }, B: { ua: 88, fa: 60 }, props: [{ pad: "elR", r: 3 }, { pad: "elL", r: 3 }, { along: ["shR", "elR"], off: 2.5, ext: [0, 2], w: 2 }, { along: ["shL", "elL"], off: -2.5, ext: [0, 2], w: 2 }, ...uprightsF(8, 112)] }, { joint: "haR", dir: "up" }, "none"),
  "lateral-raise-machine-seated": T({ v: "f", base: { ...SEAT_F, fl: 0.4 }, A: { ua: 8, fa: 20 }, B: { ua: 88, fa: 60 }, props: [...seatF, { pad: "elR", r: 3 }, { pad: "elL", r: 3 }, { along: ["shR", "elR"], off: 2.5, ext: [0, 2], w: 2 }, { along: ["shL", "elL"], off: -2.5, ext: [0, 2], w: 2 }, ...backPadF(10), ...uprightsF(8, 112)] }, { joint: "haR", dir: "up" }, "none"),
  // Incline / decline seated press (machine, or cable with the pulley behind), and the standing cable press
  "press-incline-machine": T({ base: { hx: 50, hy: 80, t: -25, th: 88, sh: 0 }, A: { ua: -40, fa: 70 }, B: { ua: 125, fa: 125 }, props: [{ line: [38, 84, 62, 84] }, { line: [50, 84, 50, 104] }, { line: [46, 84, 32, 52] }] }, { joint: "ha", dir: "up" }, "none", [14, 76]),
  // Incline lever press (machine / plate loaded): the lever pivots low in front, the hands push up and forward
  "press-incline-lever": T({ base: { hx: 50, hy: 80, t: -25, th: 88, sh: 0 }, A: { ua: -40, fa: 70 }, B: { ua: 125, fa: 125 }, props: [ln(38, 84, 62, 84), ln(50, 84, 50, 104), ln(46, 84, 32, 52, 3), ln(90.7, 68.8, 90.7, 104),
    { hold: [46, 52, 66.8, 27.4], kd: 315 }, { rod: [90.7, 68.8], to: "ha" }, { pad: "ha", r: 2.2 }] }, { joint: "ha", dir: "up" }, "none"),
  "press-decline-machine": T({ base: { hx: 48, hy: 80, t: -8, th: 88, sh: 0 }, A: { ua: -45, fa: 95 }, B: { ua: 62, fa: 62 }, props: [ln(36, 84, 60, 84), ln(48, 84, 48, 104), ln(44, 82, 40, 40, 3), ln(34, -5.4, 34, 104), ln(34, -5.4, 74, -5.4),
    { hold: [47.1, 58.9, 76.8, 64.2], kd: 315 }, { rod: [74, -5.4], to: "ha" }, { pad: "ha", r: 2.2 }] }, { joint: "ha", dir: "away" }, "none"),
  "press-cable-standing": T({ base: { t: 10, th: 14, sh: -4 }, A: { ua: -40, fa: 90 }, B: { ua: 85, fa: 88 }, props: [{ leg2: [42, 104], kd: 90 }] }, { joint: "ha", dir: "away" }, "cable", [16, 28]),
  // Pec deck (front view, seated): arms open wide, then together in front of the chest (drawn shorter as they come
  // forward, like reverse-fly-cable)
  "pec-deck": T({ v: "f", base: { ...SEAT_F, ua: 92, fa: 92 }, A: { al: 1, fl: 1 }, B: { al: -0.3, fl: -0.3 }, props: [...seatF, ...flyMachineF()] }, { joint: "haR", dir: "toward" }, "none"),
  // Seated cable fly (variant for seated): pulleys at shoulder height on both sides
  "fly-cable-seated": T({ v: "f", base: { hy: 66, lf: 0.45, la: 12, sa: 4, ua: 92, fa: 92 }, A: { al: 1, fl: 1 }, B: { al: -0.3, fl: -0.3 }, props: [tower(114), tower(6), { line: [44, 68, 76, 68] }, { cable: [114, 32], to: "haR" }, { cable: [6, 32], to: "haL" }] }, { joint: "haR", dir: "toward" }, "none"),
  // Cable press-around (front view): one hand from beside the chest, forward and across past the middle
  "press-around": T({ v: "f", base: { L: { ua: 4, fa: 4 } }, A: { ua: 35, fa: 165, al: 0.7, fl: 0.6 }, B: { ua: -75, fa: -80, al: 0.6, fl: 0.6 }, props: [tower(84), { cable: [84, 14], to: "haR" }] }, { joint: "haR", dir: "toward" }, "none"),
  // Push-ups: hands on a bench (incline), feet on a bench (decline), hands on blocks (deficit)
  // Hands on the bench under the shoulders at the bottom: arms straight at the top, chest to the hands
  "pushup-incline": T({ base: { anchor: 1, ax: 102 }, A: { th: 42, sh: 42, t: -42 }, B: { th: 62, sh: 62, t: -62 }, props: [{ line: [20, 81, 48, 81] }, { line: [24, 81, 24, 104] }, { line: [44, 81, 44, 104] }, { hold: [34, 80], kd: 135 }] }, { joint: "sh", dir: "down" }, "none"),
  "pushup-decline": T({ base: { anchor: 1, ax: 104, ah: 24, fh: 20 }, A: { th: 79, sh: 79, t: -79 }, B: { th: 95, sh: 95, t: -95 }, props: [{ line: [94, 84, 118, 84] }, { line: [98, 84, 98, 104] }, { line: [114, 84, 114, 104] }, { hold: [25, 103], kd: 135 }] }, { joint: "sh", dir: "down" }, "none"),
  "pushup-deficit": T({ base: { anchor: 1, ax: 102 }, A: { th: 58, sh: 58, t: -58 }, B: { th: 82, sh: 82, t: -82 }, props: [{ line: [21, 99, 36, 99] }, { line: [21, 101.5, 36, 101.5] }, { line: [23, 99, 23, 104] }, { line: [34, 99, 34, 104] }, { hold: [31, 98.5], kd: 135 }] }, { joint: "sh", dir: "down" }, "none"),
  // Tate press: lying, dumbbells from straight up in to the chest, elbows out (arms drawn short: they point out sideways)
  "tate-press": T({ base: { hx: 70, hy: 72, t: -90, th: 70, sh: 0 }, A: { ua: 180, fa: 180, al: 1, fl: 1 }, B: { ua: 175, fa: 100, al: 0.5, fl: 0.35 }, props: [{ line: [28, 80, 82, 80] }, { line: [44, 80, 44, 104] }] }, { joint: "ha", dir: "down" }, "db"),
  // Cross-body cable extension (front view): cables crossed, hands by the opposite shoulders, then down and out
  "cross-body-extension": T({ v: "f", base: {}, A: { ua: 15, al: 0.6, fa: -115 }, B: { ua: 30, al: 1, fa: 35 }, props: [tower(8), tower(112), { cable: [8, -16], to: "haR" }, { cable: [112, -16], to: "haL" }] }, { joint: "haR", dir: "down" }, "none"),
  // Katana extension (front view): hand behind the head on the other side, then up and out; low pulley behind
  katana: T({ v: "f", base: { L: { ua: 4, fa: 4 } }, A: { ua: 185, fa: 290 }, B: { ua: 150, fa: 150 }, props: [tower(34), { cable: [34, 100], to: "haR" }] }, { joint: "haR", dir: "up" }, "none"),
  // Seated machine extension: upper arms on a sloped pad, the hands push down until the arms are straight
  "triceps-extension-machine": T({ base: { hx: 46, hy: 80, t: 5, th: 88, sh: 0, ua: 60 }, A: { fa: 170 }, B: { fa: 60 }, props: [{ line: [34, 84, 58, 84] }, { line: [46, 84, 46, 104] }, { line: [50, 51, 68, 61] }, ln(41.5, 80, 44.5, 46, 3), ln(68, 61, 84, 61), ln(84, 61, 84, 104), { pad: "ha", r: 2.2 }] }, { joint: "ha", dir: "down" }, "none"),
  // Kneeling overhead cable extension (variant for kneeling): upper arms on a bench, back to a high pulley
  "overhead-extension-cable-kneeling": T({ base: { hx: 44, hy: 78, th: 0, sh: -90, nofoot: 1, t: 45, ua: 100 }, A: { fa: 270 }, B: { fa: 100 }, props: [{ line: [74, 61, 100, 61] }, { line: [94, 61, 94, 104] }] }, { joint: "ha", dir: "away" }, "cable", [10, -12]),
  // ── Abs (phase 3) ──
  // V-up: lying flat, arms overhead; arms and legs lift together
  "v-up": T({ base: { hx: 72, hy: 98, nofoot: 1 }, A: { t: -90, th: 90, sh: 90, ua: 270, fa: 270 }, B: { t: -40, th: 140, sh: 140, ua: 101, fa: 101 }, props: [] }, { joint: "an", dir: "up" }, "none"),
  // Side-lying crunch (front view turned on its side): the top shoulder lifts toward the hip
  "side-crunch": T({ v: "f", base: { rot: -90, cx: 104, lift: 5, la: 4, sa: 14, ua: 150, fa: 250, al: 0.8, fl: 0.8, L: { ua: 0, fa: 0 } }, A: { tl: 0 }, B: { tl: 22 }, props: [] }, { joint: "haR", dir: "up" }, "none"),
  // Side jackknife: as side-crunch, and the top leg lifts too
  "side-jackknife": T({ v: "f", base: { rot: -90, cx: 104, lift: 5, sa: 2, ua: 150, fa: 250, al: 0.8, fl: 0.8, L: { ua: 0, fa: 0 }, laL: 4, saL: 2 }, A: { tl: 0, la: 4 }, B: { tl: 22, la: 34, sa: 34 }, props: [] }, { joint: "haR", dir: "up" }, "none"),
  // Heel touch (seen from above, lying, knees bent): side bend to one heel, then the other
  "heel-touch": T({ v: "f", base: { rot: -90, cx: 106, lift: 13, la: 24, sa: -24, lf: 0.6, ua: 0, fa: 0 }, A: { tl: -9 }, B: { tl: 9 }, props: [] }, { joint: "haR", dir: "away" }, "none"),
  // Bicycle crunch (side view): shoulders up, hands by the head; one knee in as the other leg straightens
  bicycle: T({ base: { hx: 74, hy: 98, t: -58, ua: 200, fa: 320, al: 0.7, fl: 0.7, nofoot: 1 }, A: { th: 195, sh: 95 }, B: { th: 100, sh: 100 }, props: [{ run: 1 }] }, { joint: "an", dir: "down" }, "none"),
  // Captain's chair: back on the pad, forearms on the arm pads, knees up
  "knee-raise-chair": T({ base: { ua: 0, fa: 90 }, A: { hx: 60, hy: 52, t: 0, th: 0, sh: 0 }, B: { hx: 62, hy: 50, t: -8, th: 125, sh: 20 }, props: [{ line: [54, 8, 54, 104] }, { line: [56, 40.5, 82, 40.5] }] }, { joint: "an", dir: "up" }, "none"),
  // Hanging knee raise: knees bent up to the chest
  // Hanging pike: straight legs up to the bar, torso tipping back
  "pike-hanging": T({ base: { hx: 60, ua: 180, fa: 180 }, A: { hy: 52, t: 0, th: 0, sh: 0 }, B: { hy: 47, t: -25, th: 160, sh: 160 }, props: [{ line: [44, -21, 76, -21] }, { hold: [60, -19], kd: 90 }] }, { joint: "an", dir: "up" }, "none"),
  "knee-raise-hanging": T({ base: { hx: 60, ua: 180, fa: 180 }, A: { hy: 52, t: 0, th: 0, sh: 0 }, B: { hy: 50, t: -15, th: 130, sh: 20 }, props: [{ line: [44, -21, 76, -21] }, { hold: [60, -19], kd: 90 }] }, { joint: "an", dir: "up" }, "none"),
  // Seated leg pull-in: on a bench edge, leaning back, hands on the bench; knees and chest come together
  "leg-pull-in-seated": T({ base: { hx: 44, hy: 82, nofoot: 0 }, A: { t: -45, th: 95, sh: 95, ua: 16, fa: 68 }, B: { t: -25, th: 140, sh: 40, ua: -1, fa: 45 }, props: [{ line: [30, 84, 58, 84] }, { line: [44, 84, 44, 104] }] }, { joint: "an", dir: "toward" }, "none"),
  // Lying leg pull-in: on the floor, legs straight just off it; knees pulled to the chest
  "leg-pull-in-lying": T({ base: { hx: 70, hy: 98, t: -90, ua: 90, fa: 90 }, A: { th: 95, sh: 95 }, B: { th: 200, sh: 110 }, props: [] }, { joint: "an", dir: "toward" }, "none"),
  // Rollout from the toes: from a pike over the bar out to a long, low body
  "rollout-toes": T({ base: { anchor: 1, ax: 113 }, A: { th: 25, sh: 25, t: -92.7 }, B: { th: 70, sh: 70, t: -86 }, props: [{ hold: [55, 96, 11, 96], kd: 180 }] }, { joint: "ha", dir: "toward" }, "bar"),
  // Rollout from a bench: kneeling on the bench end, hands on a bar on the floor
  "rollout-bench": T({ base: { sh: 90, nofoot: 1 }, A: { hx: 84, hy: 62, th: 0, t: -100, ua: -41, fa: -5 }, B: { hx: 68.6, hy: 67.6, th: 40, t: -95, ua: -39, fa: -34 }, props: [{ line: [78, 88, 116, 88] }, { line: [84, 88, 84, 104] }, { line: [112, 88, 112, 104] }] }, { joint: "ha", dir: "toward" }, "bar"),
  // Cable Russian twist on a ball: shoulders on the ball, hips up, arms straight up; the arms swing to one side
  "russian-twist-ball": T({ base: { anchor: 1, ax: 96, sh: -10, th: 95, t: -90, ua: 180, fa: 180 }, A: { al: 1, fl: 1 }, B: { al: 0.55, fl: 0.55 }, props: [{ pad: "sh", r: 10, dy: 10.5 }] }, { joint: "ha", dir: "down" }, "none", [8, 70]),
  // High-pulley side bend (front view): handle by the shoulder, bend sideways toward it
  "side-bend-high-cable": T({ v: "f", base: { L: { ua: 4, fa: 4 }, ua: 8, fa: 172 }, A: { tl: 0 }, B: { tl: 18 }, props: [ln(78, -20, 100, -20), tower(100), { cable: [78, -20], to: "haR" }] }, { joint: "haR", dir: "down" }, "none"),
  // Decline crunch (variant for bench decline): head low on the bench, feet hooked high
  "crunch-decline": T({ base: { hx: 64, hy: 76, th: 125, sh: 70, ua: 150, fa: 230 }, A: { t: -114, ub: 0 }, B: { t: -80, ub: 35 }, props: [{ line: [20, 103, 96, 69] }, { line: [82, 75, 82, 104] }, { pad: "an" }, { hold: "head", kd: 120 }] }, { joint: "sh", dir: "up" }, "none"),
  // Behind-the-back wrist curl: standing, bar behind the hips; only the hands curl up
  "wrist-curl-behind": T({ base: { ua: -6, fa: -6, pl: 6 }, A: { pa: 0 }, B: { pa: -75 }, props: [{ tip: 1 }, { pad: "tip", r: 2.6 }] }, { joint: "tip", dir: "up" }, "none"),
  // ── Legs (phase 3) ──
  // Dumbbell squat: a dumbbell hanging at each side
  "squat-db": T({ base: { anchor: 1, ax: 60, ua: 0, fa: 0 }, A: { th: 0, sh: 0, t: 6 }, B: { th: 95, sh: -32, t: 34 }, props: [] }, { joint: "hip", dir: "down" }, "db"),
  // Goblet squat: one dumbbell held upright at the chest
  "squat-goblet": T({ base: { anchor: 1, ax: 60, ua: 14, fa: 172 }, A: { th: 0, sh: 0, t: 4 }, B: { th: 88, sh: -36, t: 22 }, props: [{ perp: "ha", ang: 0, len: 9 }] }, { joint: "hip", dir: "down" }, "none"),
  // Sumo dumbbell squat (front view): wide stance, one dumbbell hanging between the legs
  "squat-sumo": T({ v: "f", base: { ua: -16.7, fa: -16.7 }, A: { hy: 60.6, la: 30, sa: 10, lf: 1 }, B: { hy: 71.1, la: 62, sa: -7.6, lf: 0.9 }, props: [{ hang: "haR", len: 10 }] }, { joint: "sh", dir: "down" }, "none"),
  // Barbell hack squat: bar held behind the legs, arms straight
  "hack-squat-barbell": T({ base: { anchor: 1, ax: 60 }, A: { th: 0, sh: 0, t: 4, ua: -6, fa: -6 }, B: { th: 82, sh: -34, t: 30, ua: -22, fa: -22 }, props: [] }, { joint: "hip", dir: "down" }, "bar"),
  // Lying leg press (Smith or lying machine): on the back, feet up on a bar or platform
  "leg-press-lying": T({ base: { hx: 74, hy: 98, t: -90, ua: 90, fa: 90 }, A: { th: 178, sh: 178 }, B: { th: 215, sh: 140 }, props: [{ foot: [75, 51, 75, 62], kd: 270, toe: 270 }, { along: ["an", "toe"], off: -1.8, ext: [8, 4] }, ln(83, -14, 83, 104)] }, { joint: "an", dir: "down" }, "none"),
  // Side lunge (front view): bar on the back, sit to one side, the other leg straight
  "side-lunge": T({ v: "f", base: { ua: 60, fa: 205, fl: 0.8, lfL: 1 }, A: { cx: 60, hy: 61.4, la: 25, sa: 25, lf: 1, laL: 25, saL: 25 }, B: { cx: 72, hy: 69.4, la: 47.4, sa: -13.5, lf: 0.75, laL: 42.7, saL: 42.7 }, props: [] }, { joint: "sh", dir: "down" }, "bar"),
  // ── Holds (tempo "Hold N s"): a still pose with a small brace/breathing motion ──
  // Forearm plank: on the toes and forearms, body straight
  "plank-hold": H({ base: { anchor: 1, ax: 104, ua: 0, fa: -90 }, A: { th: 74.2, sh: 74.2, t: -74.2 }, B: { th: 73.4, sh: 73.4, t: -73.4 }, props: [] }, "none"),
  // Side plank (front view turned on its side): on one forearm, body straight, top hand on the hip
  "side-plank-hold": H({ v: "f", base: { rot: -72, cx: 108, la: 2, sa: 2, hw: 2, ua: -12, fa: -12, al: 0.8, fl: 0.8, L: { ua: 72, fa: 174, al: 0.8 } }, A: { tl: 0 }, B: { tl: 1.5 }, props: [] }, "none"),
  // Copenhagen hold: side plank on the forearm, top leg on a bench, held at the top
  "copenhagen-hold": H({ v: "f", base: { cx: 108, hw: 2, la: 0, sa: 0, al: 0.8, fl: 0.8, L: { al: 0.8, fl: 0.8 }, rot: -83, tl: 0, laL: 4, saL: 4 }, A: { lift: 16 }, B: { lift: 15 }, props: [{ line: [94, 84, 118, 84] }, { line: [114, 84, 114, 104] }, { hold: [10, 103], arm: "L", kd: 0 }, { hold: "hipR", kd: 180 }] }, "none"),
  // Farmer's carry: standing tall, a dumbbell at each side, short steps
  carry: H({ base: { ua: 0, fa: 0 }, A: { th: 9, sh: 4 }, B: { th: -9, sh: -14 }, props: [{ run: 1 }, { db: "ha" }] }, "none"),

  // ── New exercises (phase 3b) ──
  // Svend press: a plate squeezed between the palms at the chest, pressed straight forward
  "svend-press": T({ base: { t: 4 }, A: { ua: -40, fa: 90 }, B: { ua: 88, fa: 88 }, props: [{ perp: "ha", ang: 0, len: 11 }] }, { joint: "ha", dir: "away" }, "none"),
  // Ball pull-in: push-up position, shins on a ball; the knees pull in and the ball rolls toward the hands
  "ball-pull-in": T({ base: { anchor: 1 }, A: { ax: 105.5, ah: 27, fh: 27, t: -81.4, th: 81.4, sh: 81.4 }, B: { ax: 66, ah: 25.2, fh: 25.2, t: -102, th: -30, sh: 90 }, props: [{ pad: "an", r: 13, dy: 13 }, { hold: [26, 103], kd: 135 }] }, { joint: "an", dir: "toward" }, "none"),
  // Wrist roller: arms straight out in front, the hands roll the bar; the weight hangs on its rope
  "wrist-roller": T({ base: { ua: 88, fa: 88, pl: 5 }, A: { pa: 90 }, B: { pa: 150 }, props: [{ tip: 1 }, { pad: "tip", r: 2.6 }, { hang: "ha", len: [30, 8], plate: 8 }] }, { joint: "tip", dir: "up" }, "none"),
  // Standing reverse wrist curl: bar in front of the thighs, the backs of the hands lift
  "wrist-curl-standing": T({ base: { ua: 6, fa: 6, pl: 6 }, A: { pa: 0 }, B: { pa: 75 }, props: [{ tip: 1 }, { pad: "tip", r: 2.6 }] }, { joint: "tip", dir: "up" }, "none"),
  // Side-lying hip abduction (front view turned on its side): the top leg lifts
  "hip-abduction-lying": T({ v: "f", base: { rot: -90, cx: 104, lift: 5, sa: 2, ua: 150, fa: 250, al: 0.8, fl: 0.8, L: { ua: 0, fa: 0 }, laL: 4, saL: 2 }, A: { la: 4 }, B: { la: 38, sa: 38 }, props: [] }, { joint: "knR", dir: "up" }, "none"),
  // Lying neck side raise: on the side on a bench, head off the end; the ear lifts toward the top shoulder
  "neck-side-raise-lying": T({ v: "f", base: { rot: -90, cx: 110, lift: 18, la: 3, sa: 2, ua: 150, fa: 250, al: 0.8, fl: 0.8, L: { ua: 0, fa: 0 } }, A: { hn: -20 }, B: { hn: 28 }, props: [{ line: [30, 92, 116, 92] }, { line: [36, 92, 36, 104] }, { line: [110, 92, 110, 104] }, { hold: "head", kd: 0 }] }, { joint: "head", dir: "up" }, "none"),
  // Seated neck side bend (front view): torso still, the head tilts to one side against a pad
  "neck-side-bend-seated": T({ v: "f", base: { hy: 66, lf: 0.45, la: 12, sa: 4, ua: 20, fa: 20 }, A: { hn: 0 }, B: { hn: 28 }, props: [{ line: [44, 68, 76, 68] }, { line: [98, -6, 98, 104] }, { rod: [98, 18], to: "head", rdx: 7 }, { pad: "head", dx: 6, r: 2 }] }, { joint: "head", dir: "away" }, "none"),
  // Assisted dip machine: kneeling on the assist pad, hands on the bars
  "dip-assisted": T({ base: { th: 20, sh: -80 }, A: { hy: 48, t: 10 }, B: { hy: 66, t: 25 }, props: [{ line: [44, 52, 82, 52] }, { line: [82, 52, 82, 104] }, { hold: [64, 52], kd: 270 }, { pad: "kn", r: 3 }, ln(100, 74.6, 100, 104), { rod: [100, 74.6], to: "kn" }] }, { joint: "sh", dir: "down" }, "none"),
  // Seated overhead machine extension: upper arms up on the pad, hands from behind the head to straight up
  "overhead-extension-machine": T({ base: { hx: 50, hy: 80, t: 0, th: 88, sh: 0, ua: 172 }, A: { fa: 330 }, B: { fa: 172 }, props: [{ line: [38, 84, 62, 84] }, { line: [50, 84, 50, 104] }, ln(46, 82, 46, 44, 3), { along: ["sh", "el"], off: 3, ext: [-4, 2] }, { pad: "ha", r: 2.2 }] }, { joint: "ha", dir: "up" }, "none"),
  // ── Added by the figure review ──
  // Russian twist (front view): sitting on the floor, knees up; both hands together swing from one hip to the other
  // Plate twist: a plate held in both hands
  "russian-twist-plate": T({ v: "f", base: { hy: 90, lf: 0.5, la: 130, sa: 20 }, A: { tl: -6 }, B: { tl: 6 }, props: [{ hold: [46, 76, 74, 76], straight: 1 }, { hold: "haR", arm: "L", straight: 1 }, { pad: "haR", r: 5 }] }, { joint: "haR", dir: "away" }, "none"),
  "russian-twist": T({ v: "f", base: { hy: 90, lf: 0.5, la: 130, sa: 20 }, A: { tl: -6 }, B: { tl: 6 }, props: [{ hold: [46, 76, 74, 76], straight: 1 }, { hold: "haR", arm: "L", straight: 1 }] }, { joint: "haR", dir: "away" }, "none"),
  // Standing concentration curl: bent forward, free hand on the thigh, working arm hanging and curling
  // Decline sit-up with a plate on the chest: lying back on the decline → chest near the knees
  "sit-up-decline": T({ base: { hx: 64, hy: 76, th: 125, sh: 70, ua: 150, fa: 230 }, A: { t: -114, ub: 0 }, B: { t: -10, ub: 30 }, props: [{ line: [20, 103, 96, 69] }, { line: [82, 75, 82, 104] }, { pad: "an" }, { hold: "chest", kd: 120 }, { pad: "ha", r: 5 }] }, { joint: "sh", dir: "up" }, "none"),
  // ── Audit fixes (Dec 22 2026): variants the adjustments asked for but that did not exist ──
  // Incline / decline flyes: the press-incline / press-decline bench and body, the fly arms (opening out toward the viewer)
  "fly-lying-incline": { ...T({ base: { hx: 66, hy: 80, t: -55, th: 88, sh: 0 }, A: { ua: 150, fa: 150, al: 1, fl: 1 }, B: { ua: 160, fa: 175, al: 0.3, fl: 0.45 }, props: [{ line: [64, 86, 34, 64] }, { line: [62, 84, 82, 84] }, { line: [66, 86, 66, 104] }, { db: "ha" }] }, { joint: "ha", dir: "down" }, "none", [30, 104]) },
  "fly-lying-decline": { ...T({ base: { hx: 50, hy: 61, t: -110, th: 60, sh: 0 }, A: { ua: 185, fa: 185, al: 1, fl: 1 }, B: { ua: 195, fa: 210, al: 0.3, fl: 0.45 }, props: [{ line: [16, 80, 62, 66] }, { line: [36, 74, 36, 104] }, { pad: "an", noPlate: 1 }, { db: "ha" }] }, { joint: "ha", dir: "down" }, "none", [30, 104]) },
  // Decline lying extension: head low, legs hooked under the roller, upper arms still, forearms bend to the forehead
  "skullcrusher-decline": T({ base: { hx: 64, hy: 61, t: -110, th: 60, sh: 0, ua: 195 }, A: { fa: 195 }, B: { fa: 320 }, props: [{ line: [30, 80, 76, 66] }, { line: [50, 74, 50, 104] }, { pad: "an", noPlate: 1 }] }, { joint: "ha", dir: "down" }, "bar"),
  // Incline bench facing away from a high pulley: arms overhead in line with the body → bar at the thighs
  "straight-arm-pulldown-incline": T({ base: { hx: 66, hy: 80, t: -55, th: 88, sh: 0 }, A: { ua: 235, fa: 235 }, B: { ua: 60, fa: 60 }, props: [{ line: [64, 86, 34, 64] }, { line: [62, 84, 82, 84] }, { line: [66, 86, 66, 104] }] }, { joint: "ha", dir: "down" }, "cable", [4, -20]),
  // Lying cable pullover: head toward the low pulley, arms back past the head → bar over the waist
  "pullover-cable": T({ base: { hx: 78, hy: 72, t: -90, th: 70, sh: 0 }, A: { ua: 280, fa: 280 }, B: { ua: 110, fa: 110 }, props: [{ line: [36, 80, 86, 80] }, { line: [52, 80, 52, 104] }] }, { joint: "ha", dir: "up" }, "cable", [4, 98]),
  // Helms row: standing, chest on the top end of an incline bench, torso near level
  "row-chest-supported-incline": T({ base: { hx: 44, hy: 57, t: 80, th: 4, sh: -4 }, A: { ua: 8, fa: 8 }, B: { ua: -60, fa: 15 }, props: [{ along: ["hip", "sh"], off: -3, ext: [-16, 2] }, ln(64, 66, 64, 104)] }, { joint: "ha", dir: "up" }, "db"),
  // One-arm row with hand and knee on a flat bench, the other foot on the floor
  "row-db-one-arm-flat": T({ base: { hx: 46, hy: 54, t: 80, th: 0, sh: -90, nofoot: 1 }, A: { ua: 0, fa: 0 }, B: { ua: -75, fa: 0 }, props: [ln(20, 78, 104, 78), ln(26, 78, 26, 104), ln(98, 78, 98, 104), { leg2: [52, 104], kd: 90 }, { hand2: [100, 78] }] }, { joint: "ha", dir: "up" }, "db"),
  // Bent-over one-arm row with no bench (kettlebell rows: free hand on the knee, set by the exercise)
  "row-bent-free": T({ base: { hx: 40, hy: 56, t: 75, th: 22, sh: -12 }, A: { ua: 0, fa: 0 }, B: { ua: -75, fa: 0 }, props: [] }, { joint: "ha", dir: "up" }, "db"),
  // Seated at the end of a bench, leaning forward with a flat back, upper arm along the back
  "kickback-bent-seated": T({ base: { hx: 46, hy: 80, t: 50, th: 88, sh: 0, ua: -70 }, A: { fa: 0 }, B: { fa: -70 }, props: [ln(34, 84, 58, 84), ln(46, 84, 46, 104)] }, { joint: "ha", dir: "toward" }, "db"),
  "curl-concentration-standing": T({ base: { hx: 44, hy: 58, t: 48, th: 20, sh: -10, ua: 0 }, A: { fa: 0 }, B: { fa: 140 }, props: [{ arm2: [-29, -29] }] }, { joint: "ha", dir: "up" }, "db"),
};

export interface FigureAdjust {
  grip?: "wide" | "close" | "neutral" | "underhand";
  oneArm?: boolean;
  seated?: boolean;
  kneeling?: boolean;
  bench?: "flat" | "incline" | "decline";
  equipmentProp?: "cable" | "bar" | "db" | "kb" | "none";
  /** One arm: where the free hand rests, a point [x, y] (third value 1: draw a support under it) or a joint (e.g.
   *  "kn": on the knee; front view "hipL": on the hip) */
  freeHand?: [number, number] | [number, number, number] | string;
  /** The free arm's elbow direction (degrees, as the engine's angles; default 0 = down) */
  freeKd?: number;
  /** Barbell bench without a rack (EZ bar from the floor): the plate only */
  noRack?: boolean;
}

/** Barbell bench (side view, Leo Nov 27 2026): the bar end alone looked like a dumbbell. The hand at the top of the
 *  press per template; the rack upright with its J-hook stands just behind it (the plate: withPlates). */
// Third value -1: the upright on the far side of the hand, hook facing back (decline: the head is under the bar)
// Fourth value: the upright stands at this x (behind the backrest) with a hook arm over to the bar
const BENCH_BAR: Record<string, [number, number, number?, number?]> = { "press-flat": [36, 34], "press-jm": [36, 34], "press-incline": [44.7, 23.1, 1, 16], "press-decline": [14.7, 34.8, -1] };
export function benchBarDetail(templateId: string, rack = true): Record<string, unknown>[] {
  const h = BENCH_BAR[templateId];
  if (!h) return [];
  const d = h[2] ?? 1, x = +(h[0] - 4 * d).toFixed(1), y = h[1];
  const r = (n: number) => +n.toFixed(1);
  if (h[3] != null) {
    const u = h[3];
    return rack ? [{ line: [u, 104, u, r(y + 3)], hi: 1 }, { line: [r(u - 5), 104, r(u + 5), 104], hi: 1 }, { line: [u, r(y + 3), r(h[0] + 2), r(y + 3)], hi: 1 }, { line: [r(h[0] + 2), r(y + 3), r(h[0] + 2), r(y - 1)], hi: 1 }] : [];
  }
  return [
    ...(rack ? [{ line: [x, 104, x, r(y - 12)], hi: 1 }, { line: [r(x - 5), 104, r(x + 5), 104], hi: 1 }, { line: [x, r(y + 3), r(x + 6 * d), r(y + 3)], hi: 1 }, { line: [r(x + 6 * d), r(y + 3), r(x + 6 * d), r(y - 1)], hi: 1 }] : []),
  ];
}

/** Equipment that carries plates on a bar: every side-view bar end (a small pad on a hand, the shoulders, knees or
 *  hips) gets a plate around it in the lighter accent (Leo, Nov 27 2026: consistent with the bench). Front views
 *  already draw the plates on the bar. */
export const PLATE_EQUIPMENT = ["barbell", "fixedBar", "smith"];
export const PLATE_R = 9;
export function withPlates<F extends { props?: unknown[] } | null | undefined>(f: F, equipment: string): F {
  if (!f || !PLATE_EQUIPMENT.includes(equipment)) return f;
  const props = (f.props ?? []) as Record<string, unknown>[];
  const out: Record<string, unknown>[] = [];
  let changed = false;
  for (const p of props) {
    // noPlate: a small pad that isn't a bar end (e.g. a decline bench's leg roller)
    const end = p.pad && !p.hi && !p.noPlate && ((p.r as number | undefined) ?? 2.6) <= 3;
    if (end && !props.some((q) => q.hi && q.pad === p.pad && q.r === PLATE_R)) {
      out.push({ pad: p.pad, r: PLATE_R, hi: 1, ...(p.dx ? { dx: p.dx } : {}), ...(p.dy ? { dy: p.dy } : {}) });
      changed = true;
    }
    out.push(p);
  }
  return changed ? ({ ...f, props: out } as F) : f;
}

/** Top of a cable tower (viewBox y) */
const TOWER_TOP = -22;

/** Template + an exercise's adjustments → the figure the app draws. Unknown template: null. */
export function buildFigure(templateId: string, adj: FigureAdjust = {}): FigureSpec | null {
  // Variants: "<template>-seated", "-kneeling", "-flat", "-incline", "-decline" when the adjustment asks for one and it exists
  const variant = adj.seated ? "-seated" : adj.kneeling ? "-kneeling" : adj.bench ? "-" + adj.bench : "";
  if (variant && TEMPLATES[templateId + variant]) return buildFigure(templateId + variant, { ...adj, seated: false, kneeling: false, bench: undefined });
  const t = TEMPLATES[templateId];
  if (!t) return null;
  const spec: FigureSpec = JSON.parse(JSON.stringify(t.spec));
  const props = (spec.props ?? []) as any[];
  const side = spec.v !== "f";
  // Standing side-view figures can sit (on a bench) or kneel
  const standing = side && (spec.base as any).anchor == null && (spec.base as any).th == null && (spec.base as any).hx == null;
  if (standing && adj.seated) { Object.assign(spec.base, { hx: 50, hy: 80, th: 88, sh: 0 }); props.push({ line: [38, 84, 62, 84] }, { line: [50, 84, 50, 104] }); }
  else if (standing && adj.kneeling) Object.assign(spec.base, { hx: 52, hy: 78, th: 0, sh: -90, nofoot: 1 });
  // Grip width (front view). Hands on a bar: the grip sets the hand spacing. Otherwise the arms turn toward the body
  // (close) or away from it (wide): down from the shoulder for arms below shoulder height, up toward overhead above it.
  const A = (spec as any).A, B = (spec as any).B, base = spec.base as any;
  if (!side && t.hands) {
    const [ya, yb, w0, kd] = t.hands;
    const w = adj.grip === "wide" ? w0 * 1.2 : adj.grip === "close" || adj.grip === "underhand" ? 13 : adj.grip === "neutral" ? 8 : w0;
    const up = Math.sqrt(37.8 ** 2 - (w - 11) ** 2), hyA = A.hy ?? base.hy ?? 57;
    let y0 = ya ?? hyA - 34 - up, y1 = yb;
    if (ya === yb) A.hy = ya + up + 34;
    else if (w <= 13) { y1 += 10; Object.assign(A, { al: 1, fl: 1 }); Object.assign(B, { al: 0.8, fl: 0.75 }); }
    props.push({ hold: [60 + w, y0, 60 + w, y1], kd }, { hold: [60 - w, y0, 60 - w, y1], arm: "L", kd: -kd });
  } else if (!side && (adj.grip === "close" || adj.grip === "wide")) {
    const d = adj.grip === "close" ? 1 : -0.5;
    for (const q of [A, B, base]) {
      if (q.ua == null) continue;
      if (q.ua <= 90) q.ua = Math.max(20, q.ua - 25 * d);
      else { q.ua = Math.min(180, q.ua + 15 * d); if (q.fa != null) q.fa += 15 * d; }
    }
  }
  // Bar on the upper back (squat style): hands up beside the shoulders
  const prop = adj.equipmentProp ?? t.prop;
  // A dumbbell or kettlebell version of a cable template has no cable (Leo, Dec 22 2026: no made-up equipment)
  if (prop === "db" || prop === "kb") for (let i = props.length; i--;) if (props[i].cable) props.splice(i, 1);
  if (t.backBar && prop === "bar") {
    for (const q of [A, B]) { delete q.ua; delete q.fa; }
    for (let i = props.length; i--;) if (props[i].hold || props[i].db) props.splice(i, 1);
    if (side) Object.assign(base, { ua: -25, fa: 150 });
    else Object.assign(base, { ua: 50, fa: 170, L: { ua: 50, fa: 170 } });
  }
  // Equipment prop. Neutral grip (palms in): a dumbbell turns across the forearm (side view) or is seen end-on (front)
  const turn = adj.grip === "neutral" ? (side ? { turn: 1 } : { end: 1 }) : {};
  if (prop === "db") props.push(...(side ? [t.barAt ?? "ha"] : ["haR", "haL"]).filter((j) => !props.some((q) => q.db === j)).map((j) => ({ db: j, ...turn })));
  else if (prop === "kb") props.push(...(side ? [{ kb: "ha" }] : [{ kb: "haR" }, { kb: "haL" }]));
  else if (prop === "bar") props.push(...(side ? benchBarDetail(templateId, !adj.noRack) : []), side ? { pad: t.backBar ? "sh" : t.barAt ?? "ha", r: 3, ...(t.barAt === "hip" ? { dy: -3 } : {}) } : { bar: 1 });
  else if (prop === "cable" && t.pulley) {
    // The tower first (behind the cable): a column at the pulley, or at `post` with a beam over to the pulley
    const [px, py] = t.pulley, x = t.post === false ? null : t.post ?? px;
    if (x != null) props.push({ line: [x, TOWER_TOP, x, 104] });
    if (x != null && x !== px) props.push({ line: [px, py, x, py] });
    props.push({ cable: t.pulley, to: t.cableTo ?? (side ? "ha" : "barmid") });
  }
  if (!side && prop === "cable" && t.pulley && !t.cableTo) props.push({ bar: 1 });
  // Templates that draw their own dumbbells: the neutral grip turns them too
  if (adj.grip === "neutral") for (const q of props) if (q.db && !q.turn && !q.end) Object.assign(q, turn);
  // One arm, side view: the free hand where the exercise rests it (e.g. on the bench or the knee)
  // A third value 1: a support under the hand (a bench end or rack post)
  const fh = adj.oneArm ? adj.freeHand : undefined;
  if (Array.isArray(fh) && fh[2]) props.push(ln(fh[0] - 5, fh[1] + 1, fh[0] + 5, fh[1] + 1), ln(fh[0], fh[1] + 1, fh[0], 104));
  const fp = Array.isArray(fh) ? [fh[0], fh[1]] : fh;
  if (side && fp) props.push({ hand2: fp, kd: adj.freeKd ?? 0 });
  // One arm (front view): the free arm hangs still at the side and holds nothing (Leo, Dec 8 2026: a one-arm upright row
  // moved both arms). Side views draw one arm anyway.
  if (!side && adj.oneArm) {
    (spec.base as any).L = { ua: 8, fa: 8 };
    for (const k of ["A", "B"] as const) if ((spec as any)[k]) delete (spec as any)[k].L;
    spec.props = props.filter((q) => q.db !== "haL" && q.kb !== "haL" && q.to !== "haL" && !(q.hold && q.arm === "L"));
    if (fp) spec.props.push({ hold: fp, arm: "L", kd: adj.freeKd ?? -90 });
    return spec;
  }
  spec.props = props;
  return spec;
}
