# Spotlight: build plan

Status: **approved by Leo (Dec 7 2026); every proposal accepted.** Not built yet. Rules come from `docs/plans/focus-block.md` (all decided Dec 7 2026).

## 1. Goals
**Why:** some muscles don't grow on a normal split, even after years of training (Jeff Nippard's biceps). Training them almost every day for a few weeks grew Jeff's arms ¾ inch in 30 days. The gain was real muscle, and he kept it afterwards.

**What we want:**
1. A user can pick a stubborn muscle group (or two) and give it 6 weeks of near-daily training with rising sets.
2. The rest of the body **keeps growing** toward the user's goal, at the low end of each target.
3. It feels like part of Blue Fit: same builder, same plan screens, same logger, same look.
4. Nothing else in the app breaks: traditional plans, history, backups and checks work exactly as before.

**Success looks like:** Leo builds a Spotlight plan for Arms in under a minute. On every training day his arm exercises come first, with 3 sets in weeks 1–3 and 4 sets in weeks 4–6. In week 1 every set stops 2–3 reps short; from week 2 the app picks failure sets. The Plan check passes. After week 6 the app suggests a deload (if that setting is on), and he can switch the Spotlight or go back to a traditional plan.

## 2. How it fits in the app
- Spotlight is **a kind of plan**, not a new tab. A Spotlight plan is a normal routine with one extra field, so Today, the Plan tab, the logger, History and Progress show it like any other plan.
- **Build my plan** gets one new step. The generator builds the rest of the body as today, and Spotlight exercises go on every training day, first in the day.
- Spotlight muscles have their own rules for:
  - weekly range
  - recovery
  - failure timing
  - day order
  - set trimming

  Every other muscle and every other rule is untouched.
- It all lives in `src/core` as pure functions, so it carries over to the native app.

## 3. How

### 3.1 Data
- `core/types.ts`: `Routine.spotlight?: { pick: string; groups: MuscleGroup[]; start: string /* first day of week 1 */ }`. Also add the Spotlight inputs to `PlanBuild`, so a plan rebuilt with the same inputs comes out the same.
- `core/seed/spotlight.json`: the picks and their muscles (data, not code). Arms = biceps + triceps; Shoulders = front + side + rear delts; Back = back; single picks: chest, traps, quads, hamstrings, glutes, calves, forearms, abs, neck, adductors. Arms, Shoulders and Back are picked alone; otherwise up to 2 single picks.
- **Backups:** add `spotlight` and the new `build` fields to `routineSchema` in `core/io/exportFormat.ts`. Today zod drops unknown keys, so without this they'd be lost on import. Older backups import unchanged (the fields are optional), and there's no migration.
- Named constants in `core/spotlight.ts` (listed in APP_SPEC §5.27):
  - `SPOTLIGHT_WEEKS = 6`
  - `SPOTLIGHT_SETS = { 1–3: 3, 4–6: 4 }`
  - `SPOTLIGHT_EASY_WEEKS = 1`
  - `SPOTLIGHT_MAX_SETS = 4`

### 3.2 Core logic (new `core/spotlight.ts`, pure, tested)
- `spotlightWeek(routine, date)` → 1–6, or null.
- `isSpotlight(routine, group, date)`: the one helper every exemption calls.
- `slotSetsOn(slot, routine, date)`: the sets a slot really has that week. For a Spotlight slot it's 3 (weeks 1–3) or 4 (weeks 4–6); otherwise `slot.sets`.
  - Spotlight slots **store 4 sets**, so the time estimate and the workout length always hold for the hardest weeks.
  - These read `slotSetsOn` instead of `slot.sets`:
    - the logger (`createSessionFromDay`)
    - the Plan check
    - `projectedWeek`
    - `planExtraSets`
- `spotlightRange(routine, group)`: the Spotlight muscle's own higher weekly range = (sets per day in weeks 1–3) to (sets per day in weeks 4–6) × the number of training days that have it, indirect sets included as ½.

### 3.3 Builder
**New step after Goal: "Type"** (`ui/screens/PlanWizard.tsx`)
- Traditional or Spotlight. Choosing Spotlight slides the picks open right below: smooth and minimal, in the same style as the other steps, with no motion under reduced motion. Tap targets are 44 px or larger.
- The user still chooses days, length, rest and targets. In the Targets step, the other muscles start at **the low end of their normal range** (adjustable as today). Spotlight muscles show their Spotlight range.

