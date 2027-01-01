// ui/ProblemPage.jsx — a model that has a question, shown question-first.
//
// For a reader who did not build the model: the question at the top, a few
// levers they can move, and the outcomes that answer it, rerun on the real
// engine whenever a lever moves. Below that, plainly, what the model rests on
// and how far to trust it. The full model stays one step away (the ordinary
// stakeholder surface, "Open the settings and run it myself").
//
// Every number is a real replication run in this browser (runReplications);
// nothing is estimated. A change in progress is shown as "updating", never as
// the old answer under a new setting. Runs are not saved.
import { useEffect, useMemo, useRef, useState } from "react";
import { applyLeverValues, computeMeasure, contestedAssumptions, leverBacking, resolveLevers, waitsByQueue } from "../engine/problem-page.js";
import { runReplications } from "../engine/replication-runner.js";
import { summarizeReplicationResults } from "../engine/statistics.js";
import { estimateMaxCycles } from "../engine/complexity-estimator.js";
import { coverageSummary } from "../engine/backing-links.js";
import { buildGoalGapsFromResults } from "../llm/prompts.js";
import { CI_METRICS, buildGoalOutcomes, makeBatchResult } from "./execute/executeHelpers.js";
import { buildGoalChips } from "./public/publicOutcomes.js";
import { EarlyStopNotice } from "./shared/EarlyStopNotice.jsx";
import { Btn } from "./shared/components.jsx";
import { useTheme } from "./shared/ThemeContext.jsx";

const SANS = "Inter,'Segoe UI',Arial,sans-serif";
const SETTLE_MS = 600; // wait for the reader to stop dragging before rerunning

const BACKING_TEXT = {
  evidenced: "From data",
  assumed: "Assumed",
  unbacked: "Not backed",
};

const fmtPercent = v => (v == null ? "—" : `${v >= 10 ? Math.round(v) : v.toFixed(1)}%`);
const fmtDelta = (v, today) => {
  if (v == null || today == null) return null;
  const d = v - today;
  if (Math.abs(d) < 0.05) return "same as today";
  return `${d > 0 ? "+" : "−"}${Math.abs(d) >= 10 ? Math.round(Math.abs(d)) : Math.abs(d).toFixed(1)} points vs today`;
};

/**
 * @param {{
 *   model: Record<string, any>,
 *   problem: import("../engine/problem-page.js").Problem,
 *   admission: Record<string, any>,
 *   schedulesMap: any,
 *   warmupPeriod: number,
 *   maxSimTime: number|null,
 *   onWatch?: (patchedModel: Record<string, any>) => void,
 *   onOpenSettings?: () => void,
 *   onBack?: () => void,
 *   subtitle?: string,
 * }} props
 */
