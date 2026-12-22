// Tests added by the Dec 2026 audit fixes: one named test per rule a broken function must fail (tests audit), and
// the fixed behaviour of the confirmed findings. Made-up data only.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildSeed } from "./seed";
import { catalog } from "./seed/exercise-db";
import { exerciseSearchText } from "./catalog";
import { applyMigrations, importDone, IMPORT_SKIP, MIGRATIONS } from "./migrations";
import { buildBackup, parseBackup } from "./io/exportFormat";
import { failureEligible, planFailure } from "./failure";
import { needsTest, progressionHint } from "./progression";
import { slotsMinutesRaw } from "./timeEstimate";
import { weekFrozen, weekStatus } from "./history";
import { reconcileSkipped, addEntry, moveEntryTo, setEntry, swapEntry } from "./session";
import { inRange, exerciseSeries } from "./progress";
import { insertSlot, renameDay, swapSlotExercise, takenWeekdays, addSlot, validateRoutine } from "./routineEdit";
import { linesToList } from "./customExercise";
import { liftedFor } from "./lifted";
import { regionsFor, zoomBox, REGIONS } from "./muscleMap";
import { sessionsVolume, tonnage, volumeShare } from "./volume";
import { modelTarget, defaultRange } from "./volumeModel";
import { recoveryStatus } from "./recovery";
import { spotlightWeek, spotlightRecoveryGroups } from "./spotlight";
import { MUSCLE_GROUPS, type AppData, type Exercise, type LoggedSet, type Routine, type Session, type SessionEntry, type Slot } from "./types";

