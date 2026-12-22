// Versioned JSON backup format. Validates strictly; refuses bad data with a clear message.
import { z } from "zod";
import { ACCENTS, type AppData } from "../types";

export const APP_ID = "blue-fit";
/** 2 (Nov 24 2026): added body scans (removed Dec 9 2026; older backups that have them still import, without them).
 *  3 (Dec 22 2026): the done-migrations list (`migrations`) and `settings.deloadBefore`; formats 1–2 still import.
 *  Bump it whenever a field is added, so an older app refuses a newer file instead of dropping the field silently. */
export const SCHEMA_VERSION = 3;

const group = z.enum(["back", "biceps", "triceps", "sideDelts", "rearDelts", "traps", "frontDelts", "chest", "quads", "hamstrings", "adductors", "calves", "glutes", "forearms", "abs", "neck"]);
const str = z.string();
const strs = z.array(z.string());
/** A real calendar date (YYYY-MM-DD that exists) */
const realDate = (s: string) => { const d = new Date(`${s}T00:00:00Z`); return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };
const dateStr = str.regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD").refine(realDate, "not a real date");
/** A timestamp the app can read (ISO date-time) */
const timeStr = str.refine((s) => !isNaN(Date.parse(s)), "not a valid date and time");
/** A number the app's own settings can produce out of range is brought into range, not refused (one bad value must
 *  never block a whole restore) */
const clamped = (lo: number, hi: number) => z.number().transform((n) => Math.min(hi, Math.max(lo, n)));

export const exerciseSchema = z.object({
  id: str.min(1), name: str.min(1), aliases: strs, muscles: strs, secondaryMuscles: strs,
  volume: z.array(z.object({ group, weight: z.union([z.literal(1), z.literal(0.5)]) })),
  equipment: z.enum(["barbell", "smith", "fixedBar", "dumbbell", "cable", "machine", "plateMachine", "bodyweight", "other"]),
  loadMode: z.enum(["perSide", "total", "perHand"]), singleSleeve: z.boolean().optional(), failureLastSet: z.boolean().optional(),
  isHeavy: z.boolean(), compound: z.boolean().optional(), angles: z.record(z.string(), z.string()).optional(), jobs: z.record(z.string(), z.union([z.string(), z.array(z.string())])).optional(), stretch: z.array(group).optional(), bodyRegion: z.enum(["upper", "lower"]),
  why: str, setup: strs, form: strs, tips: strs, avoid: strs, rangeOfMotion: str, tempo: str,
  defaultRestSec: z.number().int().min(0).max(1800), incrementLb: z.number().min(0).max(100),
  figure: z.object({ v: z.literal("f").optional(), base: z.record(str, z.unknown()), A: z.record(str, z.number()), B: z.record(str, z.number()), props: z.array(z.record(str, z.unknown())).optional() }).nullable(),
  isCustom: z.boolean(), archived: z.boolean(),
  heavyWhy: str.optional(), unsafeFailure: z.boolean().optional(), formerIds: strs.optional(),
  preferred: z.object({ goals: strs, why: str }).optional(), nippard: z.object({ tier: str, src: str }).optional(), measure: z.enum(["reps", "time"]).optional(), assisted: z.boolean().optional(),
});

