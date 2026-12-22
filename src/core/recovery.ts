// Recovery status per muscle group, for the muscle map. Display only. Counted in whole days (workout dates),
// because people train at about the same time each day.
// A "hard day" for a muscle = ≥ 4 fractional working/failure sets that day (indirect sets count ½).
//   A Spotlight muscle's line is 3: its daily dose in weeks 1–3 (§5.28), so daily work never reads as fresh (Dec 13 2026);
//   only while weeks 1–3 run (spotlightRecoveryGroups), otherwise the usual line.
//   Full rest days per muscle come from the muscle database (2 for back, quads, hamstrings, glutes; 1 for the rest):
//   recovering on the hard day and its rest days, then fresh. A slower-recovery reason: partly recovered one day more.
//   Slower recovery (age 40+, sleep under 6 h, or a ★ key lift set to failure for that muscle that day):
//   partly recovered one day longer. It never blocks training.
// Basis: 48–72 h for performance to come back (Morán-Navarro 2017; Korak 2015); training a muscle every 48–72 h is
// common and works (Schoenfeld 2016, 2019). The 4-set line and the +1 day are *judgment*.
import { MUSCLE_DB, PROFILE_RULES, profileStep, restDaysOf, RULES } from "./muscles";
import { MUSCLE_GROUPS, type Exercise, type MuscleGroup, type ProfileDraft, type Session } from "./types";
import { volumeShare } from "./volume";
import { failureSet } from "./effort";
import { SPOTLIGHT_SETS } from "./spotlight";
import { daysBetween } from "./util";

export type Recovery = "recovering" | "partial" | "fresh";
export const HARD_SETS = RULES.hardSets.value;
/** The line for a Spotlight muscle: its smallest daily dose */
export const SPOTLIGHT_HARD_SETS = Math.min(HARD_SETS, SPOTLIGHT_SETS.early);
/** Days to look back: the longest rest in the database, the hard day itself and one slower-recovery day */
const WINDOW = Math.max(...MUSCLE_DB.map((m) => m.restDays.value)) + 2;

export interface MuscleRecovery {
  status: Recovery;
  /** Sets on the hard day behind the status (0 when fresh with no hard day) */
  sets: number;
  /** Days ago of that hard day: the most recent one when fresh (null = none in the last 4 days) */
  daysAgo: number | null;
  /** Why it stays partly recovered one more day */
  slower: string[];
}

/** Profile reasons that slow recovery by one day. */
export function slowRecovery(p: ProfileDraft | null | undefined): string[] {
  // Profile steps marked extraDay in the muscle database (age 40+, sleep under 6 h)
  const why: string[] = [];
  const age = profileStep(PROFILE_RULES.age, p?.age), sleep = profileStep(PROFILE_RULES.sleepHours, p?.sleepHours);
  // Labels from the database steps ("age 40+", "sleep under 6 h")
  if (age?.extraDay) why.push(`age ${age.from}+`);
  if (sleep?.extraDay) why.push(`sleep under ${sleep.under} h`);
  return why;
}

export function recoveryStatus(sessions: Session[], exMap: Map<string, Exercise>, today: string, profile?: ProfileDraft | null, spotlight: MuscleGroup[] = []): Record<MuscleGroup, MuscleRecovery> {
  // sets[k][group], keyFail[k] = groups hit directly by a ★ key lift failure set, k = days ago (0–4)
  const sets = Array.from({ length: WINDOW + 1 }, () => new Map<MuscleGroup, number>());
  const keyFail = Array.from({ length: WINDOW + 1 }, () => new Set<MuscleGroup>());
  for (const s of sessions) {
    if (s.status !== "finished") continue;
    const k = daysBetween(s.date, today);
    if (k < 0 || k > WINDOW) continue;
    for (const e of s.entries) {
      const ex = exMap.get(e.exerciseId);
      if (!ex) continue;
      // The failure set: marked, or the last set when the app or Edit plan picked failure (toFailure)
      const f = failureSet(e, s.deload);
      for (const x of e.sets) {
        if (!x.done || !volumeShare(x.type)) continue;
        for (const v of ex.volume) {
          sets[k].set(v.group, (sets[k].get(v.group) ?? 0) + v.weight * volumeShare(x.type));
          if (ex.isHeavy && x === f && v.weight === 1) keyFail[k].add(v.group);
        }
      }
    }
  }
  const base = slowRecovery(profile);
  const rank: Record<Recovery, number> = { fresh: 0, partial: 1, recovering: 2 };
  return Object.fromEntries(MUSCLE_GROUPS.map(({ id }) => {
    let best: MuscleRecovery = { status: "fresh", sets: 0, daysAgo: null, slower: [] };
    // Full rest days from the muscle database (2 big muscles, 1 the rest): recovering on the day itself and the rest
    // days, then fresh; a slower-recovery reason keeps it partly recovered one more day
    const R = restDaysOf(id), hard = spotlight.includes(id) ? SPOTLIGHT_HARD_SETS : HARD_SETS;
    for (let k = 0; k <= WINDOW; k++) {
      const n = sets[k].get(id) ?? 0;
      if (n < hard) continue;
      const slower = [...base, ...(keyFail[k].has(id) ? ["★ key lift to failure"] : [])];
      const status: Recovery = k <= R ? "recovering" : k === R + 1 && slower.length ? "partial" : "fresh";
      // (fresh keeps the most recent hard day in the window, so the map never says "no hard day lately" after one)
      if (rank[status] > rank[best.status] || (best.daysAgo == null && status === best.status)) best = { status, sets: n, daysAgo: k, slower: status === "partial" ? slower : [] };
    }
    return [id, best];
  })) as Record<MuscleGroup, MuscleRecovery>;
}