**Generator** (`core/generator.ts`)
1. Build the rest of the body as today, aiming at the low end of each target.
2. On **every training day**, add **1 exercise per Spotlight muscle**, first in the day; **Shoulders: 2 delt exercises a day**, rotating front, side and rear so each gets its share.
3. **Variety:** a different exercise each training day, rotating through every angle of the muscle (`JOBS`). The same exercise twice in a week only when the library has nothing else for that angle.
4. **Lower back (Back pick):** `back` is one muscle in the app, and the lower back is one of its angles. Exercises whose back angle is the lower back go only on days at least 3 days apart, which keeps its 2 rest days. Lats and upper-back exercises go on every training day.
5. **Workout size:** about 6 exercises a workout in a Spotlight plan, no more than 4 sets each (Leo).
6. **The existing passes must not undo Spotlight.** In every pass, Spotlight slots:
   - **day order:** rank first in every day (pass 9 / `rank`)
   - **even days and polish:** never move to another day (pass 6, `polish`)
   - **time:** never lose sets (pass 7). Time is taken from the other muscles, never below their minimum; if the day still doesn't fit, a conflict says so.
   - **ceilings:** use the Spotlight range, not the normal max
   - **nothing left out / every angle:** unchanged
7. **`planConflicts`:** the `max-<group>` and angles conflicts use the Spotlight range for Spotlight muscles. New lines: "Spotlight needs at least 4 training days" and too little time for the Spotlight on a day.
- **Swaps:** they already keep the angle (`swapOptions` filters by main muscle and a shared angle). The only change: for a Spotlight slot, the swap list also leaves out exercises already used that week for the same muscle.

- **Exercises per day** (Leo, Dec 7 2026): 7 at most with the Spotlight ones. The rest-of-body build gets `maxExercises` = 7 − Spotlight exercises that day and then prefers multi-muscle lifts; drop sets save time next; if it still can't fit, the check screen tells the user to change the setup.

- **Fewer exercises** (Leo, Dec 7 2026, details and the superset table in focus-block.md): cap 6 a day with Spotlight ones; small muscles (neck, forearms, abs, adductors, calves) at about ⅓ of normal, every angle kept; supersets only within one gym spot (`supersetOk`), isolation lifts, different muscles; time saved goes back to muscles under their minimum. Time estimate: a superset rests once per round (`slotsMinutes`, APP_SPEC to update).

- **Maintain** (Leo, Dec 7 2026): `VolumeTarget.maintain?: boolean` (backup schema too), `Priority` gains "maintain", `defaultRange(g, p, "maintain")` = ⌈Normal min ÷ 3⌉, ≥ 2 sets an angle; builder aims at its minimum. Both plan types; Spotlight starts the 5 small muscles on it. APP_SPEC §5.2/§5.21/Targets to update.

### 3.4 Plan check (`core/workoutCheck.ts`)
- A Spotlight muscle's range is its own sets (3–4 a day × its training days); half sets from other exercises come on top and are never flagged (Leo, Dec 7 2026).
- A muscle's ceiling moves up by the half sets the Spotlight exercises give it (Leo, Dec 7 2026): over its normal ceiling only from those is not a miss.
- **Weekly volume:** a Spotlight muscle passes inside its Spotlight range. Under it is short; over it is above, same as today.
- **Recovery tile and score:** Spotlight muscles are skipped, except the lower back of a Back pick, which keeps its 2-rest-day rule at the angle level.
- Every angle, stretch, max 11 sets per muscle per workout, twice a week: unchanged, Spotlight muscles included.

### 3.5 Workout, Today, Progress
- **Failure picks** (`core/failure.ts`), for Spotlight muscles:
  - **Week 1:** no app-picked failure sets (Leo: every set stops 2–3 reps short). A manual "On" set by the user still applies, as it does today.
  - **Week 2 on:** the "trained the day before / again within 2 days" block and the "above weekly target" skip use Spotlight rules (the block is skipped; the target is the Spotlight range). Readiness tests follow the same rules.
  - **Unchanged:** eligible equipment, the unsafe list, the per-workout budget, Auto-adjust, manual On/Off.
- **Extra set for skipped work and drop sets:** work as today. `planExtraSets` uses the Spotlight range as the max.
- **Week 1 cue:** on Spotlight exercises in week 1, the logger's effort line reads "Spotlight week 1: stop 2–3 reps short." The general Effort card is unchanged.
- A small "Spotlight · week 3 of 6" line on Today and the workout header, in the neon style.
- Muscle maps (recovery on Progress, the plan map): Spotlight muscles get their own "Spotlight" color and label instead of "recovering" or purple. A new color token goes in §6.2.

