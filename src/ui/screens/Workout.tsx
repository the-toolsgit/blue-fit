import { isSpotlightSlot, SPOTLIGHT_WEEKS, spotlightActive, spotlightWeek } from "../../core/spotlight";
// Workout logger. Built for one hand and sweaty fingers: the current set is expanded with big steppers
// and one big Done button; everything saves on every tap; rest starts automatically.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DndContext, MeasuringStrategy, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent, type DragStartEvent, type DraggableAttributes, type DraggableSyntheticListeners, type Modifier } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { MANUAL_WHY, TEST_WHY } from "../../core/failure";
import { newRangeWeight, tooHeavy } from "../../core/notes";
import { orderSlotsLike } from "../../core/routineEdit";
import { useRestRunning, WorkoutRestPanel, WorkoutRestPill } from "../components/RestTimer";
import { CURL } from "../../core/figure/poses";
import { groupPlates, platesFor } from "../../core/plates";
import { loadUnit, WEIGHT_RULES } from "../../core/units";
import { progressionHint, READY_MARGIN } from "../../core/progression";
import { alignHint, effortGap, effortLine, failureSet, tooLight } from "../../core/effort";
import { addSetToRecords, cloneRecords, computeRecords, entryVolume, PR_LABEL, prsForSet, type PrKind } from "../../core/records";
import {
  addEntry, addSet, afterSetDone, applyHint, dropTestIfRaised, testMoot, takeExtra, takeFailure, buildEntry, durationMin, finishSession, lastEntryFor, prevEntryFor, moveEntryTo, refitFailure, removeEntry, removeSet,
  editSet, setEntry, swapEntry, toggleDone, toggleSupersetWithNext, updateSet,
} from "../../core/session";
import type { Exercise, LoggedSet, Session, SessionEntry, SetType } from "../../core/types";
import { fmtNum } from "../../core/util";
import { Stepper } from "../components/Controls";
import { ExercisePicker } from "../components/ExercisePicker";
import { SwipeActions, type SwipeAction } from "../components/SwipeActions";
import { Figure } from "../components/Figure";
import { tempoTiming } from "../../core/figure/tempo";
import { Icon } from "../components/Icon";
import { Confirm, Sheet } from "../components/Sheet";
import { keepAwake, reducedMotion, vibrate } from "../device";
import { fmtClock, fmtRest, fmtW, loadSuffix, repRange, setsLine } from "../format";
import { go } from "../router";
import { useStore, useUnit } from "../store";
import { DELOAD } from "../../core/deload";
import { ExerciseSheet } from "./ExerciseScreen";

const TYPES: SetType[] = ["working", "warmup", "drop", "failure"];
const TYPE_UI: Record<SetType, { short: string; long: string; color: string }> = {
  working: { short: "", long: "Working set", color: "var(--neon-ink)" },
  warmup: { short: "W", long: "Warm-up", color: "var(--muted)" },
  drop: { short: "D", long: "Drop set", color: "var(--neon-2)" },
  failure: { short: "F", long: "To failure", color: "var(--bad)" },
};

function Elapsed({ s }: { s: Session }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  return <span className="mono">{fmtClock((Date.now() - Date.parse(s.startedAt)) / 1000)}</span>;
}

/** Scroll so the card's top sits just under the sticky workout header (its height differs per phone). */
function scrollBelowHeader(el: HTMLElement | undefined, behavior: ScrollBehavior) {
  if (!el) return;
  // Layout positions (offsetTop) ignore the page's slide-in animation, which would throw a measurement off.
  const header = (document.querySelector(".page > header") as HTMLElement | null)?.offsetHeight ?? 0;
  let top = 0;
  for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) top += n.offsetTop;
  window.scrollTo({ top: Math.max(0, top - header - 10), behavior });
}

