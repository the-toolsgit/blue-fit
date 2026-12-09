# Remove the body scan and body measurements

Goal: take out everything for body scans and tape measurements (camera scan, 3D fit, measurement rules, Progress → Body,
Settings → Body, the stored data, the build-time models), without breaking any other feature.
Status: **plan, not started**. Reviewed by an independent agent on Dec 9 2026; its fixes are folded in (see "Review").

## 1. What's removed

### Screens and UI
| Where | What |
|---|---|
| `src/ui/screens/Scan.tsx` | delete (the `#/scan` screen) |
| `src/ui/App.tsx` | lazy `ScanScreen` import and the `name === "scan"` route |
| `src/ui/components/BodySection.tsx`, `BodyEntrySheet.tsx` | delete |
| `src/ui/screens/Progress.tsx` | `BodySection` import and both `<BodySection />` uses (two layouts) |
| `src/ui/screens/Settings.tsx` | the "Body" section (Height, Body units, Body fat formula / Sex, its note), `toUnit/fromUnit` import, `bodyScans` from the store; texts reworded: Data note (:136 "backups include your body measurements"), import confirm (:169 "n body entries" and "This backup has no body measurements" warning), Reset (:172). Keep `Seg`, `Stepper` in the import (used at :63, :65, :68, :96) |
| `src/ui/store.tsx` | `BodyScan` import, `saveBodyScan`, `deleteBodyScan`, `bodyScans: []` in `EMPTY` |
| `src/ui/theme/app.css` | lines 796-802 (`.body-row`, `.body-diff`, `.body-history` + comment), 804-849 (`.scan*`, `@keyframes scan-spin`, its reduced-motion rule), 860-861 (`.scan-me`, `.scan-stop`). **Keep 851-858** (`.life-*`, used by Settings :189-210): not one range |
| `src/ui/components/Icon.tsx` | nothing: the deleted files use no `<Icon>`; keep `body` (ExerciseScreen :93, WeekInsight :101) |

### Core and storage
| Where | What |
|---|---|
| `src/core/body/` | delete the folder (types, measure, mhr, trends, tests, `__fixtures__`) |
| `src/scan/` | delete the folder (web scanner, worker, 3D fit, guide, tests) |
| `src/spike/` and `spike.html` | delete (body-scan speed test) |
| `src/core/types.ts` | `BodyScan` import, `AppData.bodyScans` (+ its comment :324), `Settings.heightCm`, `sex`, `lengthUnit` |
| `src/core/storage/StorageAdapter.ts` | `bodyScans` table name, key and header comment (:3) |
| `src/core/storage/memoryAdapter.ts` | `bodyScans` map, export, replaceAll |
| `src/storage/idbAdapter.ts` | `bodyScans` in `TABLES` and `exportAll`; `DB_VERSION = 12` and in `onupgradeneeded`: `if (db.objectStoreNames.contains("bodyScans")) db.deleteObjectStore("bodyScans");` (scans on the phone go); comments :3, :8 |
| `src/storage/dexieAdapter.ts` | lines 27-28 (`OldTable`), 36 (`t === "bodyScans"`, else a TS error) and `bodyScans: []` at :63 |
| `src/core/seed/index.ts` | `bodyScans: []` |
| `src/core/io/exportFormat.ts` | `body/types` import, `bodyGeometrySchema`, `bodyScanSchema`, `bodyScans` in the data schema, `heightCm/sex/lengthUnit` in settings, the `bodyScans: []` branch in `migrate()` (:138), comments :7, :133-134 |
| `src/core/migrations.ts` | new migration `2026-12-09-remove-body`, appended last: strips `heightCm`, `sex`, `lengthUnit` from settings; returns null unless one of the **keys is present** (`"heightCm" in s`, since `null` is a stored value) |

### Backups (keep old ones working)
- Export format stays **2** (no bump): a new backup simply has no `bodyScans`; an older app still imports it (`.default([])`).
- Import of a format-1 or format-2 backup that has `bodyScans` or the three settings fields: accepted, those parts dropped.
  Checked: zod 4 `z.object` strips unknown keys and `src/core/io` has no `.strict`/`.passthrough`. Side effect: a backup with malformed `bodyScans` (once refused) now imports.

### Build, packages, assets
| Where | What |
|---|---|
| `package.json` | `@mediapipe/tasks-vision` dependency; `node scripts/fetch-models.mjs &&` from `build` (then `npm install` to update the lock file) |
| `scripts/fetch-models.mjs`, `scripts/mhr-reference.py`, `scripts/convert-mhr.py` | delete |
| `vite.config.ts` | `spike` build input, `spike*`, `models`, `mediapipe`, `vision_wasm*` in `globIgnores`, `navigateFallbackDenylist` for spike, the comment. **Keep `worker: { format: "es" }`** (builds `planWorker`) |
| `public/mhr/` | delete (4.1 MB, committed) |
| `public/models/` (54 MB), `public/mediapipe/` (29 MB) | delete locally **first**, then `.gitignore` lines 12-14 (else 83 MB shows as untracked) |