### 3.6 Deload, end of block, switching (`core/deload.ts`)
- During the 6 weeks, the normal interval and stall deload suggestions are held back, so a deload doesn't land mid-block.
- If the user takes a deload mid-block anyway, the block pauses: the deload week doesn't count toward the 6, and deload halving applies to the week's Spotlight sets.
- **After week 6:**
  - If **Deload suggestions** is on, the Today card suggests a deload, and the user decides (Leo).
  - **Switch (Leo):** a "Spotlight done" card offers **Switch Spotlight** (the builder opens with every answer kept, only the pick changes) or **Back to traditional**.
  - Until the user picks one, the plan keeps running with Spotlight rules at the week 6 sets. The old Spotlight muscle goes back to normal volume (Leo) through either choice.

### 3.7 Spec, tests, release
- **`docs/APP_SPEC.md`, same commit:**
  - a new Spotlight section
  - §3.2 Today, §3.3 logger, §3.6 Plan, §3.11 Progress
  - §4.3 Routine
  - §5.13, §5.16, §5.17, §5.19, §5.19b, §5.20b, §5.21, §5.27
  - §6.2 colors
  - §7.3 Backup JSON
  - §8.6 muscle map
- **Tests:**
  - `spotlight.test.ts`: weeks, sets, range, exemptions, lower-back spacing
  - generator tests for each pick
  - the fuzz test with Spotlight setups (Spotlight first, never trimmed, lower back spaced, the rest within targets and length)
  - a backup round trip with and without `spotlight`
  - the rebuild check for `PlanBuild`
  - the dexie old-data test still passing
- **Every push:** version bump, reported to Leo.

## 4. App rules this plan must follow
**Architecture**
- `src/core` stays framework-free (no React, DOM or browser APIs).
- Training data lives in `src/core/seed/*.json`, never in components.
- Screens use only `StorageAdapter`; IndexedDB only in `idbAdapter.ts`; the dexie adapter test still opens old data.
- Backups: `exportFormat.ts` updated; old backups still import.
- `PlanBuild` rebuilds the same plan from the same inputs.
- `npm run build` (hooks lint, typecheck, build) and `npm test` (the fuzz test included) pass.

**Training rules**
- Rules are universal (research and anatomy), never shaped around Leo's plan. Sources are cited, and our own numbers are marked *judgment*.
- Volume counting: direct set = 1, indirect = ½, drop set = ½, warm-ups = 0.
- Weights are stored exactly as typed.
- Non-Spotlight muscles keep every rule unchanged:
  - weekly targets and ceilings
  - recovery (§5.13)
  - every angle
  - stretch
  - max 11 sets per muscle per workout
  - twice a week
- Never the same movement twice in one day (§5.20b).
- Failure safety holds for every muscle: eligible equipment only, the unsafe list, the per-workout budget (cutting, sleep, age), beginners manual only.
- Deload (§5.16) is unchanged outside Spotlight. It is only suggested when the setting is on, and the user always decides.
- Settings are respected: Deload suggestions, Auto-adjust, Inline workout tips.
- Traditional plans behave exactly as before.

**Look and use**
- Neon line style, dark-led, smooth animations; `prefers-reduced-motion` respected.
- Tap targets 44 px or larger, actions at the bottom; the builder keeps its one-question-per-screen flow.
- Texts short and plain, with no jargon.
- No changes to the page layout, scrolling or bottom bars (iPhone layout risk).

**Process**
- APP_SPEC is updated in the same commit.
- Version bump on every push, with the number told to Leo.
- Public repo: no personal data, no `docs/source/`.

## 5. Decided with Leo (Dec 7 2026)
1. Shoulders: 2 delt exercises a day, rotating.
2. Spotlight needs at least 4 training days a week.
3. 1 exercise per Spotlight muscle a day.
4. Same exercise twice in a week only when nothing else trains that angle.
5. A manual failure "On" still applies in week 1.
6. "Spotlight · week N of 6" on Today and the workout header.
7. Own Spotlight color and label on the muscle maps.
8. No deload suggestion during the 6 weeks.
9. A mid-block deload pauses the block.
10. After week 6 the plan keeps running at 4 sets until the user picks Switch Spotlight or Back to traditional.

## 6. Build order
1. Data, backups, `core/spotlight.ts`, with tests.
2. Generator, `planConflicts` and the Plan check, with tests and the fuzz test.
3. Failure picks, extra sets, deload, the end-of-block card.
4. The builder step, cues, labels and colors.
5. Spec update, full test run, push (version bump).