const slotSchema = z.object({
  id: str.min(1), exerciseId: str.min(1), sets: z.number().int().min(1).max(20), repMin: z.number().int().min(1), repMax: z.number().int().min(1),
  restSec: z.number().int().min(0).max(1800), supersetGroup: str.optional(), notes: str.optional(), whyOverride: str.optional(), tipsOverride: strs.optional(), toFailure: z.boolean().optional(), dropSet: z.boolean().optional(),
});
const targetSchema = z.object({
  group, min: z.number().nullable(), max: z.number().nullable(), angles: str.optional(), gap: str.optional(), note: str.optional(), off: z.boolean().optional(), priority: z.boolean().optional(), maintain: z.boolean().optional(), acceptedBelow: z.boolean().optional(),
});
export const routineSchema = z.object({
  id: str.min(1), name: str.min(1), isCurrent: z.boolean(), createdAt: str, rules: z.array(z.object({ title: str, text: str })).optional(),
  days: z.array(z.object({ id: str.min(1), weekday: z.number().int().min(0).max(6).nullable(), title: str, slots: z.array(slotSchema) })),
  targets: z.array(targetSchema).optional(),
  // Spotlight block (Dec 7 2026)
  spotlight: z.object({ picks: z.array(str), groups: z.array(group), start: str.regex(/^\d{4}-\d{2}-\d{2}$/) }).optional(),
  // How Build my plan made it (Nov 23 2026)
  build: z.object({
    version: str, at: str, goal: z.enum(["growth", "strength", "endurance", "maintenance"]), phase: str.optional(),
    trainDays: z.array(z.number().int()), maxMinutes: z.number(), restSec: z.number(), seed: z.number(), avoid: z.array(str), spotlight: z.array(str).optional(),
    targets: z.array(targetSchema), built: z.array(z.object({ weekday: z.number().int().nullable(), title: str, slots: z.array(z.tuple([str, z.number()])) })),
  }).optional(),
});
const setSchema = z.object({
  id: str.min(1), type: z.enum(["warmup", "working", "drop", "failure"]),
  weight: z.number().min(0).max(5000).nullable(), reps: z.number().int().min(0).max(1000).nullable(),
  done: z.boolean(), rir: z.number().min(0).max(10).nullable().optional(), completedAt: str.nullable().optional(),
});
export const sessionSchema = z.object({
  id: str.min(1), date: dateStr, title: str,
  routineId: str.optional(), dayId: str.optional(), startedAt: str, finishedAt: str.nullable().optional(),
  status: z.enum(["active", "finished"]), notes: str.optional(), source: z.enum(["app", "jefit"]), importKey: str.optional(), deload: z.boolean().optional(),
  skipped: z.array(z.object({ exerciseId: str.min(1), sets: z.number().int().min(1) })).optional(),
  entries: z.array(z.object({
    id: str.min(1), exerciseId: str.min(1), swappedFromId: str.optional(), slotId: str.optional(), supersetGroup: str.optional(),
    restSec: z.number().int().min(0).max(1800), repMin: z.number().int().optional(), repMax: z.number().int().optional(), notes: str.optional(), toFailure: z.boolean().optional(), failWhy: strs.optional(), extraSet: strs.optional(),
    suggestExtra: strs.optional(), suggestFailure: strs.optional(), plannedSets: z.number().int().min(0).optional(),
    sets: z.array(setSchema),
  })),
});
const settingsSchema = z.object({
  units: z.enum(["lb", "kg"]).catch("lb"), restDefaultSec: clamped(0, 1800).pipe(z.number().int()), autoStartRest: z.boolean(), sound: z.boolean(), keepAwake: z.boolean(), deloadSuggestions: z.boolean().default(true), progressionHints: z.boolean().default(true), autoAdjust: z.boolean().default(true), glow: z.boolean().optional().catch(undefined),
  theme: z.enum(["system", "light", "dark"]), accent: z.enum(ACCENTS).catch("blue"), look: z.enum(["neon", "gray"]).optional().catch(undefined),
  profile: z.object({ goal: z.enum(["growth", "strength", "endurance", "maintenance"]), phase: z.enum(["cutting", "maintaining", "bulking"]),
    age: clamped(10, 100).nullable(), yearsTraining: clamped(0, 80).nullable(), sleepHours: clamped(0, 16).nullable(),
    born: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), liftingSince: z.string().regex(/^\d{4}-\d{2}$/).nullable().optional() }).nullable().optional(), weekStartDay: z.number().int().min(0).max(6).default(6),
  deload: z.object({ start: str, end: str }).nullable().optional(), deloadDismissedAt: str.nullable().optional(), deloadBefore: z.object({ deload: z.object({ start: str, end: str }).nullable(), dismissedAt: str.nullable() }).nullable().optional(), streakFreezes: z.array(z.object({ start: str, end: str.nullable() })).optional(),
  plates: z.array(z.object({ weight: z.number().positive(), pairs: z.number().int().min(0).max(50) })),
});

export const appDataSchema = z.object({
  exercises: z.array(exerciseSchema), routines: z.array(routineSchema), sessions: z.array(sessionSchema),
  targets: z.array(targetSchema), settings: settingsSchema,
  jefitAliases: z.array(z.object({ jefitName: str.min(1), exerciseId: str.nullable() })),
});