### Tests
- `src/core/core.test.ts` :369-388: becomes "an old backup with body scans and height/sex/units imports without them"; the malformed-scan refusal (:385-387) is dropped. Migration test: `2026-12-09-remove-body` strips the keys and returns null on the seed.
- `src/storage/idbAdapter.test.ts`: lines 28-29 and 52-57 go; new test builds a **raw** v11 database (`indexedDB.open(name, 11)`, all stores + `bodyScans` with rows), opens it with `IdbAdapter`: `bodyScans` gone, sessions/settings/meta intact.
- Body/scan test files go with their folders.

### Docs
- `docs/APP_SPEC.md` (lines): :46 route row; :154 Settings section order "Body"; :157 Settings → Body; :162 Data text; :175 "then the Body card"; :176-178 Progress Body, scan flow, measurements sheet; :300 settings fields; :306-321 scan block; :588-589 constants; :655 IndexedDB version 12; :666-670 backup format and limits; :750 feature row. Earlier wording: Settings → Body (§3.x), Data text; Progress → Body, Body scan flow, Add/edit measurements; settings object fields; `BodyScan` model, measurement rules, web scanner, exact numbers; constants `MEASURE_VERSION`, `BODY_SHAPES`; IndexedDB version (now 12, bodyScans removed); backup format note; feature table row (§~750).
- `docs/FAQ.md`: "Body scan" section (:342-360); backup (:374) and Reset (:380) answers; Settings list "Body" (:413).
- `docs/plans/body-scan.md`: delete (or mark "removed Dec 2026").
- `docs/SELLING_POINTS.md`, `docs/TIPS.md`: no scan mentions (checked). `docs/plans/focus-block.md:85` is history: leave.

## 2. Kept (looks related but isn't)
- `Exercise.measure` ("reps" | "time"), `bodyRegion`, `bodyweight` equipment, the muscle map, figures' body.
- Profile (age, years training, sleep, goal, phase): not part of the scan.
- `settings.plates` and other old unused fields: untouched.
- `Seg`, `Stepper`, Charts `LineChart`/`dayLabel` (ExerciseProgress), icon `body`, `.life-*` CSS, `vite.config.ts` `worker: { format: "es" }`.
- `CLAUDE.md` privacy rule about body measurements: stays.

## 3. Order (one commit, app always builds)
1. UI out (route, Progress, Settings, store).
2. Core/storage/backup changes + IDB 12 + migration.
3. Delete `public/models`, `public/mediapipe`, then `.gitignore` lines; `git status` shows no big untracked files. Delete folders, scripts, `public/mhr`, package; `npm install`.
4. Tests updated; docs updated.
5. Leftover search (§4), `npm test`, `npm run build`.
6. Browser walk (§5). `ls dist` has no `models`, `mediapipe`, `mhr`, `spike*`; `dist/sw.js` doesn't name them.
7. **Before pushing: Leo exports a backup on the phone** (the update deletes the scans). Bump the version, push.

## 4. Leftover search (must return nothing outside history/docs notes)
`grep -rniE "bodyScan|scan/web|core/body|BodySection|BodyEntry|heightCm|lengthUnit|mediapipe|mhr|spike|fetch-models|convert-mhr|toUnit|fromUnit|MEASURE_VERSION|PART_NAMES|BODY_PARTS|Scan my body|\"scan\"|\bsex\b|body-row|body-diff|scan-|tape" src scripts public vite.config.ts package.json package-lock.json index.html .gitignore docs`
Expected hits: only `docs/plans` history and the CLAUDE.md privacy rule.

## 5. Checks that nothing else broke
- `npm test`, `npm run build` (lint + typecheck + build) pass.
- Browser: Today, start/log/finish a workout, Summary, History, Progress (empty state and full layout, no Body section, no blank gap), Settings (no Body section; Training profile age/years tiles still styled), exercise page info tiles (body icon), `#/scan` falls back to Today, Plan, Build my plan (plan worker runs), export a backup, import it back, import an old format-2 backup that has `bodyScans`, Reset everything.
- An existing phone database (version 11 with scans) opens at 12 with workouts, plans and settings intact (idb test).
- Service worker/PWA still builds and installs (no missing precache files).

## Review
Independent agent, Dec 9 2026, read the code without trusting this plan. Found missed items (convert-mhr.py, Settings import text, exact CSS ranges, comments, spec/FAQ lines), things to keep (`.life-*` CSS, `body` icon, `worker` config, `Seg`/`Stepper`, Charts), the IndexedDB store delete line, the Dexie type error, the key-presence migration check, the raw v11 test, the gitignore order risk and the backup-first step. All folded in above. Zod strip behavior checked at runtime. Verdict after fixes: complete and safe.