export function WorkoutScreen() {
  const store = useStore();
  const { active, exMap, finished, settings, saveSession, saveRoutine, setRestTimer, toast, routine } = store;
  // The exercise you're on survives switching tabs (and a reload): remembered per workout.
  const [focus, setFocusState] = useState<string | null>(() => { try { return localStorage.getItem("bf-focus-" + active?.id); } catch { return null; } });
  const setFocus = (id: string | null) => { setFocusState(id); try { if (active && id) localStorage.setItem("bf-focus-" + active.id, id); } catch { /* ignore */ } };
  const [detail, setDetail] = useState<string | null>(null);
  // The card swiped open to show its actions (one at a time), and the one-time hint that cards can be swiped
  const [swiped, setSwiped] = useState<string | null>(null);
  const [peekId, setPeekId] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ mode: "add" } | { mode: "swap"; entryId: string } | null>(null);
  const [noteFor, setNoteFor] = useState<string | "workout" | null>(null);
  const [finishOpen, setFinishOpen] = useState(false);
  const [noteFromFinish, setNoteFromFinish] = useState(false);
  // Rest timer in the header while it runs (in place of Finish); tapping it opens the full timer under the header
  const resting = useRestRunning();
  const [restOpen, setRestOpen] = useState(false);
  useEffect(() => { if (!resting) setRestOpen(false); }, [resting]);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const refs = useRef(new Map<string, HTMLElement>());

  useEffect(() => {
    if (!active || !settings.keepAwake) return;
    void keepAwake(true);
    const v = () => document.visibilityState === "visible" && keepAwake(true);
    document.addEventListener("visibilitychange", v);
    return () => { document.removeEventListener("visibilitychange", v); void keepAwake(false); };
  }, [active, settings.keepAwake]);

  // Focus = the exercise you're on: first one with a set left, unless chosen.
  const current = useMemo(() => {
    if (!active) return null;
    if (focus && active.entries.some((e) => e.id === focus && e.sets.some((x) => !x.done))) return focus;
    // Else an exercise already started but not finished (the first one if several), else the first with a set left
    return (active.entries.find((e) => e.sets.some((x) => x.done) && e.sets.some((x) => !x.done)) ?? active.entries.find((e) => e.sets.some((x) => !x.done)))?.id ?? null;
  }, [active, focus]);
  // Coming back to the workout (from another tab): jump straight to that exercise.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current || !current) return;
    arrived.current = true;
    if (current === active?.entries[0]?.id) return;
    requestAnimationFrame(() => scrollBelowHeader(refs.current.get(current), "auto"));
  }, [current, active]);

  // Every hook runs before the "no workout" return below (Finish and Discard clear the workout before the route changes)
  // Press and hold an exercise's name to drag it (a mouse drags at once)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 280, tolerance: 8 } }),
  );
  // While dragging, every card shrinks to its name row so the whole list fits; the grabbed card stays under the finger
  const [sorting, setSorting] = useState(false);
  const keepTop = useRef<{ id: string; top: number } | null>(null);
  const onDragStart = (ev: DragStartEvent) => {
    vibrate(10);
    const el = refs.current.get(String(ev.active.id));
    keepTop.current = el ? { id: String(ev.active.id), top: el.getBoundingClientRect().top } : null;
    setSorting(true);
  };
  useLayoutEffect(() => {
    const k = keepTop.current;
    if (!sorting || !k) return;
    keepTop.current = null;
    const el = refs.current.get(k.id);
    if (el) window.scrollBy(0, el.getBoundingClientRect().top - k.top);
  }, [sorting]);
  // First workout after this change: the current card slides open a little and back once, to show the swipe
  useEffect(() => {
    if (!current) return;
    try { if (localStorage.getItem("bf-swipe-hint")) return; localStorage.setItem("bf-swipe-hint", "1"); } catch { return; }
    if (reducedMotion()) return; // spec: no peek with reduced motion
    setPeekId(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current != null]);
  if (!active) {
    return (
      <div className="page"><div className="empty" style={{ paddingTop: 80 }}>
        <Figure spec={CURL} size={130} />
        <h2 className="title-lg">No workout running</h2>
        <p>Start one from Today.</p>
        <button className="btn btn-primary" onClick={() => go("today")}>Go to Today</button>
      </div></div>
    );
  }
  const s = active;
  const commit = (n: Session) => saveSession(n);
  const total = s.entries.reduce((a, e) => a + e.sets.length, 0);
  const done = s.entries.reduce((a, e) => a + e.sets.filter((x) => x.done).length, 0);
  const day = routine?.days.find((d) => d.id === s.dayId);
  // Spotlight: the week this workout falls in (its plan's block)
  const spotRoutine = store.routines.find((r) => r.id === s.routineId);
  const spotWeek = spotRoutine?.spotlight ? spotlightWeek(spotRoutine, s.date, store.finished) : null;

  /** Target button: scroll to the current card, or flash its border when it's already in view. */
  const goToCurrent = (ev: React.MouseEvent<HTMLButtonElement>) => {
    // Every exercise done: nothing left to go to, the icon pulses green instead (Leo, Dec 17 2026)
    if (!current && s.entries.length && s.entries.every((e) => e.sets.every((x) => x.done))) {
      const b = ev.currentTarget;
      b.classList.remove("target-done");
      void b.offsetWidth; // restart the animation on repeat taps
      b.classList.add("target-done");
      b.addEventListener("animationend", () => b.classList.remove("target-done"), { once: true });
      return;
    }
    const el = current ? refs.current.get(current) : undefined;
    if (!el) return;
    const header = (document.querySelector(".page > header") as HTMLElement | null)?.getBoundingClientRect().bottom ?? 0;
    const r = el.getBoundingClientRect();
    const inView = r.top >= header - 12 && r.top < window.innerHeight * 0.5;
    if (!inView) return scrollTo(current);
    const card = el.querySelector("article");
    if (!card) return;
    card.classList.remove("card-flash");
    void (card as HTMLElement).offsetWidth; // restart the animation on repeat taps
    card.classList.add("card-flash");
    card.addEventListener("animationend", () => card.classList.remove("card-flash"), { once: true });
  };

  const onDragEnd = (ev: DragEndEvent) => {
    setSorting(false);
    if (!ev.over || ev.active.id === ev.over.id) return;
    const from = s.entries.findIndex((x) => x.id === ev.active.id), to = s.entries.findIndex((x) => x.id === ev.over!.id);
    const next = refitFailure(moveEntryTo(s, from, to), exMap);
    commit(next);
    // The plan day takes the new order too
    if (routine && day) {
      const r = orderSlotsLike(routine, day.id, next.entries.map((x) => x.slotId).filter((x): x is string => !!x));
      if (r !== routine) saveRoutine(r);
    }
  };

  const scrollTo = (id: string | null) => {
    if (!id) return;
    setTimeout(() => scrollBelowHeader(refs.current.get(id), reducedMotion() ? "auto" : "smooth"), 60);
  };

  const onToggle = (e: SessionEntry, x: LoggedSet) => {
    const ex = exMap.get(e.exerciseId)!;
    if (!x.done && needsValues(x, ex)) return; // the card shakes the button and highlights what's missing
    // Gym order can differ from the plan: the failure set stays, its "Last … exercise" reason adapts
    const next = refitFailure(toggleDone(s, e.id, x.id, new Date(), ex.incrementLb), exMap);
    commit(next);
    if (x.done) return; // undo
    vibrate(12);
    // PR check against history + this entry's earlier sets
    const time = ex.measure === "time";
    const prev = computeRecords(finished, ex.id, s.id, time);
    const running = cloneRecords(prev);
    const ne = next.entries.find((y) => y.id === e.id)!;
    for (const y of ne.sets) if (y.id !== x.id && y.done) addSetToRecords(running, y, s.date, time);
    const kinds: PrKind[] = prev.heaviest ? prsForSet(running, { ...x, done: true }) : [];
    const before = entryVolume(e.sets, time), after = entryVolume(ne.sets, time);
    if (prev.bestSessionVolume && after > prev.bestSessionVolume.value && before <= prev.bestSessionVolume.value) kinds.push("volume");
    if (kinds.length && !ex.assisted) toast({ kind: "pr", title: "New PR!", body: `${ex.name}: ${kinds.map((k) => PR_LABEL[k]).join(" · ")} (${x.weight == null ? "bodyweight" : fmtW(x.weight) + loadSuffix(ex)} × ${x.reps}${time ? " s" : ""})` });
    const r = afterSetDone(next, e.id);
    if (r.rest && settings.autoStartRest && e.restSec > 0) setRestTimer({ endsAt: Date.now() + e.restSec * 1000, durationSec: e.restSec, sessionId: s.id, entryId: e.id });
    if (r.nextEntryId !== e.id) { setFocus(r.nextEntryId); scrollTo(r.nextEntryId); }
  };

  const doFinish = () => {
    // A test for more weight that's moot (heavier than last time) isn't saved as a failure set
    const f = finishSession(s.entries.reduce((acc, e) => dropTestIfRaised(acc, e.id, lastEntryFor(finished, e.exerciseId, s.id)?.entry.sets), s), new Date());
    if (!f.entries.length) { setFinishOpen(false); setConfirmDiscard(true); return; }
    commit(f);
    setRestTimer(null);
    forgetWorkoutKeys(f.id);
    go(`summary/${f.id}`);
  };

  // The 6 actions behind a card (swipe left): what the ⋯ menu had
  const entryActions = (e: SessionEntry, i: number): SwipeAction[] => {
    const linked = !!e.supersetGroup && e.supersetGroup === s.entries[i + 1]?.supersetGroup;
    return [
      { label: "Swap", icon: "swap", onClick: () => setPicker({ mode: "swap", entryId: e.id }) },
      { label: linked ? "Unlink" : "Superset", icon: "link", onClick: () => commit(toggleSupersetWithNext(s, e.id)), disabled: i >= s.entries.length - 1 },
      { label: e.notes ? "Edit note" : "Note", icon: "note", onClick: () => setNoteFor(e.id) },
      { label: "Warm-up", icon: "plus", onClick: () => commit(addSet(s, e.id, "warmup")) },
      { label: "How to", icon: "info", onClick: () => setDetail(e.id) },
      { label: "Remove", icon: "trash", onClick: () => setConfirmRemove(e.id), danger: true },
    ];
  };

  // Group consecutive superset entries for the bracket
  const groupInfo = (i: number) => {
    const e = s.entries[i];
    if (!e.supersetGroup) return null;
    const prev = s.entries[i - 1], nxt = s.entries[i + 1];
    return { label: e.supersetGroup, first: prev?.supersetGroup !== e.supersetGroup, last: nxt?.supersetGroup !== e.supersetGroup };
  };

  return (
    <div className="page" style={{ paddingTop: 0 }}>
      <header className="glass" style={{ position: "sticky", top: 0, zIndex: 20, background: "var(--surface-solid)", backdropFilter: "none", WebkitBackdropFilter: "none", margin: "0 -16px 14px", padding: "calc(env(safe-area-inset-top) + 10px) 16px 12px", borderRadius: "0 0 22px 22px", borderTop: 0 }}>
        <div className="spread">
          <div className="grow">
            <div className="eyebrow" style={{ fontSize: 11 }}>{s.deload ? <span style={{ color: "var(--neon-2)" }}>Deload · </span> : null}{spotlightActive(spotWeek) && !s.deload ? <span className="spot-ink">Spotlight · week {spotWeek} of {SPOTLIGHT_WEEKS} · </span> : null}{day ? "Workout" : "Free workout"} · <Elapsed s={s} /></div>
            <h1 className="title-md" style={{ textTransform: "uppercase", fontSize: 24, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.title}</h1>
          </div>
          <button className="icon-btn" aria-label="Go to the current exercise" onClick={goToCurrent}><Icon name="target" /></button>
          {resting
            ? <WorkoutRestPill open={restOpen} onToggle={() => setRestOpen((o) => !o)} />
            : <button className="btn btn-primary hit" style={{ minHeight: 42, padding: "0 16px", fontSize: 16 }} onClick={() => setFinishOpen(true)}>Finish</button>}
        </div>
        <div style={{ marginTop: 10, height: 6, borderRadius: 6, background: "var(--surface-2)", overflow: "hidden" }} role="progressbar" aria-valuenow={done} aria-valuemax={total} aria-label="Sets done">
          <div style={{ height: "100%", width: `${total ? (done / total) * 100 : 0}%`, borderRadius: 6, background: "linear-gradient(90deg,var(--neon),var(--neon-2))", boxShadow: "0 0 12px var(--glow)", transition: "width .5s var(--ease)" }} />
        </div>
        <div className="muted mono" style={{ fontSize: 12, marginTop: 4, textAlign: "right" }}>{done}/{total} sets</div>
        {resting && restOpen && <WorkoutRestPanel />}
      </header>

      {s.entries.length === 0 && (
        <div className="empty"><Figure spec={CURL} size={110} /><p>Add your first exercise.</p></div>
      )}

      <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[verticalOnly]} measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setSorting(false)}>
      <SortableContext items={s.entries.map((e) => e.id)} strategy={verticalListSortingStrategy}>
      <div className={"stack" + (sorting ? " sorting" : "")} style={{ gap: sorting ? 8 : 14 }}>
        {s.entries.map((e, i) => {
          const ex = exMap.get(e.exerciseId);
          if (!ex) return null;
          const g = groupInfo(i);
          return (
            <SortableEntry key={e.id} id={e.id} setRef={(el) => { if (el) refs.current.set(e.id, el); }} style={{ scrollMarginTop: 120, position: "relative", paddingLeft: g ? 14 : 0 }}>{(drag) => (<>
              {g && (
                <div aria-hidden style={{ position: "absolute", left: 0, top: g.first ? 18 : -14, bottom: g.last ? 18 : -14, width: 3, borderRadius: 3, background: "var(--neon-2)", boxShadow: "0 0 10px var(--neon-2)" }} />
              )}
              {g?.first && <div className="eyebrow" style={{ color: "var(--neon-2)", margin: "0 0 6px 2px", fontSize: 11 }}>Superset {g.label}</div>}
              <SwipeActions open={swiped === e.id} onOpen={() => setSwiped(e.id)} onClose={() => setSwiped((v) => (v === e.id ? null : v))}
                label={ex.name} peek={peekId === e.id} actions={entryActions(e, i)}>
                <EntryCard
                  s={s} e={e} ex={ex} index={i} focused={(focus && s.entries.some((y) => y.id === focus) ? focus : current) === e.id}
                  onFocus={() => setFocus(e.id)} onToggle={(x) => onToggle(e, x)} commit={commit}
                  onDetail={() => setDetail(e.id)} drag={drag}
                />
              </SwipeActions>
            </>)}</SortableEntry>
          );
        })}
      </div>
      </SortableContext>
      </DndContext>

      {/* Workout notes (¼ width) beside Add exercise */}
      <div className="row" style={{ gap: 10, marginTop: 16 }}>
        <button className="btn btn-ghost" style={{ flex: "0 0 25%", minHeight: 54, padding: 0, color: s.notes ? "var(--neon-ink)" : undefined }}
          aria-label={s.notes ? "Edit workout notes" : "Add workout notes"} onClick={() => setNoteFor("workout")}><Icon name="note" /></button>
        <button className="btn btn-ghost" style={{ flex: 1, minHeight: 54 }} onClick={() => setPicker({ mode: "add" })}><Icon name="plus" /> Add exercise</button>
      </div>

      {/* Exercise detail without losing your place */}
      {(() => {
        const de = s.entries.find((x) => x.id === detail);
        const slot = day?.slots.find((x) => x.id === de?.slotId);
        return <ExerciseSheet id={de?.exerciseId ?? null} onClose={() => setDetail(null)} failWhy={de?.toFailure && !s.deload && !testMoot(de, lastEntryFor(finished, de.exerciseId, s.id)?.entry.sets) ? de.failWhy ?? [] : undefined} whyOverride={de?.exerciseId === slot?.exerciseId ? slot?.whyOverride : undefined} tipsOverride={de?.exerciseId === slot?.exerciseId ? slot?.tipsOverride : undefined} />;
      })()}


      <ExercisePicker
        open={!!picker}
        title={picker?.mode === "swap" ? "Swap exercise" : "Add exercise"}
        exclude={picker?.mode === "swap" ? s.entries.find((x) => x.id === picker.entryId)?.exerciseId : undefined}
        swapFor={picker?.mode === "swap" ? exMap.get(s.entries.find((x) => x.id === picker.entryId)?.exerciseId ?? "") : undefined}
        onClose={() => setPicker(null)}
        onPick={picker?.mode === "swap" ? (ex) => commit(swapEntry(s, picker.entryId, ex, finished)) : undefined}
        onPickMany={picker?.mode === "swap" ? undefined : (exs) => {
          let n = s, first: string | null = null;
          for (const ex of exs) { const ne = buildEntry(ex, finished, { restSec: settings.restDefaultSec > 0 ? settings.restDefaultSec : ex.defaultRestSec || 120 }); n = addEntry(n, ne); first ??= ne.id; }
          commit(n); scrollTo(first);
        }}
      />

      <NoteSheet
        open={noteFor != null}
        title={noteFor === "workout" ? "Workout notes" : `Note · ${exMap.get(s.entries.find((x) => x.id === noteFor)?.exerciseId ?? "")?.name ?? ""}`}
        value={noteFor === "workout" ? s.notes ?? "" : s.entries.find((x) => x.id === noteFor)?.notes ?? ""}
        placeholder={noteFor === "workout" ? undefined : "Seat height, grip… Shows every workout until you delete it."}
        onSave={(v) => {
          if (noteFor === "workout") commit({ ...s, notes: v || undefined });
          else if (noteFor) commit(setEntry(s, noteFor, { notes: v || undefined }));
        }}
        onClose={() => { setNoteFor(null); if (noteFromFinish) { setNoteFromFinish(false); setFinishOpen(true); } }}
      />

      <Sheet open={finishOpen} onClose={() => setFinishOpen(false)} label="Finish workout">
        <div className="stack" style={{ padding: "0 4px" }}>
          <div className="spread">
            <h3 className="title-lg">Finish workout?</h3>
            {/* Workout notes live here now: add one before finishing (comes back to this sheet after) */}
            <button className="icon-btn" aria-label="Workout notes" style={{ color: s.notes ? "var(--neon-ink)" : undefined }}
              onClick={() => { setFinishOpen(false); setNoteFromFinish(true); setNoteFor("workout"); }}><Icon name="note" /></button>
          </div>
          <p className="muted">{done} of {total} sets done · {durationMin(s)} min.{total - done > 0 ? ` ${total - done} set${total - done > 1 ? "s" : ""} not done will be dropped.` : ""}</p>
          <button className="btn btn-primary btn-xl" onClick={doFinish}><Icon name="check" /> Finish</button>
          <button className="btn btn-ghost btn-block" onClick={() => setFinishOpen(false)}>Keep going</button>
          <button className="btn btn-quiet btn-block" style={{ color: "var(--bad)" }} onClick={() => { setFinishOpen(false); setConfirmDiscard(true); }}>Discard workout</button>
        </div>
      </Sheet>
      <Confirm open={confirmDiscard} title="Discard this workout?" body="Everything logged in it is deleted. This can't be undone." confirm="Discard" danger
        onClose={() => setConfirmDiscard(false)} onConfirm={() => { store.deleteSession(s.id); setRestTimer(null); forgetWorkoutKeys(s.id); go("today"); }} />
      <Confirm open={!!confirmRemove} title="Remove this exercise?" body="Its sets in this workout are removed." confirm="Remove" danger
        onClose={() => setConfirmRemove(null)} onConfirm={() => confirmRemove && commit(removeEntry(s, confirmRemove))} />
    </div>
  );
}

