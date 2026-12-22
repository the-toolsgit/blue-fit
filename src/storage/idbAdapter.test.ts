import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { IdbAdapter } from "./idbAdapter";
import { DexieAdapter } from "./dexieAdapter";
import { buildSeed } from "../core/seed";
import type { Session } from "../core/types";

const session = (id: string): Session => ({ id, date: "2026-11-14", title: "Back & Biceps", startedAt: "2026-11-14T10:00:00.000Z", finishedAt: "2026-11-14T11:00:00.000Z", status: "finished", source: "app",
  entries: [{ id: "e", exerciseId: "t-bar-reverse-row", restSec: 120, sets: [{ id: "s", type: "working", weight: 90, reps: 12, done: true }] }] });

describe("IdbAdapter", () => {
  it("reads everything an earlier (Dexie) version of the app stored", async () => {
    const name = "old-" + Math.random();
    const old = new DexieAdapter(name);
    await old.init(buildSeed);
    await old.put("sessions", session("s1"));
    const s = await old.getSettings();
    await old.saveSettings({ ...s, restDefaultSec: 90 });
    await old.setMeta("migrations", ["x"]);
    (old as unknown as { db: { close(): void } }).db.close();

    const db = new IdbAdapter(name);
    await db.init(() => { throw new Error("must not reseed"); });
    expect(await db.all("exercises")).toHaveLength(35);
    expect((await db.all("sessions"))[0].entries[0].sets[0].weight).toBe(90);
    expect((await db.getSettings()).restDefaultSec).toBe(90);
    expect(await db.getMeta("migrations")).toEqual(["x"]);
    // meta written in the same transaction as the data (import: the migrations list)
    await db.replaceAll(await db.exportAll(), { migrations: ["a", "b"] });
    expect(await db.getMeta("migrations")).toEqual(["a", "b"]);
  });
  it("opens a version-11 phone database (with body scans) at 12: scans store gone, data kept", async () => {
    const name = "v11-" + Math.random();
    const raw = await new Promise<IDBDatabase>((ok, fail) => {
      const r = indexedDB.open(name, 11);
      r.onupgradeneeded = () => {
        const db = r.result;
        for (const [t, k] of [["exercises", "id"], ["routines", "id"], ["sessions", "id"], ["targets", "group"], ["jefitAliases", "jefitName"], ["bodyScans", "id"], ["kv", "key"]]) db.createObjectStore(t, { keyPath: k });
        const seed = buildSeed();
        const tx = r.transaction!;
        for (const e of seed.exercises) tx.objectStore("exercises").put(e);
        for (const x of seed.routines) tx.objectStore("routines").put(x);
        tx.objectStore("sessions").put(session("s1"));
        tx.objectStore("bodyScans").put({ id: "b1", date: "2026-11-24T08:00" });
        tx.objectStore("kv").put({ key: "settings", value: { ...seed.settings, restDefaultSec: 75, heightCm: 180 } });
        tx.objectStore("kv").put({ key: "meta:migrations", value: ["x"] });
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => fail(r.error);
    });
    raw.close();
    const db = new IdbAdapter(name);
    await db.init(() => { throw new Error("must not reseed"); });
    expect(await db.all("exercises")).toHaveLength(35);
    expect((await db.all("sessions"))[0].id).toBe("s1");
    expect((await db.getSettings()).restDefaultSec).toBe(75);
    expect(await db.getMeta("migrations")).toEqual(["x"]);
    expect("bodyScans" in (await db.exportAll())).toBe(false);
    const names = await new Promise<string[]>((ok) => { const r = indexedDB.open(name); r.onsuccess = () => { ok([...r.result.objectStoreNames]); r.result.close(); }; });
    expect(names).not.toContain("bodyScans");
  });
  it("seeds a new database once, writes through, replaces atomically", async () => {
    const db = new IdbAdapter("new-" + Math.random());
    await db.init(buildSeed);
    expect(await db.all("routines")).toHaveLength(1);
    await db.put("sessions", session("a"));
    await db.putMany("sessions", [session("b"), session("c")]);
    await db.remove("sessions", "b");
    expect((await db.all("sessions")).map((x) => x.id).sort()).toEqual(["a", "c"]);
    await db.setMeta("restTimer", { endsAt: 1 });
    await db.setMeta("k", 1); await db.setMeta("k", undefined);
    expect(await db.getMeta("k")).toBeUndefined();
    await db.init(buildSeed);
    expect(await db.all("sessions")).toHaveLength(2);
    const data = await db.exportAll();
    await db.replaceAll({ ...data, sessions: [] });
    expect(await db.all("sessions")).toHaveLength(0);
    expect(await db.all("exercises")).toHaveLength(35);
    expect(await db.getMeta("restTimer")).toBeUndefined();
    // meta written in the same transaction as the data (import: the migrations list)
    await db.replaceAll(await db.exportAll(), { migrations: ["a", "b"] });
    expect(await db.getMeta("migrations")).toEqual(["a", "b"]);
  });
  it("replaceAll is all or nothing: a bad row leaves the old data", async () => {
    const db = new IdbAdapter("aon-" + Math.random());
    await db.init(buildSeed);
    await db.put("sessions", session("good"));
    const d = await db.exportAll();
    const bad = { ...d, sessions: [session("n1"), { ...session("x"), id: undefined as unknown as string }] };
    await expect(db.replaceAll(bad)).rejects.toBeTruthy();
    expect((await db.all("sessions")).map((x) => x.id)).toEqual(["good"]);
  });
  it("init never clears saved workouts when the exercises are missing", async () => {
    const name = "noex-" + Math.random();
    const db = new IdbAdapter(name);
    await db.init(buildSeed);
    await db.put("sessions", session("keep"));
    for (const e of await db.all("exercises")) await db.remove("exercises", e.id);
    const again = new IdbAdapter(name);
    await again.init(buildSeed);
    expect((await again.all("sessions")).map((x) => x.id)).toEqual(["keep"]);
    expect(await again.all("exercises")).toHaveLength(35);
  });
  it("keeps the rest timer through launch migrations, clears it on import", async () => {
    const db = new IdbAdapter("rt-" + Math.random());
    await db.init(buildSeed);
    await db.setMeta("restTimer", { endsAt: 1 });
    await db.replaceAll(await db.exportAll(), { migrations: ["m"] }, { keepRestTimer: true });
    expect(await db.getMeta("restTimer")).toEqual({ endsAt: 1 });
    await db.replaceAll(await db.exportAll());
    expect(await db.getMeta("restTimer")).toBeUndefined();
  });
  it("an accent that no longer exists loads as blue", async () => {
    const db = new IdbAdapter("acc-" + Math.random());
    await db.init(buildSeed);
    await db.saveSettings({ ...(await db.getSettings()), accent: "green" as never });
    expect((await db.getSettings()).accent).toBe("blue");
  });
  it("a write whose transaction is lost (iOS background) runs once more and is saved", async () => {
    const db = new IdbAdapter("retry-" + Math.random());
    await db.init(buildSeed);
    const conn = await (db as unknown as { db(): Promise<IDBDatabase> }).db();
    const real = conn.transaction.bind(conn);
    let first = true;
    conn.transaction = ((names: string | string[], mode?: IDBTransactionMode) => {
      const tx = real(names, mode);
      if (first) {
        first = false;
        const os = tx.objectStore.bind(tx);
        tx.objectStore = ((n: string) => { const st = os(n); const put = st.put.bind(st); st.put = ((v: unknown) => { const r = put(v); tx.abort(); return r; }) as typeof st.put; return st; }) as typeof tx.objectStore;
      }
      return tx;
    }) as typeof conn.transaction;
    await db.put("sessions", session("retried"));
    expect((await db.all("sessions")).map((x) => x.id)).toContain("retried");
  });
});
