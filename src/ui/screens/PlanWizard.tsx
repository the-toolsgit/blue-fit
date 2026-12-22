// Build a plan for me: a full-screen, one-question-per-screen flow (goal → eating → days → workout length → rest →
// targets → conflicts → build). On the plan, each exercise can be swapped or removed and exercises added. The plan itself comes from core/generator.ts; this file is only the steps.
import { reducedMotion } from "../device";
import { useCallback, useEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { generatePlanAsync } from "../generate";
import { planConflicts, repsFor, REST_BY_GOAL, swapOptions, type Conflict } from "../../core/generator";
import { slotsMinutes } from "../../core/timeEstimate";
import { localDate, uid, WEEKDAY_LONG } from "../../core/util";
import { completeProfile, MUSCLE_GROUPS, muscleLabel, type Goal, type MuscleGroup, type Phase, type PlanBuild, type RoutineDay, type RoutineSpotlight, type VolumeTarget } from "../../core/types";
import { formatTarget, isFocus } from "../../core/volume";
import { defaultRange, priorityOf, type Priority } from "../../core/volumeModel";
import { editImpact, weekInsight } from "../../core/workoutCheck";
import { useStore } from "../store";
import { lockScroll } from "../scrollLock";
import { Icon } from "../components/Icon";
import { MuscleMap } from "../components/MuscleMap";
import { DELTS, isCustom, shouldersTo, TargetEdit, toggleSkip, withPriority } from "../components/TargetEdit";
import type { PlanLevel } from "../components/MuscleMap";
import { useLongPress } from "../components/longPress";
import { Seg } from "../components/Controls";
import { Splash } from "../components/Splash";
import { ExercisePicker } from "../components/ExercisePicker";
import { Confirm } from "../components/Sheet";
import { Figure } from "../components/Figure";
import { ExerciseSheet } from "./ExerciseScreen";
import { useWeekFailure } from "../components/FailFlame";
import { SPOTLIGHT_GROUPS, SPOTLIGHT_SINGLES, spotlightGroups, spotlightSlotIds, spotlightTargets, spotlightPlannedRange, restOfBodyTargets, SPOTLIGHT_MAINTAIN, supersetOk, isSpotlightSlot, slotSetsOn, type SpotlightPick } from "../../core/spotlight";
import { failureInput, WeekInsight } from "../components/WeekInsight";

export interface WizardResult { days: RoutineDay[]; targets: VolumeTarget[]; goal: Goal; phase: Phase; build?: PlanBuild;
  /** A Spotlight plan's block (absent: a Traditional plan) */
  spotlight?: RoutineSpotlight }
/** Open on the Plan type step with a plan's answers kept (the Spotlight done card: only the pick changes) */
export interface WizardStart { build: PlanBuild; mode: "spotlight" | "traditional" }

const GOALS: { v: Goal; label: string; sub: string }[] = [
  { v: "growth", label: "Mass gain", sub: "Build muscle" },
  { v: "strength", label: "Strength", sub: "Lift heavier" },
  { v: "endurance", label: "Endurance", sub: "More reps, less rest" },
  { v: "maintenance", label: "Maintain", sub: "Keep what you have" },
];
const PHASES: { v: Phase; label: string; sub: string }[] = [
  { v: "cutting", label: "Cutting", sub: "Eating less to lose fat" },
  { v: "maintaining", label: "Maintaining", sub: "Eating about what you burn" },
  { v: "bulking", label: "Bulking", sub: "Eating more to grow" },
];
const MINUTES = [45, 60, 75, 90];
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const DAY_NAME = WEEKDAY_LONG;
/** Rest between sets: what each one suits (REST_BY_GOAL) */
const RESTS: { sec: number; big: string; goal: Goal }[] = [
  { sec: 60, big: "1", goal: "endurance" }, { sec: 90, big: "1½", goal: "maintenance" },
  { sec: 120, big: "2", goal: "growth" }, { sec: 180, big: "3", goal: "strength" },
];
const PRIO_LABEL: Record<Priority, string> = { priority: "Priority", normal: "Normal", maintain: "Maintain", off: "Skip" };
const GOAL_LABEL: Record<Goal, string> = { growth: "mass gain", strength: "strength", endurance: "endurance", maintenance: "maintaining" };
const STEPS = ["goal", "type", "eating", "days", "length", "rest", "targets", "check", "build"] as const;
type Step = (typeof STEPS)[number];

export function PlanWizard({ open, initialTargets, onClose, onDone, start }: {
  open: boolean; initialTargets: VolumeTarget[]; onClose: () => void; onDone: (r: WizardResult) => void; start?: WizardStart | null;
}) {
  const { settings, exercises, routine, exMap, toast } = useStore();
  const [step, setStep] = useState<Step>("goal");
  const [goal, setGoalRaw] = useState<Goal>(settings.profile?.goal ?? "growth");
  const [phase, setPhaseRaw] = useState<Phase>(settings.profile?.phase ?? "maintaining");
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 6, 0]);
  const [minutes, setMinutes] = useState(75);
  // Rest between sets: the goal's best until the user picks one
  const [restPick, setRestPick] = useState<number | null>(null);
  const restSec = restPick ?? REST_BY_GOAL[goal];
  const [targets, setTargets] = useState<VolumeTarget[]>(initialTargets);
  const [touched, setTouched] = useState(false);
  const [sel, setSel] = useState<MuscleGroup | null>(null);
  const [head, setHead] = useState<MuscleGroup | null>(null);
  // An opened target (or a delt head inside Shoulders) low on the screen scrolls up so all of it shows above Continue
  useEffect(() => {
    if (!sel && !head) return;
    const id = requestAnimationFrame(() => {
      const el = document.querySelector(".wz-body .wz-trow.open .wz-trow.open") ?? document.querySelector(".wz-body .wz-cedit") ?? document.querySelector(".wz-body .wz-trow.open");
      el?.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
    });
    return () => cancelAnimationFrame(id);
  }, [sel, head]);
  const [seed, setSeed] = useState(1);
  // Spotlight (Dec 7 2026): a traditional plan or one or two muscles trained every training day
  const [mode, setMode] = useState<"traditional" | "spotlight">("traditional");
  const [picks, setPicks] = useState<SpotlightPick[]>([]);
  const spot = useMemo(() => (mode === "spotlight" ? spotlightGroups(picks) : []), [mode, picks]);
  const spotArg = spot.length ? spot : undefined;
  // Small muscles during a Spotlight: their maintenance number to start, or what the user set on the Targets step
  const pickSpot = (p: SpotlightPick) => setPicks((xs) => {
    // A group (Arms, Shoulders, Back) is picked alone; single muscles up to 2
    if (SPOTLIGHT_GROUPS.some((g) => g.id === p)) return xs.includes(p) ? [] : [p];
    const singles = xs.filter((x) => !SPOTLIGHT_GROUPS.some((g) => g.id === x));
    return singles.includes(p) ? singles.filter((x) => x !== p) : [...singles, p].slice(-2);
  });
  const [building, setBuilding] = useState(false);
  const built = useCallback(() => setBuilding(false), []);
  // The built plan, then the user's swaps, removals and additions on top. Built on demand (not derived), so saving
  // a database exercise to the phone (Add exercise) doesn't rebuild it and lose the edits.
  const [result, setResult] = useState<RoutineDay[] | null>(null);
  /** The recipe and untouched output of the shown plan (saved with it, so a reported plan can be rebuilt exactly) */
  const [recipe, setRecipe] = useState<PlanBuild | null>(null);
  /** Per slot: the exercise the plan picked and how many swaps along its list of alternatives */
  const [swaps, setSwaps] = useState<Record<string, { orig: string; k: number }>>({});
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [addTo, setAddTo] = useState<string | null>(null);
  const [howTo, setHowTo] = useState<string | null>(null);
  const [edited, setEdited] = useState(false);
  /** Leaving the plan would drop the user's edits: what to do once they confirm */
  const [discard, setDiscard] = useState<(() => void) | null>(null);
  /** Which way the last step change went, so the screen slides in from that side */
  const [dir, setDir] = useState<"fwd" | "back">("fwd");
  const swipe = useRef<{ x: number; y: number } | null>(null);

  const profileFor = (g: Goal, p: Phase) => completeProfile(settings.profile ? { ...settings.profile, goal: g, phase: p } : null);
  const profile = useMemo(() => profileFor(goal, phase), [settings.profile, goal, phase]); // eslint-disable-line react-hooks/exhaustive-deps
  // During a Spotlight the small muscles start on Maintain (Dec 7 2026) until the user changes them on the Targets step
  const [mine, setMine] = useState<Set<MuscleGroup>>(new Set());
  const eff = useMemo(() => targets.map((t) => (spot.length && SPOTLIGHT_MAINTAIN.includes(t.group) && !spot.includes(t.group) && !mine.has(t.group) && priorityOf(t.group, t) === "normal"
    ? withPriority(t, "maintain", defaultRange(t.group, profile, "maintain", goal)) : t)), [targets, spot, mine, profile, goal]);
  // Goal or eating changed and no target was edited yet: work them out again for those answers (the plan's own
  // targets stay until then). Changing the goal also puts the rest back to that goal's best.
  // Each muscle keeps its Priority / Normal / Skip; only the ranges follow the new answers
  const rerange = (g: Goal, p: Phase) => setTargets((ts) => ts.map((t) => {
    const pr = priorityOf(t.group, t);
    return pr === "off" ? t : withPriority(t, pr, defaultRange(t.group, profileFor(g, p), pr, g));
  }));
  const setGoal = (g: Goal) => { setGoalRaw(g); setRestPick(null); if (!touched) rerange(g, phase); };
  const setPhase = (p: Phase) => { setPhaseRaw(p); if (!touched) rerange(goal, p); };
  useEffect(() => {
    if (!open) return;
    setStep("goal"); setBuilding(false); setResult(null); buildId.current++; setTargets(initialTargets); setTouched(false); setRestPick(null); setSeed(1); setEdited(false);
    setDays([1, 2, 3, 4, 6, 0]); setMinutes(75); setMode("traditional"); setPicks([]); setMine(new Set()); setOpenRow(null); setSel(null); setHead(null); setDir("fwd");
    setGoalRaw(settings.profile?.goal ?? "growth"); setPhaseRaw(settings.profile?.phase ?? "maintaining");
    if (start) {
      // Every answer kept; the user picks the type (and a new Spotlight) again
      const b = start.build;
      setGoalRaw(b.goal); if (b.phase) setPhaseRaw(b.phase as Phase); setDays([...b.trainDays]); setMinutes(b.maxMinutes); setRestPick(b.restSec);
      // (every muscle as it was built: a small muscle the user put back on Normal stays Normal)
      setTargets(structuredClone(b.targets)); setTouched(true); setMode(start.mode); setStep("type"); setMine(new Set(b.targets.map((t) => t.group)));
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => (open ? lockScroll() : undefined), [open]);

  const conflicts = useMemo(() => {
    const cs = planConflicts({ trainDays: days, maxMinutes: minutes, targets: spot.length ? restOfBodyTargets(eff, spot).map((t) => {
      // The Spotlight's own sets count toward the time too (its ceiling is its own: never a conflict here)
      if (!spot.includes(t.group)) return t;
      const r = spotlightPlannedRange(t.group, days.length);
      return { group: t.group, min: r.min, max: r.max * 3 };
    }) : targets, restSec, goal });
    // Any number of days (Leo, Dec 8 2026: someone may want extra focus in the time they have)
    return cs;
  }, [days, minutes, targets, eff, restSec, goal, spot]);
  // The plan you come from: its exercises are swapped for others wherever possible
  const avoid = useMemo(() => new Set(routine?.days.flatMap((d) => d.slots.map((s) => s.exerciseId)) ?? []), [routine]);
  // The check screen builds the plan quietly (same seed as the real build) and lists what it would still miss, so
  // "All good" only shows when the plan really passes
  // Built after the screen shows (a few hundred ms on a phone), so the tap that opens it never freezes
  const [previewPlan, setPreviewPlan] = useState<RoutineDay[] | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  /** The latest build asked for: an older one finishing late is ignored */
  const buildId = useRef(0);
  useEffect(() => {
    setPreviewPlan(null); setPreviewFailed(false);
    if (step !== "check") return;
    // Built in a worker (Nov 22 2026), so the screen stays smooth while it works
    let live = true;
    generatePlanAsync({ goal, trainDays: days, maxMinutes: minutes, targets: eff, exercises, avoid, seed, restSec, spotlight: spotArg }).then((p) => { if (live) setPreviewPlan(p); }, (e) => { console.error(e); if (live) setPreviewFailed(true); });
    return () => { live = false; };
  }, [step, goal, days, minutes, eff, exercises, avoid, seed, restSec, spotArg]);
  /** The targets the Plan check uses: Spotlight muscles get their own range, the rest as set */
  const checkTargetsFor = (p: RoutineDay[] | null) => (!spot.length || !p ? targets : spotlightTargets(eff, spot, p, spotlightSlotIds(p, spot, exMap), exMap));
  const preview = useMemo(() => {
    if (!previewPlan || conflicts.length) return [];
    const w = weekInsight({ id: "", name: "", isCurrent: false, createdAt: "", days: previewPlan }, exMap, checkTargetsFor(previewPlan), goal, undefined, { spotlight: spotArg });
    // Days over the length (+5) are shown too: the Spotlight's own sets never shrink, so a short length can't hold it all
    const late = previewPlan.filter((d) => slotsMinutes(d.slots) > minutes + 5).map((d) => `${d.title}: ~${slotsMinutes(d.slots)} min`);
    return [...late, ...new Set(w.checks.filter((c) => !c.pass && !c.warn).flatMap((c) => c.issues.map((x) => `${x.who}: ${x.what.split(" · ")[0]}`)))];
  }, [previewPlan, conflicts.length, exMap, targets, goal, spotArg]); // eslint-disable-line react-hooks/exhaustive-deps
  const recipeFor = (sd: number, p: RoutineDay[]): PlanBuild => ({
    version: __APP_VERSION__, at: new Date().toISOString(), goal, phase, trainDays: [...days], maxMinutes: minutes, restSec, seed: sd,
    avoid: [...avoid], targets: structuredClone(eff), ...(spot.length ? { spotlight: [...picks] } : {}),
    built: p.map((d) => ({ weekday: d.weekday, title: d.title, slots: d.slots.map((x) => [x.exerciseId, x.sets] as [string, number]) })),
  });
  const build = (sd: number) => {
    // The check screen already built this exact plan (same answers and seed): use it, don't build twice
    const same = previewPlan && sd === seed;
    setSwaps({}); setOpenRow(null); setEdited(false);
    if (same) { setRecipe(recipeFor(sd, previewPlan)); return setResult(structuredClone(previewPlan)); }
    // Otherwise built in the worker while the splash plays (the plan list waits for it)
    setResult(null);
    const id = ++buildId.current;
    generatePlanAsync({ goal, trainDays: days, maxMinutes: minutes, targets: eff, exercises, avoid, seed: sd, restSec, spotlight: spotArg }).then((p) => { if (buildId.current === id) { setRecipe(recipeFor(sd, p)); setResult(p); } },
      (e) => { console.error(e); toast({ kind: "error", title: "Couldn't build the plan", body: "Try again or change an answer." });
        // Not a blank screen: back to the check screen, where Build is one tap away
        if (buildId.current === id) { setBuilding(false); setDir("back"); setStep("check"); } });
  };
  const plan = useMemo(() => (result ? { id: "wizard", name: "", isCurrent: false, createdAt: "", days: result,
    ...(spot.length ? { spotlight: { picks: [...picks], groups: spot, start: localDate(new Date()) } } : {}) } : undefined), [result, spot, picks]);
  // Same score as the editor shows once the plan is used: with this week's failure picks
  const checkTargets = useMemo(() => checkTargetsFor(result), [result, targets, spot, exMap]); // eslint-disable-line react-hooks/exhaustive-deps
  const weekFail = useWeekFailure(plan, checkTargets, false, goal);
  const check = useMemo(() => (plan ? weekInsight(plan, exMap, checkTargets, goal, failureInput(plan, exMap, weekFail, goal), { spotlight: spotArg }) : null), [plan, exMap, checkTargets, goal, weekFail, spotArg]);

  // (Hooks: above the early return.) After a swap, removal or addition: say what it broke (a muscle over or under its target, an angle left short)
  const editedBy = useRef(false), lastResult = useRef<RoutineDay[] | null>(null);
  useEffect(() => {
    const prev = lastResult.current;
    lastResult.current = result;
    if (!editedBy.current || !prev || !result) return;
    editedBy.current = false;
    const R = (days: RoutineDay[]) => ({ id: "", name: "", isCurrent: false, createdAt: "", days });
    const lines = editImpact(R(prev), R(result), exMap, checkTargetsFor(prev));
    if (lines.length) toast({ kind: "warn", title: "That change breaks the plan check", body: lines.join(" · ") });
  }, [result]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const i = STEPS.indexOf(step);
  const next = () => {
    const n = STEPS[i + 1];
    if (n === "build") { setBuilding(true); build(seed); }
    if (n) { setDir("fwd"); setStep(n); }
  };
  /** Leave the built plan (Back, Edit settings, Build again): ask first when the user changed it */
  const leavePlan = (go: () => void) => (step === "build" && edited ? setDiscard(() => go) : go());
  const back = () => (i ? leavePlan(() => { setDir("back"); setStep(STEPS[i - 1]); }) : onClose());
  // Swipe between steps: left = next (up to the check screen; building stays a button tap), right = back.
  // Not from the screen edges (the phone's own back gesture), not on rows that scroll sideways or on fields.
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0], el = e.target as HTMLElement;
    swipe.current = e.touches.length === 1 && t.clientX > 24 && t.clientX < window.innerWidth - 24 && !el.closest("input, textarea, .wz-cmin, .chips-scroll, .stepper, .sheet, [data-noswipe]") ? { x: t.clientX, y: t.clientY } : null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const s0 = swipe.current; swipe.current = null;
    if (!s0 || building || discard) return;
    const t = e.changedTouches[0], dx = t.clientX - s0.x, dy = t.clientY - s0.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx > 0) { if (i) back(); }
    else if (STEPS[i + 1] && STEPS[i + 1] !== "build" && !(step === "days" && !days.length) && !(step === "type" && mode === "spotlight" && !picks.length)) next();
  };
  const editTarget = (t: VolumeTarget) => {
    // The user's own choice: no longer started on Maintain by the Spotlight
    setMine((m) => new Set(m).add(t.group));
    setTouched(true); setTargets((ts) => ts.map((x) => (x.group === t.group ? t : x)));
  };
  /** Priority / Normal / Skip for all three delt heads at once, each to its own default range */
  /** Press and hold a muscle row: Skip it, or back to Normal when skipped (Shoulders: all three heads) */
  const holdSkip = (g: MuscleGroup) => editAll(toggleSkip(targets, g, profileFor(goal, phase), goal));
  const editAll = (ns: VolumeTarget[]) => { setMine((m) => { const n = new Set(m); ns.forEach((x) => n.add(x.group)); return n; }); setTouched(true); setTargets((ts) => ts.map((x) => ns.find((y) => y.group === x.group) ?? x)); };
  const setShoulders = (x: Priority) => editAll(shouldersTo(targets, x, profile, goal));
  const applyFix = (c: Conflict) => {
    if (c.fix?.maxMinutes) setMinutes(c.fix.maxMinutes);
    if (c.fix?.restSec) setRestPick(c.fix.restSec);
    if (c.fix?.targets) { setTouched(true); setTargets((ts) => ts.map((x) => c.fix!.targets!.find((y) => y.group === x.group) ?? x)); }
  };
  const editDay = (dayId: string, f: (d: RoutineDay) => RoutineDay) => { editedBy.current = true; setResult((ds) => ds && ds.map((d) => (d.id === dayId ? f(d) : d))); };
  /** Alternatives for a slot: same main muscle and angle, not already in that day; the plan's own pick comes first */
  const altsOf = (d: RoutineDay, slotId: string) => {
    const s = d.slots.find((x) => x.id === slotId)!, orig = swaps[slotId]?.orig ?? s.exerciseId, ex = exMap.get(orig);
    // Nothing repeated in the week: the other exercises of every day are taken
    const taken = new Set(result!.flatMap((day) => day.slots).filter((x) => x.id !== slotId).map((x) => x.exerciseId));
    return ex ? [orig, ...swapOptions(ex, exercises, goal, taken).map((e) => e.id)] : [orig];
  };
  const swap = (d: RoutineDay, slotId: string) => {
    const list = altsOf(d, slotId), cur = swaps[slotId] ?? { orig: list[0], k: 0 }, k = (cur.k + 1) % list.length;
    setSwaps((x) => ({ ...x, [slotId]: { orig: cur.orig, k } }));
    // Reps follow the new exercise (e.g. a ★ lift gets heavy reps for strength); mass gain keeps the heavy / light role
    editDay(d.id, (day) => {
      let slots = day.slots.map((x) => {
        if (x.id !== slotId) return x;
        const role = goal === "growth" ? (x.repMin === 6 && x.repMax === 10 ? "heavy" : x.repMin === 12 && x.repMax === 15 ? "light" : undefined) : undefined;
        return { ...x, exerciseId: list[k], ...repsFor(exMap.get(list[k])!, goal, restSec, role) };
      });
      // A superset still fits one gym spot after the swap, or it comes apart
      const me = slots.find((x) => x.id === slotId)!, mate = me.supersetGroup ? slots.find((x) => x !== me && x.supersetGroup === me.supersetGroup) : undefined;
      if (mate && !supersetOk(exMap.get(me.exerciseId)!, exMap.get(mate.exerciseId)!)) slots = slots.map((x) => (x.supersetGroup === me.supersetGroup ? { ...x, supersetGroup: undefined } : x));
      return { ...day, slots };
    });
    setEdited(true);
  };
  const remove = (d: RoutineDay, slotId: string) => {
    setOpenRow(null); setEdited(true);
    editDay(d.id, (day) => ({ ...day, slots: day.slots.filter((x) => x.id !== slotId) }));
  };
  // Your targets map (Leo, Nov 27 2026): skipped gray, in the app's range dark green, priority bright green,
  // above the app's range for its Priority / Normal purple
  const level = Object.fromEntries(MUSCLE_GROUPS.map((m) => {
    if (spot.includes(m.id)) return [m.id, "spotlight"];
    const t = eff.find((x) => x.group === m.id);
    if (!t || !isFocus(t)) return [m.id, "skip"];
    const p0 = priorityOf(m.id, t), pr = p0 === "priority" ? "priority" : p0 === "maintain" ? "maintain" : "normal";
    const d = defaultRange(m.id, profile, pr, goal);
    if (d.max != null && t.max != null && t.max > d.max) return [m.id, "above"];
    return [m.id, pr];
  })) as Record<MuscleGroup, PlanLevel>;

  const body = (() => {
    switch (step) {
      case "goal": return (
        <Screen center eyebrow="Your goal" title="What are you training for?">
          <Choices items={GOALS} value={goal} onPick={(v) => setGoal(v as Goal)} />
        </Screen>);
      case "type": return (
        <Screen center cls={"wz-type" + (mode === "spotlight" ? " spot" : "")} eyebrow="Plan type" title="How do you want to train?">
          <Choices items={[{ v: "traditional", label: "Traditional", sub: "Every muscle trained for your goal" }, { v: "spotlight", label: "Spotlight", sub: "6 weeks: 1 or 2 muscles almost every day" }]}
            value={mode} onPick={(v) => setMode(v as "traditional" | "spotlight")} />
          <div className={"wz-spot" + (mode === "spotlight" ? " open" : "")} aria-hidden={mode !== "spotlight"}>
            <div className="wz-spot-in">
              <div className="wz-spot-card">
                <span className="wz-spot-h">Pick a group</span>
                <div className="wz-spot-groups">
                  {SPOTLIGHT_GROUPS.map((g) => (
                    <button key={g.id} type="button" tabIndex={mode === "spotlight" ? 0 : -1} className={"wz-spot-g" + (picks.includes(g.id) ? " on" : "")} aria-pressed={picks.includes(g.id)} onClick={() => pickSpot(g.id)}>
                      <b>{g.label}</b><small>{g.sub}</small>
                    </button>
                  ))}
                </div>
                <div className="wz-or"><span>or up to 2 muscles</span></div>
                <div className="wz-spot-singles">
                  {SPOTLIGHT_SINGLES.map((g) => <button key={g} type="button" tabIndex={mode === "spotlight" ? 0 : -1} className={"wz-spot-s" + (picks.includes(g) ? " on" : "")} aria-pressed={picks.includes(g)} onClick={() => pickSpot(g)}><span>{muscleLabel(g)}</span></button>)}
                </div>
              </div>
            </div>
          </div>
        </Screen>);
      case "eating": return (
        <Screen center eyebrow="Eating" title="How are you eating?">
          <Choices items={PHASES} value={phase} onPick={(v) => setPhase(v as Phase)} />
        </Screen>);
      case "days": return (
        <Screen center eyebrow={`${days.length} workout${days.length === 1 ? "" : "s"} a week`} title="Which days do you train?">
          <div className="wz-days">
            {WEEK.map((d) => {
              const on = days.includes(d);
              return (
                <button key={d} type="button" className={"wz-day" + (on ? " on" : "")} aria-pressed={on}
                  onClick={() => setDays((xs) => (on ? xs.filter((x) => x !== d) : [...xs, d]))}>
                  <span>{DAY_NAME[d]}</span><b>{on ? "Train" : "Rest"}</b>
                </button>
              );
            })}
          </div>
        </Screen>);
      case "length": return (
        <Screen eyebrow="Workout length" title="How long can a workout be?">
          <p className="muted wz-note">An average: a workout 5 minutes shorter or longer still counts.</p>
          <div className="wz-minutes">
            {MINUTES.map((m) => (
              <button key={m} type="button" className={"wz-min" + (m === minutes ? " on" : "")} aria-pressed={m === minutes} onClick={() => setMinutes(m)}>
                <b>{m}</b><span>min</span><small>{m - 5}–{m + 5} on average</small>
              </button>
            ))}
          </div>
        </Screen>);
      case "rest": return (
        <Screen eyebrow="Rest between sets" title="How long do you rest?">
          <p className="muted wz-note">Best for {GOAL_LABEL[goal]}: {RESTS.find((x) => x.sec === REST_BY_GOAL[goal])!.big} min. It sets how long each workout takes.</p>
          <div className="wz-minutes">
            {RESTS.map((x) => (
              <button key={x.sec} type="button" className={"wz-min" + (x.sec === restSec ? " on" : "")} aria-pressed={x.sec === restSec} onClick={() => setRestPick(x.sec)}>
                <b>{x.big}</b><span>min</span><small>{x.goal === goal ? "Best for your goal" : `For ${GOAL_LABEL[x.goal]}`}</small>
              </button>
            ))}
          </div>
        </Screen>);
      case "targets": return (
        <Screen eyebrow="Weekly sets per muscle" title="Your targets" sub="Tap to adjust">
          <div className="wz-map"><MuscleMap level={level} selected={sel} onSelect={(g) => { if (!spot.includes(g)) setSel(sel === g ? null : g); }} /></div>
          <div className="wz-targets">
            {MUSCLE_GROUPS.filter((m) => !DELTS.includes(m.id) || m.id === DELTS[0]).map((m) => {
              // Spotlight muscles: their own sets, set by the Spotlight, not editable here
              if (spot.includes(m.id)) {
                // Shoulders: the heads get different day counts (5 days: 4, 3, 3), so the row spans all three
                const rs = (DELTS.includes(m.id) ? DELTS : [m.id]).map((g) => spotlightPlannedRange(g, days.length));
                const r = { min: Math.min(...rs.map((x) => x.min)), max: Math.max(...rs.map((x) => x.max)) };
                return (
                  <div key={DELTS.includes(m.id) ? "shoulders" : m.id} className="wz-trow spot">
                    <div className="wz-thead">
                      <span className="wz-tname">{DELTS.includes(m.id) ? "Shoulders" : m.label}</span>
                      <span className="wz-tprio spotlight">Spotlight</span>
                      <span className="mono wz-trange">{r.min}–{r.max}</span>
                    </div>
                  </div>
                );
              }
              if (DELTS.includes(m.id)) {
                // One Shoulders row: Priority / Normal / Skip for all three heads; tap a head to fine-tune its range
                const ps = DELTS.map((g) => priorityOf(g, eff.find((x) => x.group === g)));
                const p = ps.every((x) => x === ps[0]) ? ps[0] : null, open = !!sel && DELTS.includes(sel);
                return (
                  <div key="shoulders" className={"wz-trow" + (open ? " open" : "") + (p === "off" ? " skipped" : "")}>
                    <HoldButton className="wz-thead" onClick={() => { setSel(open ? null : "sideDelts"); setHead(null); }} onHold={() => holdSkip("sideDelts")} aria-expanded={open}>
                      <span className="wz-tname">Shoulders</span>
                      <span className={"wz-tprio " + (p ?? "mixed")}>{p ? PRIO_LABEL[p] : "Mixed"}</span>
                      <span className="mono wz-trange">3 heads</span>
                    </HoldButton>
                    {open && (
                      <div className="vedit">
                        <Seg label="Shoulders: focus" value={(p ?? "") as Priority} onChange={setShoulders}
                          options={[{ v: "priority", label: "Priority" }, { v: "normal", label: "Normal" }, { v: "maintain", label: "Maintain" }, { v: "off", label: "Skip" }]} />
                        <p className="muted" style={{ fontSize: 12, margin: "6px 2px 0" }}>Sets all three heads. Each is still tracked on its own: tap one to change its range.</p>
                        <div className="wz-heads">
                          {DELTS.map((g) => {
                            const t = eff.find((x) => x.group === g), hp = priorityOf(g, t);
                            return (
                              <div key={g} className={"wz-trow" + (head === g ? " open" : "") + (hp === "off" ? " skipped" : "")}>
                                <button type="button" className="wz-thead" onClick={() => { setHead(head === g ? null : g); setSel(g); }} aria-expanded={head === g}>
                                  <span className="wz-tname">{muscleLabel(g)}</span>
                                  <span className={"wz-tprio " + hp}>{PRIO_LABEL[hp]}</span>
                                  <span className="mono wz-trange">{isFocus(t) ? formatTarget(t) : "—"}</span>
                                </button>
                                {head === g && <TargetEdit group={g} label={muscleLabel(g)} t={t} current={0} onEdit={editTarget} hideFocus answers={{ goal, phase }} />}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              }
              const t = eff.find((x) => x.group === m.id), p = priorityOf(m.id, t), focus = isFocus(t);
              return (
                <div key={m.id} className={"wz-trow" + (sel === m.id ? " open" : "") + (p === "off" ? " skipped" : "")}>
                  <HoldButton className="wz-thead" onClick={() => setSel(sel === m.id ? null : m.id)} onHold={() => holdSkip(m.id)} aria-expanded={sel === m.id}>
                    <span className="wz-tname">{m.label}</span>
                    <span className={"wz-tprio " + (isCustom(m.id, t, profile, goal) ? "custom" : p)}>{isCustom(m.id, t, profile, goal) ? "Custom" : PRIO_LABEL[p]}</span>
                    <span className="mono wz-trange">{focus ? formatTarget(t) : "—"}</span>
                  </HoldButton>
                  {sel === m.id && <TargetEdit group={m.id} label={m.label} t={t} current={0} onEdit={editTarget} all={targets} onEditAll={editAll} answers={{ goal, phase }} />}
                </div>
              );
            })}
          </div>
        </Screen>);
      case "check": { const title = conflicts.length ? `${conflicts.length} thing${conflicts.length > 1 ? "s" : ""} to fix` : previewFailed ? "Couldn't check" : !previewPlan ? "Checking…" : preview.length ? "Almost there" : "All good";
        return (
        <Screen eyebrow="Before we build" title={title}>
          <span className="sr-only" role="status">{title}</span>
          {conflicts.length ? (
            <div className="wz-conflicts">
              {conflicts.map((c) => {
                const t = c.edit.kind === "target" ? eff.find((x) => x.group === (c.edit as { group: MuscleGroup }).group) : undefined;
                return (
                  <div key={c.id} className="wz-conflict">
                    <span className="wz-cic"><Icon name="flame" size={18} /></span>
                    <span className="grow">{c.text}</span>
                    {c.edit.kind !== "time" && <div className="wz-fixes">
                      {c.fix && <button type="button" className="btn btn-primary wz-fix" onClick={() => applyFix(c)}>{c.fix.label}</button>}
                      {c.edit.kind === "target" && <button type="button" className="btn btn-ghost wz-fix" aria-expanded={sel === c.edit.group} onClick={() => setSel(sel === (c.edit as { group: MuscleGroup }).group ? null : (c.edit as { group: MuscleGroup }).group)}>Edit target</button>}
                      {c.edit.kind === "rest"
                        ? <button type="button" className="btn btn-ghost wz-fix" onClick={() => { setDir("back"); setStep("rest"); }}>Change rest</button>
                        : <button type="button" className="btn btn-ghost wz-fix" onClick={() => { setDir("back"); setStep("days"); }}>Change days</button>}
                    </div>}
                    {c.edit.kind === "target" && sel === c.edit.group && <div className="wz-cedit"><TargetEdit group={c.edit.group} label={muscleLabel(c.edit.group)} t={t} current={0} onEdit={editTarget} all={targets} onEditAll={editAll} answers={{ goal, phase }} /></div>}
                    {c.edit.kind === "time" && (
                      <div className="wz-cedit wz-opts">
                        <div className="wz-opt">
                          <span className="wz-opt-label">{c.moreDays ? "Option 1 · " : ""}Longer workouts</span>
                          <div className="wz-cmin">
                            {MINUTES.map((m) => <button key={m} type="button" className={"chip" + (m === minutes ? " on" : "")} aria-pressed={m === minutes} onClick={() => setMinutes(m)}>{m} min</button>)}
                          </div>
                        </div>
                        {c.moreDays && (
                          <>
                            <div className="wz-or" aria-hidden><span>or</span></div>
                            <div className="wz-opt">
                              <span className="wz-opt-label">Option 2 · More training days</span>
                              <button type="button" className="wz-opt-days" onClick={() => { setDir("back"); setStep("days"); }}>
                                <span><b>{c.moreDays.days} days a week</b><small>about {c.moreDays.minutes} min each</small></span>
                                <span className="wz-opt-go">Pick days <Icon name="chevron" size={16} /></span>
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <p className="muted" style={{ fontSize: 13 }}>You can build anyway: the plan gets as close as it can.</p>
            </div>
          ) : preview.length ? (
            <div className="wz-conflicts">
              <div className="wz-conflict">
                <span className="wz-cic"><Icon name="flame" size={18} /></span>
                <span className="grow">{spot.length
                  ? `Not everything fits in ${days.length} Spotlight workouts of 6 exercises. The plan would still miss:`
                  : `Not everything fits in ${days.length} workout${days.length > 1 ? "s" : ""} of ${minutes} min. The plan would still miss:`}</span>
                <ul className="wz-misses">{preview.slice(0, 6).map((x) => <li key={x}>{x}</li>)}</ul>
                {spot.length > 0 && <p className="muted" style={{ fontSize: 13, margin: 0 }}>Put a muscle on Maintain or Skip, or train more days.</p>}
                <div className="wz-fixes">
                  {spot.length > 0 && <button type="button" className="btn btn-ghost wz-fix" onClick={() => { setDir("back"); setStep("targets"); }}>Change targets</button>}
                  <button type="button" className="btn btn-ghost wz-fix" onClick={() => { setDir("back"); setStep("days"); }}>More days</button>
                  {(!spot.length || preview.some((x) => / min$/.test(x))) && <button type="button" className="btn btn-ghost wz-fix" onClick={() => { setDir("back"); setStep("length"); }}>Longer workouts</button>}
                </div>
              </div>
              <p className="muted" style={{ fontSize: 13 }}>You can build anyway: the plan gets as close as it can.</p>
            </div>
          ) : previewFailed ? (
            <p className="muted" style={{ fontSize: 13 }}>The check couldn't run. You can build anyway, or change an answer.</p>
          ) : !previewPlan ? (
            <div className="wz-ok wz-checking"><Icon name="target" size={56} /><p>Building it once to check every rule…</p></div>
          ) : (
            <div className="wz-ok"><Icon name="check" size={56} /><p>Your days, time and targets fit together. Ready to build.</p></div>
          )}
        </Screen>); }
      case "build": return !result ? null : (
        <Screen eyebrow={check ? `${check.checks.filter((c) => c.pass).length}/${check.checks.length} plan checks · score ${check.score.score}` : ""} title="Your plan">
          <div className="wz-planbar">
            <span className="muted">Tap an exercise to swap or remove it.</span>
            <button type="button" className="wz-edit" onClick={() => leavePlan(() => { setDir("back"); setStep("goal"); })}>Edit settings</button>
          </div>
          <div className="wz-plan">
            {result.map((d) => (
              <div key={d.id} className={"wz-pday" + (d.slots.length ? "" : " rest")}>
                <div className="wz-pdh">
                  <span>{DAY_NAME[d.weekday!].slice(0, 3)}</span><b>{d.slots.length ? d.title : "Rest"}</b>
                  {d.slots.length > 0 && <span className="mono">{d.slots.reduce((a, s) => a + s.sets, 0)} sets · ~{slotsMinutes(d.slots)} min</span>}
                </div>
                {d.slots.length > 0 && (
                  <ul>
                    {d.slots.map((s, k) => {
                      const on = openRow === s.id, alts = on ? altsOf(d, s.id) : [];
                      // Supersets: the same cyan bracket as the plan, "Superset A" on its first exercise
                      const ss = s.supersetGroup, first = !!ss && d.slots[k - 1]?.supersetGroup !== ss, last = !!ss && d.slots[k + 1]?.supersetGroup !== ss;
                      return (
                        <li key={s.id} className={(on ? "open" : "") + (ss ? " ss" + (first ? " ss-first" : "") + (last ? " ss-last" : "") : "")}>
                          {ss && first && <span className="wz-ss-label">Superset {ss}</span>}
                          <button type="button" className="wz-ex" aria-expanded={on} onClick={() => setOpenRow(on ? null : s.id)}>
                            <span>{isSpotlightSlot(s) && <span className="spot-ink" style={{ fontSize: 11, fontWeight: 700, marginRight: 6 }}>SPOTLIGHT</span>}{exMap.get(s.exerciseId)?.name}</span><span className="mono">{isSpotlightSlot(s) ? `${slotSetsOn(s, 1)}→${s.sets}` : s.sets} × {s.repMin === s.repMax ? s.repMin : `${s.repMin}–${s.repMax}`}{s.dropSet && <span className="drop-tag">+drop</span>}</span>
                          </button>
                          {on && (
                            <div className="wz-exact">
                              <button type="button" className="btn btn-ghost" disabled={alts.length < 2} onClick={() => swap(d, s.id)}><Icon name="swap" size={16} /> Swap</button>
                              <button type="button" className="btn btn-ghost" onClick={() => remove(d, s.id)}><Icon name="trash" size={16} /> Remove</button>
                              {/* The exercise's line man, moving; tap for how to do it */}
                              {exMap.get(s.exerciseId)?.figure && (
                                <button type="button" className="wz-exfig" aria-label={`How to do ${exMap.get(s.exerciseId)!.name}`} onClick={() => setHowTo(s.exerciseId)}>
                                  <Figure spec={exMap.get(s.exerciseId)!.figure!} size={64} />
                                </button>
                              )}
                              <small className="muted">{alts.length < 2 ? "No other exercise works the same angle" : `Same muscle and angle · ${(swaps[s.id]?.k ?? 0) + 1} of ${alts.length}`}</small>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {<button type="button" className="wz-add" onClick={() => setAddTo(d.id)}><Icon name="plus" size={16} /> Add exercise</button>}
              </div>
            ))}
          </div>
          {/* The same overview and Plan check as the Plan tab, live with every swap, removal or addition (Leo, Nov 23 2026) */}
          {plan && <div className="wz-insight"><WeekInsight routine={plan} exMap={exMap} targets={checkTargets} weekFail={weekFail} spotlight={spotArg} goal={goal} /></div>}
          <ExercisePicker open={!!addTo} title="Add exercise" onClose={() => setAddTo(null)}
            onPickMany={(es) => { const id = addTo!; setAddTo(null); setEdited(true); editDay(id, (d) => ({ ...d, slots: [...d.slots, ...es.map((e) => ({ id: "slot-" + uid().slice(0, 8), exerciseId: e.id, sets: 3, ...repsFor(e, goal, restSec) }))] })); }} />
        </Screen>);
    }
  })();

  const cta = step === "build"
    ? (building || !result ? null : (
      <div className="wz-ctas">
        <button type="button" className="btn btn-ghost" onClick={() => leavePlan(() => { setSeed(seed + 1); build(seed + 1); setBuilding(true); })}><Icon name="undo" size={18} /> Build again</button>
        <button type="button" className="btn btn-primary btn-xl" onClick={() => onDone({ days: result.map((d) => ({ ...d, title: !d.slots.length ? "Rest" : d.title === "Rest" ? "Extra" : d.title })), targets: eff, goal, phase, build: recipe ?? undefined,
          // Week 1 starts on the training week this plan is made in
          ...(spot.length ? { spotlight: { picks: [...picks], groups: spot, start: localDate(new Date()) } } : {}) })}><Icon name="check" size={20} /> Use this plan</button>
      </div>))
    : <button type="button" className="btn btn-primary btn-xl wz-next" disabled={(step === "days" && !days.length) || (step === "type" && mode === "spotlight" && !picks.length)} onClick={next}>{step === "check" ? "Build my plan" : "Continue"}</button>;

  return createPortal(
    <div className="wz" role="dialog" aria-modal="true" aria-label="Build a plan">
      <div className="wz-top">
        <button type="button" className="icon-btn" onClick={back} aria-label="Back" style={{ visibility: i ? "visible" : "hidden" }}><Icon name="back" /></button>
        <div className="wz-progress" aria-hidden>{STEPS.map((s, k) => <span key={s} className={k <= i ? "on" : ""} />)}</div>
        <button type="button" className="icon-btn" onClick={() => leavePlan(onClose)} aria-label="Close"><Icon name="close" /></button>
      </div>
      <div className={"wz-body" + (dir === "back" ? " back" : "")} key={step + seed} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>{body}</div>
      <div className="wz-bottom">{cta}</div>
      {/* The plan is ready: the splash flex, then the zoom into his head opens onto the plan underneath */}
      {building && <Splash word="Your plan" onDone={built} />}
      <ExerciseSheet id={howTo} onClose={() => setHowTo(null)} />
      <Confirm open={!!discard} title="Lose your changes?" body="Your swaps, removals and added exercises are thrown away." confirm="Continue" danger
        onClose={() => setDiscard(null)} onConfirm={() => { const go = discard; setDiscard(null); go?.(); }} />
    </div>,
    document.body,
  );
}

function Screen({ eyebrow, title, sub, children, center, cls }: { eyebrow: string; title: string; sub?: string; children: React.ReactNode; center?: boolean; cls?: string }) {
  return (
    <div className={"wz-screen" + (center ? " center" : "") + (cls ? " " + cls : "")}>
      <span className="wz-eyebrow">{eyebrow}</span>
      <h2 className="wz-title">{title}</h2>
      {sub && <span className="wz-sub">{sub}</span>}
      {children}
    </div>
  );
}

function Choices({ items, value, onPick }: { items: { v: string; label: string; sub: string }[]; value: string; onPick: (v: string) => void }) {
  return (
    <div className="wz-choices">
      {items.map((x) => (
        <button key={x.v} type="button" className={"wz-choice" + (x.v === value ? " on" : "")} aria-pressed={x.v === value} onClick={() => onPick(x.v)}>
          <b>{x.label}</b><span>{x.sub}</span>
        </button>
      ))}
    </div>
  );
}


/** A row button that also does something on press and hold (~0.45 s) */
function HoldButton({ onHold, children, ...rest }: { onHold: () => void; children: ReactNode } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type">) {
  const long = useLongPress(onHold);
  return <button type="button" {...rest} {...long}>{children}</button>;
}