/** `migrations`: the ids already done on the phone that made it (format 3), so an import never re-runs them */
export const backupSchema = z.object({ app: z.literal(APP_ID), schemaVersion: z.number().int(), exportedAt: timeStr, migrations: strs.optional(), data: appDataSchema });
export type Backup = z.infer<typeof backupSchema>;

/** `migrations`: the done-migrations list from meta (pass it, so importing this backup changes nothing) */
export function buildBackup(data: AppData, now: Date, migrations?: string[]): Backup {
  return { app: APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: now.toISOString(), ...(migrations ? { migrations } : {}), data };
}

export type ParseResult = { ok: true; backup: Backup; counts: { sessions: number; exercises: number; routines: number } } | { ok: false; error: string };

/** Parse and validate a backup file. Checks references (sessions → exercises) too. */
export function parseBackup(text: string): ParseResult {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: "This file isn't valid JSON." }; }
  if (typeof raw !== "object" || raw === null || (raw as { app?: unknown }).app !== APP_ID) return { ok: false, error: "This isn't a Blue Fit backup file." };
  const v = (raw as { schemaVersion?: unknown }).schemaVersion;
  if (typeof v !== "number" || !Number.isInteger(v)) return { ok: false, error: "This backup file is damaged: it has no format number." };
  if (v > SCHEMA_VERSION) return { ok: false, error: `This backup is from a newer version of Blue Fit (format ${v}). Update the app first.` };
  const r = backupSchema.safeParse(migrate(raw as Record<string, unknown>));
  if (!r.success) {
    const i = r.error.issues[0];
    return { ok: false, error: `The file has invalid data at "${i.path.join(".")}": ${i.message}.` };
  }
  const d = r.data.data;
  const ids = new Set(d.exercises.map((e) => e.id));
  for (const s of d.sessions) for (const e of s.entries) if (!ids.has(e.exerciseId)) return { ok: false, error: `Workout on ${s.date} uses an unknown exercise "${e.exerciseId}".` };
  for (const rt of d.routines) for (const day of rt.days) for (const sl of day.slots) if (!ids.has(sl.exerciseId)) return { ok: false, error: `Routine "${rt.name}" uses an unknown exercise "${sl.exerciseId}".` };
  if (d.routines.filter((x) => x.isCurrent).length > 1) return { ok: false, error: "More than one routine is marked current." };
  // Ids are the storage keys: a repeated id would silently overwrite a record on import
  for (const [what, list] of [["exercise", d.exercises], ["routine", d.routines], ["workout", d.sessions]] as const) {
    const seen = new Set<string>();
    for (const x of list) { if (seen.has(x.id)) return { ok: false, error: `Two ${what}s have the same id "${x.id}".` }; seen.add(x.id); }
  }
  return { ok: true, backup: r.data, counts: { sessions: d.sessions.length, exercises: d.exercises.length, routines: d.routines.length } };
}

/** Upgrade older backup formats to the current one. Versions 1 and 2 read the same now: body scans
 *  (format 2) and height/sex/units in settings are dropped on parse. */
function migrate(raw: Record<string, unknown>): Record<string, unknown> {
  return stripRemovedGroups(raw);
}

/** Muscle groups the app no longer has (rotator cuff, removed Nov 18 2026): dropped from exercises and targets of
 *  older backups so they still import. */
const REMOVED_GROUPS = new Set(["rotatorCuff"]);
function stripRemovedGroups(raw: Record<string, unknown>): Record<string, unknown> {
  const d = raw.data as Record<string, unknown> | undefined;
  if (!d || typeof d !== "object") return raw;
  const ok = (g: unknown) => !REMOVED_GROUPS.has(g as string);
  const exercises = Array.isArray(d.exercises) ? d.exercises.map((e: any) => (e && Array.isArray(e.volume)
    ? { ...e, volume: e.volume.filter((v: any) => ok(v?.group)), stretch: Array.isArray(e.stretch) ? e.stretch.filter(ok) : e.stretch,
        secondaryMuscles: Array.isArray(e.secondaryMuscles) ? e.secondaryMuscles.filter((m: unknown) => m !== "Rotator cuff") : e.secondaryMuscles }
    : e)) : d.exercises;
  const targets = Array.isArray(d.targets) ? d.targets.filter((t: any) => ok(t?.group)) : d.targets;
  return { ...raw, data: { ...d, exercises, targets } };
}