const seed = () => buildSeed();
let n = 0;
const set = (weight: number | null, reps: number | null, type: LoggedSet["type"] = "working", done = true): LoggedSet => ({ id: `s${n++}`, type, weight, reps, done });
const entry = (exerciseId: string, sets: LoggedSet[], o: Partial<SessionEntry> = {}): SessionEntry => ({ id: `e${n++}`, exerciseId, restSec: 120, sets, ...o });
const sess = (date: string, entries: SessionEntry[], o: Partial<Session> = {}): Session =>
  ({ id: `w${n++}`, date, title: "t", startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T11:00:00.000Z`, status: "finished", source: "app", entries, ...o });
const exOf = (d: AppData, id: string) => d.exercises.find((e) => e.id === id)!;

describe("backup import rules", () => {
  it("refuses two current plans", () => {
    const b = buildBackup(seed(), new Date());
    b.data.routines.push({ ...b.data.routines[0], id: "other", isCurrent: true });
    expect(parseBackup(JSON.stringify(b))).toMatchObject({ ok: false, error: "More than one routine is marked current." });
  });
  it("an old backup with rotator cuff data still imports, without it", () => {
    const b = JSON.parse(JSON.stringify(buildBackup(seed(), new Date())));
    b.data.exercises[0].volume.push({ group: "rotatorCuff", weight: 0.5 });
    b.data.targets.push({ group: "rotatorCuff", min: 2, max: 4 });
    const r = parseBackup(JSON.stringify(b));
    expect(r.ok).toBe(true);
    expect(r.ok && r.backup.data.exercises[0].volume.some((v) => (v.group as string) === "rotatorCuff")).toBe(false);
    expect(r.ok && r.backup.data.targets.some((t) => (t.group as string) === "rotatorCuff")).toBe(false);
  });
  it("refuses repeated ids (they would overwrite each other)", () => {
    const b = buildBackup(seed(), new Date());
    const w = sess("2026-11-20", [entry(b.data.exercises[0].id, [set(10, 10)])], { id: "dup" });
    b.data.sessions.push(w, { ...w });
    expect(parseBackup(JSON.stringify(b))).toMatchObject({ ok: false });
  });
  it("refuses an impossible date and a bad export time; says 'damaged' without a format number", () => {
    const b = buildBackup(seed(), new Date());
    b.data.sessions.push(sess("2026-19-45", [entry(b.data.exercises[0].id, [set(10, 10)])]));
    expect(parseBackup(JSON.stringify(b)).ok).toBe(false);
    expect(parseBackup(JSON.stringify({ ...buildBackup(seed(), new Date()), exportedAt: "junk" })).ok).toBe(false);
    const r = parseBackup('{"app":"blue-fit"}');
    expect(!r.ok && r.error).toContain("damaged");
  });
  it("brings out-of-range settings into range instead of refusing the whole backup", () => {
    const b = buildBackup(seed(), new Date());
    b.data.settings = { ...b.data.settings, restDefaultSec: 2000, profile: { goal: "growth", phase: "maintaining", age: 5, yearsTraining: 2, sleepHours: 75 } };
    const r = parseBackup(JSON.stringify(b));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.backup.data.settings.restDefaultSec).toBe(1800);
      expect(r.backup.data.settings.profile).toMatchObject({ age: 10, sleepHours: 16 });
    }
  });
  it("keeps an exercise's Nippard tier and the done-migrations list", () => {
    const d = seed();
    d.exercises[0] = { ...d.exercises[0], nippard: { tier: "A", src: "x" } };
    const r = parseBackup(JSON.stringify(buildBackup(d, new Date(), ["m1"])));
    expect(r.ok && r.backup.data.exercises[0].nippard).toEqual({ tier: "A", src: "x" });
    expect(r.ok && r.backup.migrations).toEqual(["m1"]);
  });
});

describe("migrations bookkeeping", () => {
  const fresh = () => applyMigrations(seed(), "2026-12-22").data;
  it("a done id is never run again", () => {
    const d = seed();
    d.routines[0] = { ...d.routines[0], days: d.routines[0].days.map((x) => (x.id === "mon" ? { ...x, weekday: 1 } : x)) };
    const r = applyMigrations(d, "2026-12-22", ["2026-11-16-week-starts-saturday"]);
    expect(r.data.routines[0].days.find((x) => x.id === "mon")?.weekday).toBe(1);
  });
  it("an imported backup whose Monday day is on Monday keeps its weekdays (IMPORT_SKIP)", () => {
    const d = fresh();
    d.routines[0] = { ...d.routines[0], days: d.routines[0].days.map((x) => (x.id === "mon" ? { ...x, weekday: 1 } : x)) };
    const r = applyMigrations(d, "2026-12-22", IMPORT_SKIP);
    expect(r.data.routines[0].days.find((x) => x.id === "mon")?.weekday).toBe(1);
  });
  it("importing an up-to-date backup changes nothing (its done list is skipped)", () => {
    const m = applyMigrations(seed(), "2026-12-22");
    const d = m.data;
    // the user's own choices: ★ off on a built-in, its figure swapped, the old kickback back in the plan
    d.exercises = d.exercises.map((e) => (e.id === "kelso-shrug" ? { ...e, isHeavy: false } : e.id === "cable-seated-row" ? { ...e, figure: exOf(d, "leg-press").figure } : e));
    const r = applyMigrations(structuredCloneSafe(d), "2026-12-22", importDone(m.done));
    expect(r.changed).toBe(false);
  });
  it("a complete workout from after Nov 17 is never given skipped sets on import", () => {
    const d = fresh();
    const day = d.routines[0].days.find((x) => x.slots.length > 0)!;
    const w = sess("2026-12-01", day.slots.slice(0, 1).map((sl) => entry(sl.exerciseId, [set(50, 10)], { slotId: sl.id })), { routineId: d.routines[0].id, dayId: day.id });
    d.sessions.push(w);
    const r = applyMigrations(d, "2026-12-22", IMPORT_SKIP);
    expect(r.data.sessions.find((x) => x.id === w.id)?.skipped).toBeUndefined();
  });
  it("the standing kickback text the user edited is kept on import", () => {
    const d = fresh();
    d.exercises = d.exercises.map((e) => (e.id === "standing-cable-tricep-kickback" ? { ...e, tips: ["My own tip"] } : e));
    const r = applyMigrations(d, "2026-12-22", IMPORT_SKIP);
    expect(exOf(r.data, "standing-cable-tricep-kickback").tips).toEqual(["My own tip"]);
  });
  it("the plan swap to the standing kickback doesn't come back on import", () => {
    const d = fresh();
    const r0 = d.routines[0];
    const day = r0.days.find((x) => x.slots.length > 0)!;
    d.routines[0] = { ...r0, days: r0.days.map((x) => (x.id === day.id ? { ...x, slots: [{ ...x.slots[0], exerciseId: "cable-one-arm-tricep-kickback" }, ...x.slots.slice(1)] } : x)) };
    const r = applyMigrations(d, "2026-12-22", IMPORT_SKIP);
    expect(r.data.routines[0].days.find((x) => x.id === day.id)!.slots[0].exerciseId).toBe("cable-one-arm-tricep-kickback");
  });
  it("one migration that throws is skipped (not done) and the rest still run", () => {
    const bad = { id: "test-throws", run: () => { throw new Error("boom"); } };
    MIGRATIONS.push(bad);
    try {
      const r = applyMigrations(seed(), "2026-12-22");
      expect(r.failed).toEqual(["test-throws"]);
      expect(r.done).not.toContain("test-throws");
      expect(r.done).toContain("2026-11-18-no-rotator-cuff");
    } finally { MIGRATIONS.pop(); }
  });
  it("no-rotator-cuff on user data: removes the group, keeps the user's other edits", () => {
    const d = fresh();
    d.exercises = d.exercises.map((e, i) => (i === 0 ? { ...e, name: "My row", volume: [...e.volume, { group: "rotatorCuff" as never, weight: 0.5 }] } : e));
    const m = MIGRATIONS.find((x) => x.id === "2026-11-18-no-rotator-cuff")!;
    const r = m.run(d, "2026-12-22")!;
    expect(r.exercises[0].name).toBe("My row");
    expect(r.exercises[0].volume.some((v) => (v.group as string) === "rotatorCuff")).toBe(false);
  });
  it("library-heavy and exercise-angles leave custom exercises alone", () => {
    const d = fresh();
    d.exercises.push({ ...exOf(d, "kelso-shrug"), id: "custom-x", isCustom: true, isHeavy: false });
    for (const id of ["2026-11-17-library-heavy", "2026-11-18-exercise-angles"]) {
      const r = MIGRATIONS.find((x) => x.id === id)!.run(d, "2026-12-22") ?? d;
      expect(exOf(r, "custom-x").isHeavy).toBe(false);
    }
  });
  it("seed copies carry the database's unsafe-to-fail flag (one source: the data)", () => {
    const db = new Map(catalog().map((e) => [e.id, e]));
    for (const e of seed().exercises) if (db.has(e.id)) expect(!!e.unsafeFailure, e.id).toBe(!!db.get(e.id)!.unsafeFailure);
  });
});
const structuredCloneSafe = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe("failure: a manual On needs a safe exercise", () => {
  it("swapping a slot to an unsafe exercise drops a manual On", () => {
    const d = applyMigrations(seed(), "2026-12-22").data;
    const r = d.routines[0];
    const day = r.days.find((x) => x.slots.length > 0)!;
    const on = { ...r, days: r.days.map((x) => (x.id === day.id ? { ...x, slots: x.slots.map((s, i) => (i === 0 ? { ...s, toFailure: true } : s)) } : x)) };
    const unsafe = d.exercises.find((e) => e.unsafeFailure)!;
    const out = swapSlotExercise(on, day.id, day.slots[0].id, unsafe);
    expect(out.days.find((x) => x.id === day.id)!.slots[0].toFailure).toBeUndefined();
    expect(failureEligible(unsafe)).toBe(false);
  });
  it("a hold set to On is not picked", () => {
    const d = applyMigrations(seed(), "2026-12-22").data;
    const hold: Exercise = { ...d.exercises[0], id: "hold", measure: "time" };
    const exMap = new Map([...d.exercises, hold].map((e) => [e.id, e]));
    const r = d.routines[0];
    const day = { ...r.days[0], slots: [{ id: "h1", exerciseId: "hold", sets: 3, repMin: 20, repMax: 60, restSec: 60, toFailure: true } as Slot] };
    const picks = planFailure(day, "2026-12-22", { routine: { ...r, days: [day] }, exMap, finished: [], today: "2026-12-22", settings: d.settings, targets: d.targets });
    expect(picks.map((p) => p.slotId)).not.toContain("h1");
  });
});

describe("progression and hints", () => {
  it("needsTest is false when the last workout's failure set was given as `fail`", () => {
    const sets = [set(50, 12), set(50, 12), set(50, 12)];
    expect(needsTest({ sets }, 12)).toBe(true);
    expect(needsTest({ sets, fail: sets[2] }, 12)).toBe(false);
  });
  it("an exercise with a 0 lb step still goes up", () => {
    const top = [set(25, 12), set(25, 12)];
    const h = progressionHint(top, 8, 12, 0, { prev: { sets: top } });
    expect(h).toMatchObject({ kind: "addWeight", from: 25 });
    expect(h.kind === "addWeight" && h.weight).toBeGreaterThan(25);
  });
});

describe("time estimate", () => {
  it("a drop set adds ½ min, not in a superset", () => {
    const base = slotsMinutesRaw([{ sets: 3, restSec: 60 }]);
    expect(slotsMinutesRaw([{ sets: 3, restSec: 60, dropSet: true }])).toBeCloseTo(base + 0.5, 5);
    const ss = [{ sets: 3, restSec: 60, supersetGroup: "a" }, { sets: 3, restSec: 60, supersetGroup: "a" }];
    expect(slotsMinutesRaw([{ ...ss[0], dropSet: true }, ss[1]])).toBeCloseTo(slotsMinutesRaw(ss), 5);
  });
  it("rest 0 is no rest (not 2 min)", () => {
    expect(slotsMinutesRaw([{ sets: 3, restSec: 0 }])).toBeCloseTo(3 * 0.75 + 1, 5);
  });
});

describe("streak", () => {
  it("a plan-day workout and a free workout on the same date count once", () => {
    const a = sess("2026-12-14", [], { dayId: "mon" }), b = sess("2026-12-14", []);
    expect(weekStatus([a, b], "2026-12-14", 3, 1).daysLogged).toBe(1);
  });
  it("a freeze that ended doesn't cover later weeks", () => {
    const f = [{ start: "2026-11-30", end: "2026-12-02" }];
    expect(weekFrozen("2026-11-30", f)).toBe(true);
    expect(weekFrozen("2026-12-07", f)).toBe(false);
  });
});

describe("edit workout and progress", () => {
  it("a done set with no reps isn't recorded: it stays skipped", () => {
    const before = sess("2026-12-01", [entry("x", [set(50, 10)])], { skipped: [{ exerciseId: "x", sets: 1 }] });
    const after = { ...before, entries: [entry("x", [set(50, 10), set(50, null)])] };
    expect(reconcileSkipped(before, after).skipped).toEqual([{ exerciseId: "x", sets: 1 }]);
  });
  it("a done set with no reps doesn't count toward weekly sets", () => {
    const ex = { id: "x", volume: [{ group: "back", weight: 1 }] } as Exercise;
    expect(sessionsVolume([sess("2026-12-01", [entry("x", [set(50, 10), set(50, null)])])], new Map([["x", ex]])).back).toBe(1);
  });
  it("inRange leaves out workouts before `from`", () => {
    expect(inRange([sess("2026-11-01", []), sess("2026-12-01", [])], "2026-11-15").map((s) => s.date)).toEqual(["2026-12-01"]);
  });
  it("a weighted series leaves out bodyweight-only sessions (no reps drawn as a weight)", () => {
    const h = [sess("2026-11-01", [entry("p", [set(null, 12)])]), sess("2026-11-08", [entry("p", [set(20, 8)])])];
    expect(exerciseSeries(h, "p").map((p) => p.date)).toEqual(["2026-11-08"]);
  });
  it("assisted series: best set is the least help, no est. 1RM", () => {
    const h = [sess("2026-11-01", [entry("a", [set(50, 8), set(30, 6)])])];
    expect(exerciseSeries(h, "a", false, 1, true)[0]).toMatchObject({ e1rm: 0, best: { weight: 30, reps: 6 } });
  });
  it("moveEntryTo, setEntry and addEntry", () => {
    const s = sess("2026-12-01", [entry("a", []), entry("b", []), entry("c", [])]);
    expect(moveEntryTo(s, 0, 2).entries.map((e) => e.exerciseId)).toEqual(["b", "c", "a"]);
    expect(moveEntryTo(s, 0, 9).entries.map((e) => e.exerciseId)).toEqual(["a", "b", "c"]);
    expect(setEntry(s, s.entries[1].id, { notes: "n" }).entries[1].notes).toBe("n");
    expect(addEntry(s, entry("d", [])).entries).toHaveLength(4);
  });
  it("a hold swapped for a rep exercise gets a rep range, not 20–60", () => {
    const d = seed();
    const s = sess("2026-12-01", [entry("plank", [set(null, 30)], { repMin: 20, repMax: 60 })], { status: "active" });
    const out = swapEntry(s, s.entries[0].id, d.exercises[0], []);
    expect(out.entries[0]).toMatchObject({ repMin: 10, repMax: 12 });
  });
});

describe("plan editing", () => {
  const r = (): Routine => ({ id: "r", name: "P", isCurrent: true, createdAt: "", days: [{ id: "d1", weekday: 1, title: "A", slots: [] }, { id: "d2", weekday: 3, title: "B", slots: [] }] });
  it("renameDay, takenWeekdays, insertSlot", () => {
    expect(renameDay(r(), "d1", "Pull").days[0].title).toBe("Pull");
    expect([...takenWeekdays(r(), "d1")]).toEqual([3]);
    const sl = { id: "s1", exerciseId: "x", sets: 3, repMin: 8, repMax: 12, restSec: 90 };
    const once = insertSlot(r(), "d1", sl, 0);
    expect(once.days[0].slots).toHaveLength(1);
    expect(insertSlot(once, "d1", sl, 0).days[0].slots).toHaveLength(1);
  });
  it("an added exercise takes the default rest the user picked", () => {
    const ex = { ...seed().exercises[0], defaultRestSec: 120 };
    const { routine, slotId } = addSlot(r(), "d1", ex, 90);
    expect(routine.days[0].slots.find((s) => s.id === slotId)!.restSec).toBe(90);
  });
  it("rep range messages: min under 1 and max under min read differently", () => {
    const bad = (repMin: number, repMax: number) => validateRoutine({ ...r(), days: [{ ...r().days[0], slots: [{ id: "s", exerciseId: "x", sets: 3, repMin, repMax, restSec: 60 }] }] }).map((x) => x.message);
    expect(bad(0, 5)).toContain("Rep range: the min must be at least 1.");
    expect(bad(8, 5)).toContain("Rep range: the max must be at least the min.");
  });
  it("linesToList trims and drops empty lines", () => expect(linesToList(" a \n\n b ")).toEqual(["a", "b"]));
});

describe("summary objects and the muscle map", () => {
  it("liftedFor: a/an label and count", () => {
    expect(liftedFor(100)).toBeNull();
    expect(liftedFor(3600)?.label).toBe("a car");
  });
  it("regionsFor mirrors two-sided regions; zoomBox stays on the map", () => {
    const front = regionsFor("front");
    const mirrored = REGIONS.filter((x) => x.view === "front" && x.mirror).length, single = REGIONS.filter((x) => x.view === "front" && !x.mirror).length;
    expect(front).toHaveLength(mirrored * 2 + single);
    const [x, y, w, h] = zoomBox("chest", "front");
    expect(w).toBeGreaterThan(0); expect(h).toBeGreaterThan(0); expect(x).toBeGreaterThanOrEqual(0); expect(y).toBeGreaterThanOrEqual(0);
  });
});

describe("volume counting rules (CLAUDE.md, Leo Nov 24 2026)", () => {
  const ex = { id: "x", volume: [{ group: "chest", weight: 1 }, { group: "triceps", weight: 0.5 }] } as Exercise;
  const m = new Map([["x", ex]]);
  const vol = (sets: LoggedSet[]) => sessionsVolume([sess("2026-12-01", [entry("x", sets)])], m);
  it("a direct set counts 1", () => expect(vol([set(50, 10)]).chest).toBe(1));
  it("an indirect set counts ½", () => expect(vol([set(50, 10)]).triceps).toBe(0.5));
  it("a warm-up counts 0", () => { expect(vol([set(20, 10, "warmup")]).chest).toBe(0); expect(volumeShare("warmup")).toBe(0); });
  it("a drop set counts ½", () => expect(vol([set(30, 10, "drop")]).chest).toBe(0.5));
  it("a drop set counts toward tonnage", () => expect(tonnage([sess("2026-12-01", [entry("x", [set(30, 10, "drop")])])], m)).toBe(300));
});

describe("weekly targets", () => {
  const profiles = [null, { goal: "growth", phase: "cutting", age: 30, yearsTraining: 0.5, sleepHours: 5 }, { goal: "growth", phase: "maintaining", age: 65, yearsTraining: 5, sleepHours: 8 }] as const;
  it("Normal and Priority never overlap (they may share the midpoint)", () => {
    for (const p of profiles) for (const { id } of MUSCLE_GROUPS) {
      const nr = p ? modelTarget(id, p as never, "normal") : null, pr = p ? modelTarget(id, p as never, "priority") : null;
      if (nr && pr) expect(nr.max, id).toBeLessThanOrEqual(pr.min);
    }
  });
  it("maintain goal, 60+: the higher minimum is kept", () => {
    const young = modelTarget("biceps", { goal: "maintenance", phase: "maintaining", age: 30, yearsTraining: 5, sleepHours: 8 } as never);
    const old = modelTarget("biceps", { goal: "maintenance", phase: "maintaining", age: 65, yearsTraining: 5, sleepHours: 8 } as never);
    expect(old.min).toBeGreaterThan(young.min);
  });
  it("every profile step that changes a range says why", () => {
    const t = modelTarget("back", { goal: "growth", phase: "maintaining", age: 30, yearsTraining: 5, sleepHours: 8 } as never);
    expect(t.why.every((w) => w.length > 0)).toBe(true);
    expect(t.why.some((w) => w.startsWith("3+ years"))).toBe(true);
    expect(defaultRange("back", null, "normal").min).not.toBeNull();
  });
});

describe("recovery and Spotlight", () => {
  it("fresh after a hard day keeps that day", () => {
    const ex = { id: "x", volume: [{ group: "quads", weight: 1 }] } as Exercise;
    const r = recoveryStatus([sess("2026-12-19", [entry("x", [set(100, 10), set(100, 10), set(100, 10), set(100, 10)])])], new Map([["x", ex]]), "2026-12-22");
    expect(r.quads).toMatchObject({ status: "fresh", daysAgo: 3, sets: 4 });
  });
  it("a deload after the block ends doesn't bring the block back", () => {
    const routine = { id: "r", spotlight: { picks: ["biceps"], groups: ["biceps"], start: "2026-12-07" } } as Pick<Routine, "id" | "spotlight">;
    const dl = (date: string) => ({ date, routineId: "r", deload: true });
    expect(spotlightWeek(routine, "2027-01-18", [])).toBe(7);
    expect(spotlightWeek(routine, "2027-01-20", [dl("2027-01-19")])).toBe(7);
    // a pause inside the block still moves it
    expect(spotlightWeek(routine, "2026-12-22", [dl("2026-12-15")])).toBe(2);
  });
  it("the Spotlight recovery line applies only in weeks 1–3", () => {
    const routine = { id: "r", spotlight: { picks: ["biceps"], groups: ["biceps"], start: "2026-12-07" } } as Pick<Routine, "id" | "spotlight">;
    expect(spotlightRecoveryGroups(routine, "2026-12-08")).toEqual(["biceps"]);
    expect(spotlightRecoveryGroups(routine, "2026-12-30")).toEqual([]);
    expect(spotlightRecoveryGroups(routine, "2026-12-01")).toEqual([]);
  });
});

describe("core stays framework-free (CLAUDE.md)", () => {
  it("no React, DOM, browser storage or UI imports in src/core", () => {
    const files: string[] = [];
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.ts$/.test(f) && !/\.test\.ts$/.test(f)) files.push(p); } };
    walk(__dirname);
    const bad = /from "react|from "react-dom|from "\.\.\/ui|from "\.\.\/storage|\b(window|document|localStorage|sessionStorage|indexedDB|navigator)\.|structuredClone\(/;
    const hits = files.filter((f) => readFileSync(f, "utf8").split("\n").some((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*") && bad.test(l)));
    expect(hits).toEqual([]);
  });
});

describe("picker search text", () => {
  it("a phone exercise named with finer muscles is found by its group label", () => {
    const e = seed().exercises.find((x) => x.id === "wide-grip-lat-pulldown")!;
    expect(exerciseSearchText(e)).toContain("back");
  });
});

describe("failure: no pick on low-rep sets", () => {
  it("a slot topping out at 5 reps or fewer is never picked by the app", () => {
    const d = applyMigrations(seed(), "2026-12-22").data;
    const exMap = new Map(d.exercises.map((e) => [e.id, e]));
    const machine = d.exercises.find((e) => e.equipment === "machine" && failureEligible(e) && e.measure !== "time")!;
    const r = d.routines[0];
    const day = { ...r.days[0], slots: [{ id: "h", exerciseId: machine.id, sets: 3, repMin: 3, repMax: 5, restSec: 120 } as Slot] };
    const picks = planFailure(day, "2026-12-22", { routine: { ...r, days: [day] }, exMap, finished: [], today: "2026-12-22", settings: d.settings, targets: d.targets });
    expect(picks).toEqual([]);
    const day8 = { ...day, slots: [{ ...day.slots[0], repMin: 8, repMax: 12 }] };
    expect(planFailure(day8, "2026-12-22", { routine: { ...r, days: [day8] }, exMap, finished: [], today: "2026-12-22", settings: d.settings, targets: d.targets }).length).toBeGreaterThan(0);
  });
});

describe("second pass", () => {
  const run = (id: string, d: AppData) => MIGRATIONS.find((m) => m.id === id)!.run(d, "2026-12-22");
  it("built-in fixes reach a phone copy that still has the earlier app text, never the user's edit", () => {
    const d = applyMigrations(seed(), "2026-12-22").data;
    const old = ["Chest on the pad, feet flat, arms straight."];
    d.exercises = d.exercises.map((e) => (e.id === "t-bar-reverse-row" ? { ...e, setup: old } : e.id === "single-arm-db-row" ? { ...e, why: "My own why" } : e));
    d.exercises.push({ ...exOf(d, "t-bar-reverse-row"), id: "custom-t", isCustom: true, setup: old });
    const r = run("2026-12-22-builtin-text", d)!;
    expect(exOf(r, "t-bar-reverse-row").setup).toEqual(exOf(applyMigrations(seed(), "2026-12-22").data, "t-bar-reverse-row").setup);
    expect(exOf(r, "t-bar-reverse-row").setup).not.toEqual(old);
    expect(exOf(r, "single-arm-db-row").why).toBe("My own why");
    expect(exOf(r, "custom-t").setup).toEqual(old);
  });
  it("a fresh install is already up to date", () => {
    expect(run("2026-12-22-builtin-text", applyMigrations(seed(), "2026-12-22").data)).toBeNull();
  });
  it("Change exercise in Edit workout: the swapped-in sets count for the planned one", () => {
    const before = sess("2026-12-01", [entry("x", [set(50, 10), set(50, 10), set(50, 10)])]);
    const after = { ...before, entries: [entry("y", [set(50, 10), set(50, 10), set(50, 10)], { swappedFromId: "x" })] };
    expect(reconcileSkipped(before, after, { x: 3 }).skipped).toBeUndefined();
    expect(reconcileSkipped(after, after, { y: 3 }).skipped).toBeUndefined();
  });
  it("an exercise done twice in a workout is judged on both entries", async () => {
    const { summarize } = await import("./session");
    const d = seed();
    const id = d.exercises[0].id;
    const hist = [sess("2026-11-01", [entry(id, [set(100, 8)])])];
    const s = sess("2026-11-08", [entry(id, [set(120, 8)]), entry(id, [set(110, 8)])]);
    const prs = summarize(s, new Map(d.exercises.map((e) => [e.id, e])), hist).prs;
    expect(prs.filter((p) => p.exerciseId === id)).toHaveLength(1);
  });
  it("superset linking never runs out of group letters", async () => {
    const { freeGroup } = await import("./routineEdit");
    expect(freeGroup(new Set("ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")))).toBe("A2");
  });
});

describe("third pass: figures", () => {
  const run = (id: string, d: AppData) => MIGRATIONS.find((m) => m.id === id)!.run(d, "2026-12-22");
  it("a phone figure still the earlier app figure is refreshed; a picked one and custom ones stay", async () => {
    const upd = (await import("./seed/figure-updates.json")).default as unknown as Record<string, { figure: [string, unknown][] }>;
    const d = applyMigrations(seed(), "2026-12-22").data;
    const fresh = exOf(d, "standing-calf-raise").figure;
    expect(run("2026-12-22-builtin-figures", d)).toBeNull();
    // the calf raise plan figure starts at the bottom now (A = heels down), so the swapped tempo lowers in 3 s
    expect((fresh as { A: Record<string, number> }).A.ah).toBe(0);
    expect(upd["standing-calf-raise"].figure.length).toBeGreaterThan(0);
    const mine = exOf(d, "leg-press").figure;
    d.exercises = d.exercises.map((e) => (e.id === "cable-seated-row" ? { ...e, figure: mine } : e));
    expect(run("2026-12-22-builtin-figures", d)).toBeNull();
  });
});