export function ProblemPage({ model, problem, admission, schedulesMap, warmupPeriod, maxSimTime, onWatch, onOpenSettings, onBack, subtitle }) {
  const { C } = useTheme();
  const { levers, broken } = useMemo(() => resolveLevers(model, problem), [model, problem]);
  const [values, setValues] = useState(() => levers.map(l => l.today));
  // Each run: { status: "running"|"done"|"error", reps }
  const [todayRun, setTodayRun] = useState({ status: "running", reps: null });
  const [tryRun, setTryRun] = useState(null);
  const handles = useRef({ today: null, tryit: null });

  const clampValue = (lever, v) => Math.min(lever.max, Math.max(lever.min, Number(v)));
  const effective = levers.map((l, i) => (Number.isFinite(Number(values[i])) ? clampValue(l, values[i]) : l.today));
  const changed = levers.some((l, i) => effective[i] !== l.today);
  const changeKey = effective.join("|");

  const start = (slot, runModel, set) => {
    handles.current[slot]?.cancel?.();
    set({ status: "running", reps: null });
    handles.current[slot] = runReplications({
      model: runModel,
      replications: admission.replications,
      baseSeed: model.experimentDefaults?.seed ?? 0,
      warmupPeriod,
      maxSimTime,
      terminationCondition: null,
      maxCycles: estimateMaxCycles(admission.complexityEstimate),
      maxCEventScans: admission.effectiveSettings?.maxCEventScans,
      collectTimeSeries: false,
      schedulesMap,
      onComplete: reps => { handles.current[slot] = null; set({ status: "done", reps }); },
      onError: () => { handles.current[slot] = null; set({ status: "error", reps: null }); },
      onCancelled: () => {},
    });
  };

  // Today's answer: once, on arrival.
  useEffect(() => {
    const slots = handles.current;
    start("today", model, setTodayRun);
    return () => { slots.today?.cancel?.(); slots.tryit?.cancel?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model]);

  // The reader's answer: after they stop moving a lever.
  useEffect(() => {
    if (!changed) {
      handles.current.tryit?.cancel?.();
      handles.current.tryit = null;
      setTryRun(null);
      return undefined;
    }
    setTryRun({ status: "running", reps: null });
    const timer = setTimeout(() => {
      start("tryit", applyLeverValues(model, levers, effective), setTryRun);
    }, SETTLE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changeKey, model]);

  const shown = changed ? tryRun : todayRun;
  const updating = shown?.status === "running";
  const ready = shown?.status === "done" ? shown.reps : null;
  const todayReps = todayRun.status === "done" ? todayRun.reps : null;

  const measures = problem.measures.map(m => ({
    measure: m,
    now: ready ? computeMeasure(m, ready) : null,
    today: todayReps ? computeMeasure(m, todayReps) : null,
  }));

  const goalChips = useMemo(() => {
    if (!ready || !(model.goals || []).length) return [];
    try {
      const stats = summarizeReplicationResults(ready, CI_METRICS);
      const batch = makeBatchResult(ready, stats, maxSimTime, warmupPeriod);
      batch.goalOutcomes = buildGoalOutcomes(buildGoalGapsFromResults(model, batch));
      return buildGoalChips(batch);
    } catch {
      return [];
    }
  }, [ready, model, maxSimTime, warmupPeriod]);

  const queues = ready ? waitsByQueue(ready) : [];
  const longest = queues.length ? queues[0].mean : 0;
  const coverage = useMemo(() => {
    try { return coverageSummary(model); } catch { return null; }
  }, [model]);
  const contested = contestedAssumptions(model);

  const card = { background: C.panel, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16 };
  const heading = { fontSize: 11, color: C.muted, fontFamily: SANS, letterSpacing: 1.2, fontWeight: 700, marginBottom: 10, textTransform: "uppercase" };
  const tag = (kind) => {
    const colour = kind === "evidenced" ? C.green : kind === "assumed" ? C.amber : C.muted;
    return { fontSize: 11, fontWeight: 700, borderRadius: 99, padding: "1px 8px", marginLeft: 8, color: colour, border: `1px solid ${colour}66`, whiteSpace: "nowrap" };
  };

  const resetAll = () => setValues(levers.map(l => l.today));
  const runningNote = shown?.status === "error"
    ? "Something went wrong while running the model. Try again, or contact the model's owner."
    : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {ready && <EarlyStopNotice reps={ready} />}

      <div style={card}>
        <div style={heading}>The question</div>
        <h1 style={{ fontSize: 22, lineHeight: 1.3, fontWeight: 700, color: C.text, fontFamily: SANS, margin: "0 0 6px" }}>{problem.question}</h1>
        <p style={{ fontSize: 13, color: C.muted, fontFamily: SANS, lineHeight: 1.6, margin: 0 }}>
          {model.name}. {subtitle || "Move the settings and see what changes. Nothing here changes the real service."}
        </p>
        {onBack && <div style={{ marginTop: 10 }}><Btn small variant="ghost" onClick={onBack}>← Back to my models</Btn></div>}
      </div>

      <div style={card}>
        <div style={heading}>Settings you can change</div>
        {levers.length === 0 ? (
          <div style={{ fontSize: 13, color: C.muted, fontFamily: SANS, lineHeight: 1.6 }}>
            This model has no settings to move yet. The results below are for the model as it stands.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {levers.map((lever, i) => {
              const backing = leverBacking(model, lever.params);
              const id = `lever-${lever.index}`;
              const moved = effective[i] !== lever.today;
              return (
                <div key={lever.index} style={{ padding: "10px 0", borderTop: i ? `1px solid ${C.border}` : "none" }}>
                  <label htmlFor={id} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 14, fontWeight: 600, color: C.text, fontFamily: SANS }}>
                    <span>{lever.label}</span>
                    <span style={{ color: moved ? C.accent : C.text, whiteSpace: "nowrap" }}>{effective[i]}</span>
                  </label>
                  <input
                    id={id}
                    type="range"
                    min={lever.min}
                    max={lever.max}
                    step={1}
                    value={effective[i]}
                    onChange={e => setValues(v => v.map((x, j) => (j === i ? Number(e.target.value) : x)))}
                    style={{ width: "100%", margin: "8px 0 2px", height: 32, accentColor: C.accent }}
                  />
                  <div style={{ fontSize: 12, color: C.muted, fontFamily: SANS }}>
                    Today {lever.todayText}{lever.uniform ? "" : " (it varies by time of day; moving this sets every row to the same value)"}
                    <span style={tag(backing)}>{BACKING_TEXT[backing]}</span>
                  </div>
                </div>
              );
            })}
            {broken.length > 0 && (
              <div style={{ fontSize: 12, color: C.amber, fontFamily: SANS, marginTop: 6 }}>
                {broken.length === 1 ? "One setting is" : `${broken.length} settings are`} hidden because the model changed underneath {broken.length === 1 ? "it" : "them"}: {broken.join(", ")}. Let the owner know.
              </div>
            )}
            <div style={{ marginTop: 8 }}>
              <Btn small variant="ghost" disabled={!changed} onClick={resetAll}>Back to today</Btn>
            </div>
          </div>
        )}
      </div>

      <div style={card} aria-live="polite">
        <div style={heading}>
          {changed ? "What happens with your changes" : "What happens today"}
          {updating && <span style={{ marginLeft: 8, color: C.accent, textTransform: "none", letterSpacing: 0 }}>updating…</span>}
        </div>
        {runningNote && <div style={{ fontSize: 13, color: C.red, fontFamily: SANS }}>{runningNote}</div>}
        {measures.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, opacity: updating ? 0.45 : 1 }}>
            {measures.map(({ measure, now, today }, i) => {
              const met = now?.met;
              const tone = met == null ? C.border : met ? C.green : C.red;
              const delta = changed && now ? fmtDelta(now.value, today?.value) : null;
              return (
                <div key={i} style={{ border: `1px solid ${tone}`, borderRadius: 10, padding: 10 }}>
                  <div style={{ fontSize: 12, color: C.muted, fontFamily: SANS }}>{measure.label}</div>
                  <div style={{ fontSize: 28, fontWeight: 700, color: C.text, fontFamily: SANS, lineHeight: 1.15 }}>{fmtPercent(now?.value)}</div>
                  {measure.goal && (
                    <div style={{ fontSize: 12, fontWeight: 700, color: met == null ? C.muted : met ? C.green : C.red, fontFamily: SANS }}>
                      {met == null ? "No result yet" : met ? "Met" : "Not met"} · goal {measure.goal.operator === ">=" ? "at least" : measure.goal.operator === "<=" ? "at most" : measure.goal.operator === ">" ? "above" : "below"} {measure.goal.percent}%
                    </div>
                  )}
                  {now && (
                    <div style={{ fontSize: 11, color: C.muted, fontFamily: SANS, marginTop: 2 }}>
                      Single runs: {fmtPercent(now.low)} to {fmtPercent(now.high)}{delta ? ` · ${delta}` : ""}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {goalChips.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12, opacity: updating ? 0.45 : 1 }}>
            {goalChips.map(chip => (
              <span key={chip.key} title={chip.detail} style={{ fontSize: 12, fontFamily: SANS, color: C.text, border: `1px solid ${chip.status === "met" ? C.green : chip.status === "not-met" ? C.red : C.border}`, borderRadius: 99, padding: "3px 10px" }}>
                {chip.label}: <b style={{ color: chip.status === "met" ? C.green : chip.status === "not-met" ? C.red : C.muted }}>{chip.statusText}</b>
              </span>
            ))}
          </div>
        )}
        <div style={{ fontSize: 11, color: C.muted, fontFamily: SANS, marginTop: 10, lineHeight: 1.5 }}>
          Each figure comes from {admission.replications} runs of the model with different random variation. Shares count stays that finished; anyone still in the system when a run ended is not counted.
        </div>
      </div>

      {queues.length > 0 && (
        <div style={card}>
          <div style={heading}>Where the waiting is</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, opacity: updating ? 0.45 : 1 }}>
            {queues.map(q => (
              <div key={q.name} style={{ display: "grid", gridTemplateColumns: "minmax(90px, 140px) 1fr 64px", gap: 8, alignItems: "center", fontSize: 13, fontFamily: SANS, color: C.text }}>
                <span>{q.name}</span>
                <div style={{ height: 10, borderRadius: 5, background: C.border, overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${Math.max(3, (q.mean / longest) * 100)}%`, background: C.accent }} />
                </div>
                <span style={{ textAlign: "right" }}>{Math.round(q.mean)} {model.timeUnit === "hours" ? "hr" : model.timeUnit === "days" ? "days" : model.timeUnit === "seconds" ? "sec" : "min"}</span>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 11, color: C.muted, fontFamily: SANS, marginTop: 8 }}>
            Average wait in each place, longest first. A long average wait shows where people queue, not that adding capacity there will fix the question.
          </div>
        </div>
      )}

      <div style={card}>
        <div style={heading}>How far to trust this</div>
        {problem.caveat && (
          <p style={{ fontSize: 13, color: C.text, fontFamily: SANS, lineHeight: 1.6, margin: "0 0 10px" }}>{problem.caveat}</p>
        )}
        {coverage && coverage.total > 0 ? (
          <p style={{ fontSize: 13, color: C.text, fontFamily: SANS, lineHeight: 1.6, margin: "0 0 10px" }}>
            Of the {coverage.total} inputs the model could point to evidence for, {coverage.evidenced} are backed by evidence, {coverage.assumed} rest on an assumption, and {coverage.unbacked} have nothing recorded.
          </p>
        ) : (
          <p style={{ fontSize: 13, color: C.text, fontFamily: SANS, lineHeight: 1.6, margin: "0 0 10px" }}>
            The owner has not recorded what this model's inputs rest on, so none of them can be called evidenced.
          </p>
        )}
        {contested.length > 0 && (
          <p style={{ fontSize: 13, color: C.amber, fontFamily: SANS, lineHeight: 1.6, margin: "0 0 10px" }}>
            Contested: {contested.join("; ")}.
          </p>
        )}
        <p style={{ fontSize: 12, color: C.muted, fontFamily: SANS, lineHeight: 1.6, margin: 0 }}>
          A tag beside each setting says whether its starting value comes from data, is assumed, or has nothing recorded. Treat which way an answer moves as more reliable than by how much.
        </p>
      </div>

      <div style={{ ...card, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        {onWatch && <Btn variant="ghost" onClick={() => onWatch(applyLeverValues(model, levers, effective))}>▶ Watch it run</Btn>}
        {onOpenSettings && <Btn variant="ghost" onClick={onOpenSettings}>Open the settings and run it myself</Btn>}
      </div>
    </div>
  );
}
