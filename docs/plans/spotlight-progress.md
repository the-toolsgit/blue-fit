# Spotlight: full build, review, push, whole-app test — progress

Started Dec 7 2026. Leo's ask: finish the full build, have it reviewed by an impartial agent, push so he sees it in the app, then test everything (Traditional and Spotlight plans, and the whole app) with many combinations.

Rules: `CLAUDE.md` (core framework-free, data in seed, StorageAdapter only, APP_SPEC in the same commit, version bump on every push, repo is public: no `docs/source/`, no body data). Decided rules: `focus-block.md`. Build plan: `spotlight-build-plan.md`.

Mark each box when done and verified. Notes go under the step.

## A. Full build (branch `spotlight-proto`)

- [x] A1 Data: `Routine.spotlight { pick, groups, start }`; picks list as seed data (`core/seed/spotlight.json`); `PlanBuild` keeps the Spotlight inputs; backup schema keeps `spotlight`, `maintain`, the build inputs (round trip test).
- [x] A2 Week counter: `spotlightWeek(routine, date)` (1–6, then done), `isSpotlightSlot`, `slotSetsOn(slot, routine, date)`: Spotlight slots store 4 sets, weeks 1–3 show and log 3. Used by sessions, Today, Plan, volume, time, failure, extra sets.
- [x] A3 Builder: Spotlight slots built with 4 sets (time planned for weeks 4–6); "Use this plan" saves `spotlight` and the recipe; swaps keep a slot's Spotlight tag; `editImpact` uses the Spotlight targets.
- [x] A4 Plan check everywhere (Plan tab, editor, Today) uses the Spotlight targets and the recovery skip when the routine has `spotlight`.
- [x] A5 Failure: week 1 no app picks (manual On still applies); from week 2 the day-before and 2-day blocks are skipped for Spotlight muscles; the above-target skip uses the Spotlight range; readiness tests follow.
- [x] A6 Extra set for skipped work: its above-max skip uses the Spotlight range.
- [x] A7 Deload: no suggestion during the 6 weeks; after week 6 a suggestion only if Settings → Deload suggestions is on.
- [x] A8 End of block: "Spotlight done" card on Today with Switch Spotlight (builder opens with every answer kept, only the pick changes) and Back to traditional. Until a choice, the plan runs at 4 sets.
- [x] A9 Labels and cues (Progress map keeps its progress colors; Plan tab map, builder map, Today, workout, Plan header done): "Spotlight · week N of 6" on Today and the workout header; week 1 cue "Spotlight week 1: stop 2–3 reps short."; Spotlight color on the Plan tab and Progress muscle maps.
- [x] A10 Open bugs from the prototype review: 11 sets a workout with Spotlight half sets; heavy and light reps for Spotlight muscles (Back failed "mix"); rest-of-body "low end" shown honestly in Targets (no silent cap); picks list is data.
- [x] A11 Tests: `spotlight.test.ts` (week counter, sets per week, pick rules, ranges, superset table), the random-setup check as a real test (smaller count), generator fuzz still passing, backup round trip, old data (dexie) still opens.
- [x] A12 `docs/APP_SPEC.md` updated: new Spotlight section, Maintain, Custom tag, supersets in Build my plan and the time rule, builder Type step, check screen texts, Targets step, failure, deload, Today, workout, maps.
- [x] A13 `npm run build` passes (hooks lint, typecheck), full `npm test` passes.

## B. Independent review

- [x] B1 Reviewer gets only: the code diff, `CLAUDE.md`, and Leo's own messages about Spotlight copied word for word from the chat (no plan docs, no notes of mine). It judges the code against Leo's words and the existing app.
- [x] B2 Fix every real finding; list the ones not fixed and why.

Review (Dec 7 2026, independent agent given only the diff, CLAUDE.md and Leo's own messages): 15 findings. Fixed: Duplicate dropped the tags; week 1 started at the training-week start (short week 1) and at build time, not when used; a deload crossing two block weeks paused two; no deload suggestion right after the block; Switch Spotlight could put a Normal small muscle back on Maintain (recipe now stores the built targets); swaps could leave a two-station superset; Spotlight muscles editable on the Plan tab map and no legend entry; sets shown differently across screens (labels added); builder failure planning without the Spotlight; Shoulders row showed one head's range; superset time with unequal sets. Not changed: Spotlight exercises get no automatic drop sets (Leo said drop sets are kept = allowed, can be added by hand); "needs 4 days" is a warning only, to confirm with Leo; old targets may now show "Custom" (true: they differ from today's defaults); week numbers follow the start date, not Settings → week start.

## C. Push

- [x] C1 Merge `spotlight-proto` into `main`, version bump (`npm version patch --no-git-tag-version`), commit (APP_SPEC included), push. Tell Leo the version.
- [x] C2 Check the deployed site loads the new version. (v0.1.295 live Dec 8 2026, 05:33 UTC)

## D. Whole-app test (after the push)

Automated (tests, many combinations):
- [x] D1 Builder, Traditional: random goal × eating × 1–7 days × 45–90 min × rest × target edits (Priority, Normal, Maintain, Skip, Custom), several seeds ("Build again"). Every rule checked, warnings match what's built.
- [x] D2 Builder, Spotlight: same, every pick, 4–7 days and the 3-day block.
- [x] D3 After building: swap, remove, add exercises, then the check and warnings.
- [x] D4 Spotlight over time: week 1, week 2–3, week 4–6, after week 6 (sets, cues, failure picks, deload, end card).
- [x] D5 Backup export → import round trip with Spotlight and Maintain; old backups still import.

In the browser (dev server, iPhone size):
- [x] D6 Build both types, Use this plan, Plan tab (check, map, Change target with Maintain/Custom, supersets), editor (drag, superset, swap, remove, undo).
- [x] D7 Today, start a workout, log sets, failure set, drop set, superset, finish, summary, History, Progress.
- [x] D8 Settings: export/import, deload setting, version shown.
- [x] D9 Reduced motion, 44px taps on new controls, no console errors.

Results (Dec 8 2026): 500 random Spotlight setups + Traditional comparison, no crash; one bug found and fixed (a lift that trains two Spotlight muscles, like a deadlift for hamstrings + glutes, could repeat in the week). Edits after building (swap/remove/add/superset/duplicate/backup) and weeks 1–8 (sets, failure, extra sets, workouts) pass as tests (`spotlight.flow.test.ts`). Browser: Spotlight done card + deload suggestion after week 6, Switch Spotlight keeps every answer, Traditional workout logged → summary → History → Progress → Settings (v0.1.295) fine, no new console errors.
- [x] D10 Report to Leo: what was tested, what broke, what was fixed, what's left for his phone.
