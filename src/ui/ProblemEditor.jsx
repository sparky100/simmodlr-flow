// ui/ProblemEditor.jsx — where an owner gives a model its question (Access tab).
//
// The question, how it is measured and the settings a reader may move all live
// in model.problem (engine/problem-page.js). Viewers who open the model then
// see the question page instead of the plain settings-and-run page. Nothing
// here runs the model; it only frames it.
import { useMemo, useState } from "react";
import { Btn } from "./shared/components.jsx";
import { useTheme } from "./shared/ThemeContext.jsx";
import { enumerateSweepableParams } from "../engine/sweep-params.js";
import { resolveLevers, resolveProblem } from "../engine/problem-page.js";

const SANS = "Inter,'Segoe UI',Arial,sans-serif";

/** @param {{ model: Record<string, any>, setField: (key: string, value: any) => void }} props */
export function ProblemEditor({ model, setField }) {
  const { C, FONT } = useTheme();
  const raw = model.problem && typeof model.problem === "object" ? model.problem : {};
  const levers = Array.isArray(raw.levers) ? raw.levers : [];
  const measures = Array.isArray(raw.measures) ? raw.measures : [];
  const [picking, setPicking] = useState(false);
  const [filter, setFilter] = useState("");
  const [picked, setPicked] = useState(/** @type {string[]} */ ([]));
  const [newLabel, setNewLabel] = useState("");

  const write = patch => {
    const next = { ...raw, ...patch };
    const empty = !(next.question || "").trim() && !(next.levers || []).length && !(next.measures || []).length && !(next.caveat || "").trim();
    setField("problem", empty ? null : next);
  };

  const params = useMemo(() => (picking ? enumerateSweepableParams(model) : []), [picking, model]);
  const shown = params.filter(p => `${p.label} ${p.subLabel || ""}`.toLowerCase().includes(filter.trim().toLowerCase())).slice(0, 80);
  const valid = resolveProblem(model);
  const broken = valid ? resolveLevers(model, valid).broken : [];

  const box = { background: C.bg, border: `1px solid ${C.border}`, borderRadius: 4, color: C.text, fontFamily: SANS, fontSize: 12, padding: "6px 8px" };
  const num = v => (v === "" ? "" : Number(v));

  const addLever = () => {
    const values = picked.map(path => params.find(p => p.path === path)?.currentValue).filter(v => Number.isFinite(v));
    const lo = values.length ? Math.min(...values) : 0;
    const hi = values.length ? Math.max(...values) : 10;
    write({
      levers: [...levers, {
        label: newLabel.trim() || params.find(p => p.path === picked[0])?.label || "Setting",
        paths: picked,
        min: Math.max(0, Math.floor(lo * 0.5)),
        max: Math.max(Math.ceil(hi * 1.5), Math.floor(lo * 0.5) + 1),
      }],
    });
    setPicking(false); setPicked([]); setFilter(""); setNewLabel("");
  };

  return (
    <section aria-label="The question" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ fontSize: 18, fontWeight: 700, color: C.text, fontFamily: SANS, borderBottom: `1px solid ${C.border}`, paddingBottom: 4 }}>The question</div>
      <div style={{ fontSize: 11, color: C.muted, fontFamily: FONT, lineHeight: 1.5 }}>
        Say what this model is for. Viewers then open it on that question, with the settings you choose below and the outcomes that answer it. Leave the question empty to keep the plain settings page.
      </div>
      <input
        value={raw.question || ""}
        onChange={e => write({ question: e.target.value })}
        placeholder="For example: What would it take for 95% of people to be seen within 4 hours?"
        aria-label="The question this model explores"
        maxLength={200}
        style={{ ...box, fontSize: 13 }}
      />

      <div style={{ fontSize: 12, fontWeight: 700, color: C.text, fontFamily: SANS }}>Outcomes that answer it</div>
      {measures.map((m, i) => (
        <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <input value={m.label || ""} aria-label="Outcome name" placeholder="Through in 4 hours" onChange={e => write({ measures: measures.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} style={{ ...box, flex: 1, minWidth: 150 }} />
          <select aria-label="Outcome kind" value={m.kind || "within"} onChange={e => write({ measures: measures.map((x, j) => (j === i ? { ...x, kind: e.target.value } : x)) })} style={box}>
            <option value="within">share finished within</option>
            <option value="over">share taking more than</option>
          </select>
          <input type="number" min={1} aria-label="Time limit" value={m.limit ?? ""} onChange={e => write({ measures: measures.map((x, j) => (j === i ? { ...x, limit: num(e.target.value) } : x)) })} style={{ ...box, width: 70 }} />
          <span style={{ fontSize: 11, color: C.muted, fontFamily: FONT }}>{model.timeUnit || "minutes"}, goal</span>
          <select aria-label="Goal direction" value={m.goal?.operator || ""} onChange={e => write({ measures: measures.map((x, j) => (j === i ? { ...x, goal: e.target.value ? { operator: e.target.value, percent: x.goal?.percent ?? 95 } : undefined } : x)) })} style={box}>
            <option value="">none</option>
            <option value=">=">at least</option>
            <option value="<=">at most</option>
          </select>
          {m.goal && <>
            <input type="number" min={0} max={100} aria-label="Goal percent" value={m.goal.percent ?? ""} onChange={e => write({ measures: measures.map((x, j) => (j === i ? { ...x, goal: { ...x.goal, percent: num(e.target.value) } } : x)) })} style={{ ...box, width: 60 }} />
            <span style={{ fontSize: 11, color: C.muted, fontFamily: FONT }}>%</span>
          </>}
          <Btn small variant="danger" ariaLabel={`Remove outcome ${m.label || i + 1}`} onClick={() => write({ measures: measures.filter((_, j) => j !== i) })}>✕</Btn>
        </div>
      ))}
      {measures.length < 6 && (
        <div><Btn small variant="ghost" onClick={() => write({ measures: [...measures, { label: "", kind: "within", limit: 240 }] })}>+ Add an outcome</Btn></div>
      )}

      <div style={{ fontSize: 12, fontWeight: 700, color: C.text, fontFamily: SANS, marginTop: 6 }}>Settings a reader can move</div>
      {levers.map((l, i) => (
        <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <input value={l.label || ""} aria-label="Setting name" onChange={e => write({ levers: levers.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} style={{ ...box, flex: 1, minWidth: 150 }} />
          <label style={{ fontSize: 10, color: C.muted, fontFamily: FONT }}>Min</label>
          <input type="number" aria-label={`Minimum for ${l.label}`} value={l.min ?? ""} onChange={e => write({ levers: levers.map((x, j) => (j === i ? { ...x, min: num(e.target.value) } : x)) })} style={{ ...box, width: 64 }} />
          <label style={{ fontSize: 10, color: C.muted, fontFamily: FONT }}>Max</label>
          <input type="number" aria-label={`Maximum for ${l.label}`} value={l.max ?? ""} onChange={e => write({ levers: levers.map((x, j) => (j === i ? { ...x, max: num(e.target.value) } : x)) })} style={{ ...box, width: 64 }} />
          <span style={{ fontSize: 11, color: C.muted, fontFamily: FONT }}>{(l.paths || []).length} row{(l.paths || []).length === 1 ? "" : "s"}</span>
          <Btn small variant="danger" ariaLabel={`Remove setting ${l.label}`} onClick={() => write({ levers: levers.filter((_, j) => j !== i) })}>✕</Btn>
        </div>
      ))}
      {broken.length > 0 && (
        <div style={{ fontSize: 11, color: C.red, fontFamily: FONT }}>No longer in the model, so hidden from readers: {broken.join(", ")}.</div>
      )}
      {!picking && levers.length < 8 && (
        <div><Btn small variant="ghost" onClick={() => setPicking(true)}>+ Add a setting</Btn></div>
      )}
      {picking && (
        <div style={{ background: C.panel, border: `1px solid ${C.border}`, borderRadius: 8, padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 11, color: C.muted, fontFamily: FONT, lineHeight: 1.5 }}>
            Tick every row this setting should move together, such as one shift on each day of the week. Narrow the list by typing part of a name.
          </div>
          <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filter, for example Doctor 14:00" aria-label="Filter settings" style={box} />
          <div style={{ display: "flex", gap: 8 }}>
            <Btn small variant="ghost" onClick={() => setPicked(p => [...new Set([...p, ...shown.map(s => s.path)])])}>Tick all shown</Btn>
            <Btn small variant="ghost" onClick={() => setPicked([])}>Clear</Btn>
          </div>
          <div style={{ maxHeight: 220, overflowY: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
            {shown.map(p => (
              <label key={p.path} style={{ fontSize: 12, color: C.text, fontFamily: SANS, display: "flex", gap: 6, alignItems: "center", minHeight: 28 }}>
                <input type="checkbox" checked={picked.includes(p.path)} onChange={e => setPicked(cur => (e.target.checked ? [...cur, p.path] : cur.filter(x => x !== p.path)))} />
                {p.label}{p.subLabel ? ` (${p.subLabel})` : ""} — {p.currentValue === Infinity ? "unlimited" : p.currentValue}
              </label>
            ))}
            {shown.length === 0 && <div style={{ fontSize: 11, color: C.muted, fontFamily: FONT }}>Nothing matches.</div>}
          </div>
          <input value={newLabel} onChange={e => setNewLabel(e.target.value)} placeholder="Name readers will see" aria-label="Name for this setting" style={box} />
          <div style={{ display: "flex", gap: 8 }}>
            <Btn small variant="primary" disabled={!picked.length} onClick={addLever}>Add setting ({picked.length} row{picked.length === 1 ? "" : "s"})</Btn>
            <Btn small variant="ghost" onClick={() => { setPicking(false); setPicked([]); }}>Cancel</Btn>
          </div>
        </div>
      )}

      <div style={{ fontSize: 12, fontWeight: 700, color: C.text, fontFamily: SANS, marginTop: 6 }}>How far to trust it</div>
      <textarea
        value={raw.caveat || ""}
        onChange={e => write({ caveat: e.target.value })}
        rows={4}
        maxLength={1200}
        aria-label="How far readers should trust this model"
        placeholder="Say plainly what comes from data, what is guessed, and what has been checked by someone who does the job."
        style={{ ...box, fontSize: 12, lineHeight: 1.5, resize: "vertical" }}
      />
    </section>
  );
}
