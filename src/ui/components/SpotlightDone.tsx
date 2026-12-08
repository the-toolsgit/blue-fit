// The end of a Spotlight block on Today (Dec 7 2026): the 6 weeks are done, the user picks what's next. Until then the
// plan keeps running at its weeks 4–6 sets.
import { FLEX } from "../../core/figure/poses";
import type { Routine } from "../../core/types";
import { go } from "../router";
import { Figure } from "./Figure";

/** sessionStorage key: Plan editor opens Build my plan with this plan's answers, on the Plan type step */
export const wizardStartKey = (routineId: string) => "bf-wizard-start-" + routineId;

export function SpotlightDone({ routine }: { routine: Routine }) {
  const open = (mode: "spotlight" | "traditional") => {
    try { sessionStorage.setItem(wizardStartKey(routine.id), mode); } catch { /* ignore */ }
    go(`plan-edit/${routine.id}`);
  };
  return (
    <section className="glass edge spot-done" role="status">
      <div className="row" style={{ alignItems: "flex-start", gap: 12 }}>
        <div className="fig-stage" style={{ flex: "none" }}><Figure spec={FLEX} size={70} speed={0.6} /></div>
        <div className="grow">
          <span className="eyebrow spot-ink">Spotlight done</span>
          <h2 className="title-md" style={{ textTransform: "uppercase", marginTop: 4 }}>6 weeks complete</h2>
          <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>Pick a new Spotlight, or go back to a traditional plan. Your days, length and targets stay; until you pick, this plan keeps running.</p>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12 }}>
        <button type="button" className="btn btn-primary" onClick={() => open("spotlight")}>Switch Spotlight</button>
        <button type="button" className="btn btn-ghost" onClick={() => open("traditional")}>Back to traditional</button>
      </div>
    </section>
  );
}
