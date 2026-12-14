import { describe, expect, it } from "vitest";
import { buildSeed } from "./seed";
import { createSessionFromDay, swapEntry } from "./session";
import type { Session } from "./types";

describe("an exercise's note stays until it's removed", () => {
  const seed = buildSeed(), r = seed.routines[0], day = r.days.find((d) => d.slots.length)!;
  const exMap = new Map(seed.exercises.map((e) => [e.id, e])), id = day.slots[0].exerciseId;
  const past = (date: string, notes?: string, deload?: boolean): Session => ({ id: date, date, title: "", startedAt: `${date}T10:00:00Z`, status: "finished", source: "app", deload,
    entries: [{ id: date, exerciseId: id, restSec: 120, notes, sets: [{ id: "a", type: "working", weight: 100, reps: 10, done: true }] }] });
  const start = (h: Session[]) => createSessionFromDay(r, day, exMap, h, new Date("2026-12-14T10:00:00Z"));
  it("comes along to the next workout, on that exercise only", () => {
    const s = start([past("2026-12-01"), past("2026-12-07", "seat 4")]);
    expect(s.entries[0].notes).toBe("seat 4");
    expect(s.entries.slice(1).every((e) => !e.notes)).toBe(true);
    expect(swapEntry(s, s.entries[0].id, seed.exercises.find((e) => e.id !== id)!, []).entries[0].notes).toBeUndefined();
  });
  it("removed last time (a deload week too): gone", () => {
    expect(start([past("2026-12-01", "seat 4"), past("2026-12-07")]).entries[0].notes).toBeUndefined();
    expect(start([past("2026-12-01", "seat 4"), past("2026-12-07", undefined, true)]).entries[0].notes).toBeUndefined();
  });
});
