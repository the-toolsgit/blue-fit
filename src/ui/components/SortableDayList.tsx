// A plan day's exercise list (Plan tab and Today). Tap a row to open the exercise; press and hold (or drag with a mouse)
// to move it up or down. With onDelete, swipe a row left to delete it (short swipe shows Delete, long swipe deletes). Loaded lazily so the drag library isn't in the startup bundle.
import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent, type Modifier } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { type ReactNode } from "react";
import type { Exercise, Slot } from "../../core/types";
import { fmtRest, repRange } from "../format";
import { isSpotlightSlot, slotSetsOn } from "../../core/spotlight";
import { vibrate } from "../device";
import { FailFlame } from "./FailFlame";
import { Figure } from "./Figure";
import { Icon } from "./Icon";
import { FigureTap, useSwipeDelete } from "./swipeDelete";

/** Rows only move up and down. */
const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

function Row({ slot, ex, index, onOpen, onDelete, onFigure, fail, content, week, ss }: { slot: Slot; ex: Exercise; index: number; onOpen: () => void; onDelete?: () => void; onFigure?: () => void; fail?: string[]; content?: ReactNode; week?: number | null; ss?: string }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: slot.id });
  const sw = useSwipeDelete(onDelete);
  const { dx } = sw;
  return (
    <div ref={(n) => { setNodeRef(n); sw.wrap.current = n; }} className={"day-row" + (ss ?? "") + (isDragging ? " dragging" : "") + (dx ? " swiping" : "")} data-noswipe={onDelete ? (dx ? "" : "left") : undefined}
      style={{ transform: CSS.Transform.toString(transform), transition }} onClickCapture={sw.onClickCapture}>
      {sw.button}
      <button className="list-row" onClick={() => (dx ? sw.setDx(0) : onOpen())} {...attributes} {...listeners} aria-roledescription="Exercise. Press and hold to move it."
        style={sw.slide}>
        {content ?? <>
        <span className="mono muted" style={{ width: 16, fontSize: 13 }}>{index + 1}</span>
        {onFigure ? <FigureTap name={ex.name} onTap={() => (dx ? sw.setDx(0) : onFigure())}><Figure spec={ex.figure} size={44} still className="thin" /></FigureTap> : <Figure spec={ex.figure} size={44} still className="thin" />}
        <span className="grow">
          <span style={{ display: "block", fontWeight: 600 }}>{ex.name} {ex.isHeavy && <span className="star">★</span>}<FailFlame why={fail} /></span>
          <span className="muted" style={{ fontSize: 12 }}>{isSpotlightSlot(slot) ? <span className="spot-ink">Spotlight · </span> : null}{slot.supersetGroup ? `Superset ${slot.supersetGroup} · ` : ""}{slot.notes ? `${slot.notes} · ` : ""}rest {fmtRest(slot.restSec)}</span>
        </span>
        <span className="mono" style={{ whiteSpace: "nowrap" }}>{slotSetsOn(slot, week ?? null)} × {repRange(slot.repMin, slot.repMax, ex?.measure === "time")}{slot.dropSet && !slot.supersetGroup && <span className="drop-tag">+drop</span>}</span>
        <Icon name="chevron" size={16} />
        </>}
      </button>
    </div>
  );
}

export function SortableDayList({ slots, exMap, onOpen, onMove, onDelete, onFigure, fail, row, week }: {
  /** A Spotlight plan's week (its Spotlight exercises show this week's sets) */
  week?: number | null;
  slots: Slot[]; exMap: Map<string, Exercise>; onOpen: (slot: Slot) => void; onMove: (from: number, to: number) => void; fail?: Map<string, string[]>;
  /** Swipe a row left to delete it (Plan tab) */
  onDelete?: (slot: Slot) => void;
  /** Tap a row's line man: the exercise's how-to (Plan tab) */
  onFigure?: (slot: Slot) => void;
  /** Custom row content (Today's list); defaults to the Plan tab's row */
  row?: (slot: Slot, ex: Exercise, index: number) => ReactNode;
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 280, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    onMove(slots.findIndex((s) => s.id === e.active.id), slots.findIndex((s) => s.id === e.over!.id));
  };
  const shown = slots.filter((s) => exMap.has(s.exerciseId));
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[verticalOnly]} onDragStart={() => vibrate(10)} onDragEnd={onDragEnd}>
      <SortableContext items={shown.map((s) => s.id)} strategy={verticalListSortingStrategy}>
        {shown.map((s, i) => <Row key={s.id} ss={ssClass(shown, i)} slot={s} ex={exMap.get(s.exerciseId)!} index={i} onOpen={() => onOpen(s)} onDelete={onDelete ? () => onDelete(s) : undefined} onFigure={onFigure ? () => onFigure(s) : undefined} fail={fail?.get(s.id)} content={row?.(s, exMap.get(s.exerciseId)!, i)} week={week} />)}
      </SortableContext>
    </DndContext>
  );
}

/** Supersets get the cyan bracket on the left (Dec 9 2026, Leo: same as in the workout): " ss", plus first/last */
function ssClass(slots: Slot[], i: number): string {
  const g = slots[i].supersetGroup;
  if (!g) return "";
  return " ss" + (slots[i - 1]?.supersetGroup !== g ? " ss-first" : "") + (slots[i + 1]?.supersetGroup !== g ? " ss-last" : "");
}