export function NoteSheet({ open, title, value, placeholder = "How it felt…", onSave, onClose }: { open: boolean; title: string; value: string; placeholder?: string; onSave: (v: string) => void; onClose: () => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value, open]);
  const close = () => { if (v !== value) onSave(v.trim()); onClose(); };
  return (
    <Sheet open={open} onClose={close} label={title} floating>
      <div className="stack">
        <h3 className="title-md">{title}</h3>
        <textarea aria-label={title} className="input" autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} />
        <button className="btn btn-primary btn-block" onClick={close}>Save</button>
      </div>
    </Sheet>
  );
}

type DragProps = { attributes: DraggableAttributes; listeners: DraggableSyntheticListeners };

/** Rows only move up and down. */
const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

/** One exercise in the drag-and-drop list; the card's name area is the handle. */
function SortableEntry({ id, setRef, style, children }: { id: string; setRef: (el: HTMLDivElement | null) => void; style: React.CSSProperties; children: (d: DragProps) => ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div ref={(el) => { setNodeRef(el); setRef(el); }} className={isDragging ? "entry-dragging" : undefined}
      style={{ ...style, transform: CSS.Translate.toString(transform), transition, zIndex: isDragging ? 5 : undefined }}>
      {children({ attributes, listeners })}
    </div>
  );
}

function EntryCard({ s, e, ex, index, focused, onFocus, onToggle, commit, onDetail, drag }: {
  s: Session; e: SessionEntry; ex: Exercise; index: number; focused: boolean;
  onFocus: () => void; onToggle: (x: LoggedSet) => void; commit: (n: Session) => void; onDetail: () => void; drag?: DragProps;
}) {
  const { finished, exMap, settings, routines, toast } = useStore();
  const [sel, setSel] = useState<string | null>(null);
  // Remove this set sits right under Done: it removes at once with an Undo on the toast (put back in the same place)
  const latest = useRef(s);
  latest.current = s;
  const removeWithUndo = (x: LoggedSet) => {
    const at = e.sets.indexOf(x);
    commit(removeSet(s, e.id, x.id));
    toast({ kind: "info", title: "Set removed", action: { label: "Undo", run: () => {
      const cur = latest.current;
      commit({ ...cur, entries: cur.entries.map((y) => (y.id === e.id && !y.sets.some((z) => z.id === x.id) ? { ...y, sets: [...y.sets.slice(0, at), x, ...y.sets.slice(at)] } : y)) });
    } } });
  };
  // Spotlight week 1: every set stops 2–3 reps short (Dec 7 2026), on the Spotlight exercises
  const spotR = routines.find((r) => r.id === s.routineId);
  // The note from the plan (Plan → exercise → Note), unless the exercise was swapped
  const planNote = spotR?.days.flatMap((d) => d.slots).find((x) => x.id === e.slotId && x.exerciseId === e.exerciseId)?.notes;
  const easySpot = !!e.slotId && isSpotlightSlot({ id: e.slotId }) && !!spotR?.spotlight && spotlightWeek(spotR, s.date, finished) === 1 && !s.deload;
  // Missing weight/reps on a refused "done": which set, and a counter to restart the shake
  const [missing, setMissing] = useState<{ id: string; n: number; from: "check" | "done" } | null>(null);
  const refuse = (x: LoggedSet, from: "check" | "done") => { onFocus(); setSel(x.id); setMissing((m) => ({ id: x.id, n: (m?.n ?? 0) + 1, from })); vibrate([30, 40, 30]); };
  const last = useMemo(() => lastEntryFor(finished, ex.id, s.id), [finished, ex.id, s.id]);
  const repMin = e.repMin ?? 8, repMax = e.repMax ?? repMin;
  // Deload: no progression push; a fixed reminder instead.
  const prev = useMemo(() => prevEntryFor(finished, ex.id, s.id), [finished, ex.id, s.id]);
  const hint0 = s.deload || !settings.progressionHints || ex.assisted || e.repMin == null ? ({ kind: "none" } as const)
    : progressionHint(last?.entry.sets, repMin, repMax, ex.incrementLb, { unit: settings.units, time: ex.measure === "time", testing: !!e.toFailure && !!e.failWhy?.includes(TEST_WHY), fail: last ? failureSet(last.entry) : undefined, prev: prev ? { sets: prev.entry.sets, fail: failureSet(prev.entry) } : undefined });
  const allDone = e.sets.length > 0 && e.sets.every((x) => x.done);
  // Effort check: the failure set shows earlier sets at the same weight left too many reps (today, and last time)
  // A moot test for more weight (already heavier than last time) isn't a failure set today
  const moot = testMoot(e, last?.entry.sets);
  const gap = effortGap(moot ? { ...e, toFailure: undefined } : e, s.deload);
  const lastGap = last ? effortGap(last.entry) : null;
  // The blue hint uses the same rep target as the effort tip, so the two never disagree
  const hint1 = alignHint(hint0, lastGap, repMax);
  // Tips stay quiet until the weight should change (Leo, Nov 19 2026): only "go up" shows, and effort notes only
  // when the failure set says the weight was too light.
  // "Go down" when last time's first regular set fell short of today's rep range (same rule as the workout note)
  // A new, higher rep range (new routine): the same effort at today's reps (180×10 → 12 reps → 170), shown even
  // without other tips; a bad day (3+ reps short in the same range) as before
  const heavy = !last || !settings.progressionHints || s.deload || ex.assisted || ex.measure === "time" || e.repMin == null ? null
    : newRangeWeight(last.entry, e.repMin, ex, false, settings.units) ?? (hint0.kind === "none" ? null : tooHeavy({ ...last.entry, repMin }, ex, false, settings.units));
  const newRange = !!heavy && last?.entry.repMin != null && e.repMin != null && last.entry.repMin < e.repMin;
  // Today already proves it: a done set at that weight or heavier reached the plan's reps → no "go down"
  // (new rep range: doing the suggested weight for today's reps is enough)
  const heavyNow = heavy && e.sets.some((x) => x.done && x.type === "working" && (x.weight ?? 0) >= (newRange ? heavy.weight : heavy.from) && (x.reps ?? 0) >= repMin);
  // Already doing it: a done set at the suggested weight or heavier hides "go up", Use tapped or not (Leo, Dec 4 2026)
  const upNow = hint1.kind === "addWeight" && e.sets.some((x) => x.done && x.type === "working" && (x.weight ?? 0) >= hint1.weight);
  // "Go up" proved by last time's failure set (reps past the top), not by every set
  const lastFail = last ? failureSet(last.entry) : undefined;
  const failReps = hint1.kind === "addWeight" && lastFail?.reps != null && lastFail.reps - READY_MARGIN > repMax && (lastFail.weight ?? 0) === hint1.from ? lastFail.reps : null;
  const hint = hint1.kind === "addWeight" ? (upNow ? ({ kind: "none" } as const) : hint1)
    : heavy && !heavyNow ? ({ kind: "lowerWeight", weight: heavy.weight, reps: repMin, got: heavy.reps, from: heavy.from } as const)
    : ({ kind: "none" } as const);
  // Settings → Inline workout tips turns off every tip in the card (go up/down and the effort notes)
  const tipsOn = settings.progressionHints;
  const lastLight = tipsOn && !!lastGap && tooLight(lastGap, last?.entry.repMax ?? repMax);
  const nowLight = tipsOn && !!gap && tooLight(gap, repMax);
  // Auto-adjust off: what the app would have changed, as tips the user can take
  const sugExtra = tipsOn && !allDone && !s.deload ? e.suggestExtra : undefined;
  const sugFail = tipsOn && !allDone && !s.deload && !e.toFailure ? e.suggestFailure : undefined;
  // The "last time" effort tip can be hidden for this exercise in this workout (remembered while the workout runs)
  const tipKey = `bf-tipx-${s.id}-${e.id}`;
  const [tipOff, setTipOff] = useState(() => { try { return localStorage.getItem(tipKey) === "1"; } catch { return false; } });
  const hideTip = () => { setTipOff(true); try { localStorage.setItem(tipKey, "1"); } catch { /* fine */ } };
  // Tapping Use on the blue hint applies it and hides it for the rest of this workout; next workout works it out again
  const useKey = `bf-hintused-${s.id}-${e.id}`;
  const [hintUsed, setHintUsed] = useState(() => { try { return localStorage.getItem(useKey) === "1"; } catch { return false; } });
  const markUsed = () => { setHintUsed(true); try { localStorage.setItem(useKey, "1"); } catch { /* fine */ } };
  // The set you tapped is the open one (any set, Leo Nov 23 2026); otherwise the first set that isn't done
  const firstOpen = e.sets.find((x) => !x.done) ?? null;
  const picked = e.sets.find((x) => x.id === sel);
  const selected = picked ?? firstOpen;
  const workIdx = (x: LoggedSet) => e.sets.filter((y) => y.type === "working" && e.sets.indexOf(y) <= e.sets.indexOf(x)).length;
  const swappedFrom = e.swappedFromId ? exMap.get(e.swappedFromId)?.name : undefined;
  // Last set to failure: picked when the workout started (stored on the entry, so it never changes mid-workout)
  const failSetId = !s.deload && e.toFailure && !moot
    ? [...e.sets].reverse().find((x) => x.type === "working" || x.type === "failure")?.id : undefined;

  return (
    <article className="glass edge" onClick={onFocus}
      style={{ padding: 14, borderRadius: 22, transition: "box-shadow .35s, border-color .35s, opacity .35s",
        // All sets done: green line around the card
        borderColor: allDone ? "var(--good)" : focused ? "color-mix(in srgb, var(--neon) 55%, transparent)" : undefined,
        boxShadow: allDone ? "0 0 0 1px var(--good), 0 0 22px -8px var(--good)" : focused ? "0 0 0 1px color-mix(in srgb,var(--neon) 30%,transparent), 0 18px 50px -20px var(--glow)" : undefined,
        opacity: allDone && !focused ? 0.9 : 1 }}>
      <div className="row" data-swipe-cover style={{ alignItems: "flex-start", gap: 10, paddingRight: 14 }}>
        {/* Number, name and figure: one tap target that opens how to do it */}
        <button className="row grow entry-handle" style={{ textAlign: "left", alignItems: "flex-start", gap: 10, minWidth: 0 }} onClick={(ev) => { ev.stopPropagation(); onDetail(); }} {...drag?.attributes} {...drag?.listeners} aria-label={`${ex.name}${allDone ? ", done" : ""}: ${e.sets.filter((x) => x.type !== "warmup" && x.type !== "drop").length} sets of ${repRange(e.repMin, e.repMax) || "—"}${ex.measure === "time" ? " seconds" : ""}, rest ${fmtRest(e.restSec)}${swappedFrom ? `, swapped from ${swappedFrom}` : ""}${e.extraSet ? ", one extra set" : ""}. How to do it`}>
          <span className="mono" style={{ width: 26, height: 26, flex: "none", display: "grid", placeItems: "center", borderRadius: 8, fontSize: 13, marginTop: 2,
            background: allDone ? "var(--good)" : focused ? "var(--neon)" : "var(--surface-2)", color: allDone || focused ? "var(--on-neon)" : "var(--muted)", boxShadow: allDone ? "0 0 12px var(--good)" : focused ? "0 0 12px var(--glow)" : "none", transition: "all .3s" }}>
            {allDone ? <Icon name="check" size={16} stroke={3} /> : index + 1}
          </span>
          <span className="grow" style={{ display: "block" }}>
          <div style={{ font: "700 21px/1.1 var(--display)", letterSpacing: ".01em" }}>{ex.name} {ex.isHeavy && <span className="star" role="img" aria-label="key lift">★</span>}</div>
          <div className="muted" style={{ fontSize: 13, marginTop: 3 }}>
            {e.sets.filter((x) => x.type !== "warmup" && x.type !== "drop").length} × {repRange(e.repMin, e.repMax) || "—"}{ex.measure === "time" && e.repMin != null ? " s" : ""}{e.sets.some((x) => x.type === "drop") ? " + drop" : ""} · rest {fmtRest(e.restSec)}
            {swappedFrom && <> · <span style={{ color: "var(--neon-2)" }}>swapped from {swappedFrom}</span></>}
          </div>
          {e.extraSet && <div className="extra-why"><span className="extra-tag">+1 set</span> {e.extraSet.map((w) => w.replace(/ \(skipped[^)]*\)$/, "")).join(" · ")}</div>}
          </span>
          <Figure spec={ex.figure} size={88} trim still={!focused} timing={tempoTiming(ex.tempo, ex.id)} />
        </button>
      </div>

      {/* The plan's note, then the exercise's own (stays until removed) */}
      {[planNote, e.notes].map((n, i) => n && (i === 0 || n !== planNote) && <div key={i} className="row" style={{ gap: 8, alignItems: "center", fontSize: 13, marginTop: 8, padding: "8px 10px", borderRadius: 10, background: "var(--surface-2)" }}><span style={{ display: "inline-flex", flex: "none" }}><Icon name="note" size={15} /></span><span>{n}</span></div>)}

      {(last || hint.kind !== "none" || s.deload || (lastLight && !allDone) || sugExtra || sugFail || easySpot) && (
        <div style={{ marginTop: 10, display: "grid", gap: 6 }}>
          {last && <div className="mono muted" style={{ fontSize: 13 }}>Last: {setsLine(last.entry.sets)}</div>}
          {easySpot && !allDone && <div className="spot-cue"><Icon name="timer" size={18} /><span className="grow">Spotlight week 1: stop 2–3 reps short.</span></div>}
          {s.deload && !allDone && (
            <div className="row" style={{ padding: "8px 10px", borderRadius: 12, fontSize: 14, border: "1px solid color-mix(in srgb,var(--neon-2) 40%,transparent)", background: "color-mix(in srgb,var(--neon-2) 10%,transparent)" }}>
              <span style={{ color: "var(--neon-2)" }}><Icon name="timer" size={18} /></span>
              <span className="grow">Deload: weights are 10% lighter. Stop every set with {DELOAD.repsLeft} reps left.</span>
            </div>
          )}
          {hint.kind !== "none" && !hintUsed && !allDone && (
            <div className="row" style={{ padding: "8px 10px", borderRadius: 12, background: "var(--glow-soft)", border: "1px solid color-mix(in srgb,var(--neon) 30%,transparent)" }}>
              <span style={{ color: "var(--neon-ink)" }}><Icon name={hint.kind === "lowerWeight" ? "down" : "up"} size={18} /></span>
              <span className="grow" style={{ fontSize: 14 }}>
                {hint.kind === "lowerWeight"
                  ? newRange ? <>New rep range: last time {fmtNum(hint.from)} × {hint.got}. Start at <b className="mono">{fmtNum(hint.weight)}{loadSuffix(ex)}</b> × {hint.reps}.</>
                  : <>You got {hint.got} reps at {fmtNum(hint.from)} last time, the plan says {repRange(repMin, repMax)}. Go down to <b className="mono">{fmtNum(hint.weight)}{loadSuffix(ex)}</b> × {hint.reps}.</>
                  : ex.measure === "time" ? <>You held {repMax} s on every set last time. Add a little weight: <b className="mono">{fmtNum(hint.weight)}{loadSuffix(ex)}</b> × {hint.reps} s.</>
                  : failReps != null ? <>Your failure set reached {failReps} reps last time. Go up to <b className="mono">{fmtNum(hint.weight)}{loadSuffix(ex)}</b> × {hint.reps}.</>
                  : <>You reached {repMax} reps on every set last time. Go up to <b className="mono">{fmtNum(hint.weight)}{loadSuffix(ex)}</b> × {hint.reps}.</>}
              </span>
              <button className="btn btn-ghost hit" style={{ minHeight: 36, padding: "0 12px", fontSize: 14 }}
                aria-label={`Use ${fmtNum(hint.weight)} × ${hint.reps} for ${ex.name}`} onClick={(ev) => { ev.stopPropagation(); commit(applyHint(s, e.id, hint.weight, hint.reps)); markUsed(); }}>Use</button>
            </div>
          )}
          {sugExtra && (
            <div className="row" style={{ padding: "8px 10px", borderRadius: 12, background: "var(--glow-soft)", border: "1px solid color-mix(in srgb,var(--neon) 30%,transparent)" }}>
              <span style={{ color: "var(--neon-ink)" }}><Icon name="plus" size={18} /></span>
              <span className="grow" style={{ fontSize: 14 }}>{sugExtra.join(" · ")}. Add a set to catch up.</span>
              <button className="btn btn-ghost hit" style={{ minHeight: 36, padding: "0 12px", fontSize: 14 }} aria-label={`Add a set to ${ex.name}`} onClick={(ev) => { ev.stopPropagation(); commit(takeExtra(s, e.id)); }}>Add</button>
            </div>
          )}
          {sugFail && (
            <div className="row" style={{ padding: "8px 10px", borderRadius: 12, background: "var(--glow-soft)", border: "1px solid color-mix(in srgb,var(--neon) 30%,transparent)" }}>
              <span style={{ color: "var(--warn)" }}><Icon name="flame" size={18} /></span>
              <span className="grow" style={{ fontSize: 14 }}>Take the last set to failure.</span>
              <button className="btn btn-ghost hit" style={{ minHeight: 36, padding: "0 12px", fontSize: 14 }} aria-label={`Take the last set of ${ex.name} to failure`} onClick={(ev) => { ev.stopPropagation(); commit(takeFailure(s, e.id)); }}>Use</button>
            </div>
          )}
          {lastLight && hint.kind === "none" && !allDone && !nowLight && !tipOff && (
            <div className="effort-note"><Icon name="flame" size={18} /><span className="grow"><b>Last time:</b> {effortLine(lastGap!, last?.entry.repMax ?? repMax, ex.incrementLb, settings.units, !!ex.assisted).replace(/^F/, "f")}</span>
              <button type="button" className="tip-x" aria-label="Hide this tip" onClick={(ev) => { ev.stopPropagation(); hideTip(); }}><Icon name="close" size={16} /></button></div>
          )}
        </div>
      )}

      {/* VoiceOver: why the set can't be done yet (the button only shakes) */}
      {missing && <span key={missing.n} className="sr-only" role="alert">{(() => { const x = e.sets.find((y) => y.id === missing.id); return x && !x.done ? needsValues(x, ex) : null; })()}</span>}
      <div style={{ marginTop: 18, display: "grid", gap: 6 }}>
        {e.sets.map((x) => {
          const isSel = selected?.id === x.id && focused;
          const t = TYPE_UI[x.type];
          return (
            <div key={x.id} className={x.id === failSetId && isSel && !x.done ? "fail-set" : undefined} style={{ borderRadius: 14, background: isSel ? "var(--surface-2)" : "transparent", border: `1px solid ${isSel ? "var(--line-strong)" : "transparent"}`, transition: "all .25s var(--ease)" }}>
              <div className="row" style={{ minHeight: 48, padding: "0 4px 0 6px" }}>
                <button className="hit" aria-label={`Set ${e.sets.indexOf(x) + 1} type: ${t.long}. Tap to change`} title={t.long}
                  onClick={(ev) => { ev.stopPropagation(); commit(updateSet(s, e.id, x.id, { type: TYPES[(TYPES.indexOf(x.type) + 1) % TYPES.length] })); }}
                  style={{ width: 40, height: 36, borderRadius: 10, font: "700 15px var(--mono)", color: t.color, border: `1px solid color-mix(in srgb, ${t.color} 45%, transparent)` }}>
                  {t.short || workIdx(x)}
                </button>
                <button className="grow mono" style={{ textAlign: "left", fontSize: 18, padding: "8px 6px", color: x.done ? "var(--ink)" : "var(--muted)" }}
                  onClick={(ev) => { ev.stopPropagation(); onFocus(); setSel(x.id); }}
                  aria-label={`Set ${e.sets.indexOf(x) + 1}: ${x.weight == null ? "no weight" : fmtW(x.weight) + " " + loadUnit(ex, settings.units)} × ${x.reps ?? "no"} ${ex.measure === "time" ? "seconds" : "reps"}${x.id === failSetId ? ", to failure" : ""}. Edit`}>
                  {fmtW(x.weight)}<span style={{ fontSize: 12 }}>{x.weight != null ? loadSuffix(ex) : ""}</span> <span style={{ opacity: 0.6 }}>×</span> {x.reps ?? "—"}{ex.measure === "time" && x.reps != null ? " s" : ""}
                  {x.id === failSetId && <span className="fail-tag" title="Last set: go to failure"><Icon name="flame" size={14} /> failure</span>}
                </button>
                <button key={missing?.id === x.id ? "m" + missing.n : "c"} className={"hit" + (missing?.id === x.id && missing.from === "check" && !x.done ? " shake" : "")} aria-label={`Set ${e.sets.indexOf(x) + 1}: ${x.done ? "mark not done" : "mark done"}`} aria-pressed={x.done}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    // Can't be done without weight and reps: shake, open the set (if it's the next one) and mark what's missing
                    if (!x.done && needsValues(x, ex)) { refuse(x, "check"); return; }
                    setSel(null); onToggle(x);
                  }}
                  style={{ width: 48, height: 40, borderRadius: 12, display: "grid", placeItems: "center", transition: "all .25s var(--ease)",
                    background: x.done ? "var(--good)" : "transparent", color: x.done ? "var(--on-neon)" : "var(--muted)",
                    border: `1.5px solid ${x.done ? "var(--good)" : "var(--line-strong)"}`, boxShadow: x.done && settings.glow !== false ? "0 0 16px -2px var(--good)" : "none",
                    transform: x.done ? "scale(1)" : "scale(.96)" }}>
                  <Icon name="check" size={22} stroke={2.6} />
                </button>
              </div>
              {/* A done set opens too (to fix a typo); its button closes it and it stays done */}
              {isSel && (
                <div style={{ padding: "4px 10px 12px", display: "grid", gap: 10, animation: "pageIn .3s var(--ease) both" }} onClick={(ev) => ev.stopPropagation()}>
                  <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 8, alignItems: "end" }}>
                    <Stepper invalid={missing?.id === x.id && ex.equipment !== "bodyweight" && !(x.weight != null && x.weight > 0)} label="Weight" suffix={loadUnit(ex, settings.units)} max={settings.units === "kg" ? 2267 : 5000} value={x.weight} step={ex.incrementLb || WEIGHT_RULES[settings.units].step} onChange={(v) => commit(editSet(s, e.id, x.id, { weight: v }))} />
                    <Stepper invalid={missing?.id === x.id && !(x.reps != null && x.reps > 0)} label={ex.measure === "time" ? "Seconds" : "Reps"} value={x.reps} step={ex.measure === "time" ? 5 : 1} decimals={false} max={1000} empty={repMin} onChange={(v) => commit(editSet(s, e.id, x.id, { reps: v }))} />
                  </div>
                  {ex.measure === "time" && <HoldTimer onStop={(sec) => commit(updateSet(s, e.id, x.id, { reps: sec }))} />}
                  {x.type === "drop" && <div className="fail-cue drop-cue"><Icon name="down" size={18} /><span><b>Drop set: lower the weight, no rest.</b> Go until you can't do another clean rep.</span></div>}
                  {x.id === failSetId && <div className="fail-cue"><Icon name="flame" size={18} /><span><b>Last set: go to failure.</b> Keep going until you can't do another clean rep.{e.failWhy?.some((w) => w !== MANUAL_WHY) ? <FailWhy why={e.failWhy} /> : null}</span></div>}
                  {plateSides(ex) && x.weight != null && x.weight > 0 && <Plates weight={plateSides(ex) === "both" ? x.weight / 2 : x.weight} single={ex.singleSleeve} />}
                  <button key={missing?.id === x.id ? missing.n : 0} className={"btn btn-primary btn-xl" + (missing?.id === x.id && missing.from === "done" ? " shake" : "")} style={{ minHeight: 56 }} onClick={() => { if (needsValues(x, ex)) return refuse(x, "done"); setSel(null); if (!x.done) onToggle(x); }}>
                    <Icon name="check" size={22} stroke={2.6} /> {x.done ? "Save" : <>Done{e.sets.indexOf(x) === e.sets.length - 1 ? "" : ` · set ${e.sets.indexOf(x) + 1}`}</>}
                  </button>
                  <button className="btn btn-quiet hit" style={{ minHeight: 36, fontSize: 13 }} onClick={() => removeWithUndo(x)}><Icon name="trash" size={16} /> Remove this set</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {nowLight && <div className="effort-note" style={{ marginTop: 8 }}><Icon name="flame" size={18} /><span>{effortLine(gap!, repMax, ex.incrementLb, settings.units, !!ex.assisted)}</span></div>}
      <button className="btn btn-quiet btn-block hit" style={{ marginTop: 4, minHeight: 40, fontSize: 14 }} onClick={(ev) => { ev.stopPropagation(); commit(addSet(s, e.id)); onFocus(); }}>
        <Icon name="plus" size={18} /> Add set
      </button>
    </article>
  );
}

/** Forget a workout's remembered flags (focus, hidden tip, used hint) once it is finished or discarded. */
function forgetWorkoutKeys(id: string) {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith("bf-") && k.includes(id)) localStorage.removeItem(k); } catch { /* storage blocked */ }
}

/** Why a set can't be marked done yet, or null when it can: reps always, weight unless it's a bodyweight exercise. */
function needsValues(x: LoggedSet, ex: Exercise): string | null {
  const noW = ex.equipment !== "bodyweight" && (x.weight == null || x.weight <= 0), noR = x.reps == null || x.reps <= 0;
  return noW && noR ? "Enter weight and reps first" : noW ? "Enter the weight first" : noR ? (ex.measure === "time" ? "Enter the seconds first" : "Enter the reps first") : null;
}

/** Whether the workout shows plates: "one" = the weight is one sleeve's (per side, or a single sleeve); "both" = a
 *  plate-loaded machine logged as all its plates (two sides: half goes on each). */
const plateSides = (ex: Exercise): "one" | "both" | null =>
  ex.loadMode === "perSide" || ex.singleSleeve ? "one" : ex.equipment === "plateMachine" && ex.loadMode === "total" ? "both" : null;

/** Plates to load, as small pills: "(45) × 3  (35) × 1". Standard gym plates, unlimited. */
function Plates({ weight, single }: { weight: number; single?: boolean }) {
  const u = useUnit();
  const r = platesFor(weight, u);
  const label = single ? "Plates" : "Plates per side";
  const groups = groupPlates(r.plates);
  return (
    <div className="plates">
      <div className="plates-chips" role="img" aria-label={`${label}: ${groups.map((g) => `${g.count} × ${fmtNum(g.weight)}`).join(", ")}`}><span className="eyebrow" style={{ fontSize: 10 }} aria-hidden="true">{label}</span>
        {groups.map((g) => <span key={g.weight} className="plate-chip mono" aria-hidden="true"><span className="plate-dot">{fmtNum(g.weight)}</span>× {g.count}</span>)}
      </div>
      {r.remainder > 0 && <span className="plates-warn" style={{ color: "var(--warn)", fontSize: 13 }}>+{fmtNum(r.remainder)} {u} can't be loaded with standard plates</span>}
    </div>
  );
}

/** The reasons a set goes to failure: hidden behind "Why?", shown as bullets in two columns. */
function FailWhy({ why }: { why: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="fail-why-btn" aria-expanded={open} onClick={(ev) => { ev.stopPropagation(); setOpen((o) => !o); }}>{open ? "Hide" : "Why?"}</button>
      {open && <ul className="fail-why muted">{why.map((w) => <li key={w}>{w.replace(/ (in this workout|today)$/, "")}</li>)}</ul>}
    </>
  );
}

/** Hold timer: counts up while you hold; Stop fills the set's seconds. */
function HoldTimer({ onStop }: { onStop: (sec: number) => void }) {
  const [start, setStart] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (start == null) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [start]);
  const sec = start == null ? 0 : Math.max(0, Math.floor((now - start) / 1000));
  return (
    <button className={"btn btn-block " + (start == null ? "btn-ghost" : "btn-primary")} style={{ minHeight: 48 }}
      onClick={() => { if (start == null) { setStart(Date.now()); setNow(Date.now()); } else { onStop(Math.max(1, sec)); setStart(null); } }}>
      <Icon name="timer" size={20} /> {start == null ? "Start hold" : <>Stop · <span className="mono">{sec} s</span></>}
    </button>
  );
}
