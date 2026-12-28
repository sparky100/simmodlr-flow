// @ts-check
import { enumerateSweepableParams, applySweepValues } from "./sweep-params.js";

// engine/problem-page.js — the "question and levers" view of a model.
//
// A model's `problem` (persisted in model_json) says what question the model
// is there to explore, which outcomes answer it, and what a reader should keep
// in mind about how far to trust it:
//
//   problem: {
//     question: "What would it take for 95% of children to be through in 4 hours?",
//     measures: [{ label: "Through in 4 hours", kind: "within", limit: 240, goal: { operator: ">=", percent: 95 } }],
//     caveat: "The 4 hour figure was tuned, so it does not validate the model."
//   }
//
// A lever sets one or more of the model's existing sweepable parameters to a
// single value (a weekly shift grid keeps one row per day, so "doctors from
// 14:00 to 22:00" is seven rows moved together). The other outcomes are the
// model's existing goals; nothing here is a new kind of parameter. Every number the
// page shows comes from real replications of the engine: these functions only
// read finished runs, they never estimate.

/**
 * @typedef {{ operator: ">="|"<="|">"|"<", percent: number }} MeasureGoal
 * @typedef {{ label: string, kind: "within"|"over", limit: number, goal?: MeasureGoal }} ProblemMeasure
 * @typedef {{ label: string, paths: string[], min: number, max: number }} ProblemLever
 * @typedef {{ question: string, levers: ProblemLever[], measures: ProblemMeasure[], caveat: string }} Problem
 */

const GOAL_OPERATORS = new Set([">=", "<=", ">", "<"]);
const MAX_QUESTION = 200;
const MAX_CAVEAT = 1200;
const MAX_MEASURES = 6;
const MAX_LEVERS = 8;

/**
 * The model's question, cleaned. Returns null when the model has none (the
 * ordinary viewer page is used then) so a stray or half-edited `problem`
 * never produces an empty page.
 * @param {Record<string, any>|null|undefined} model
 * @returns {Problem|null}
 */
export function resolveProblem(model) {
  const raw = model?.problem;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const question = typeof raw.question === "string" ? raw.question.trim().slice(0, MAX_QUESTION) : "";
  if (!question) return null;
  const measures = (Array.isArray(raw.measures) ? raw.measures : [])
    .map(/** @param {any} m */ m => {
      const label = typeof m?.label === "string" ? m.label.trim() : "";
      const limit = Number(m?.limit);
      if (!label || !(limit > 0) || !Number.isFinite(limit) || (m.kind !== "within" && m.kind !== "over")) return null;
      /** @type {ProblemMeasure} */
      const measure = { label, kind: m.kind, limit };
      const percent = Number(m?.goal?.percent);
      if (GOAL_OPERATORS.has(m?.goal?.operator) && Number.isFinite(percent) && percent >= 0 && percent <= 100) {
        measure.goal = { operator: m.goal.operator, percent };
      }
      return measure;
    })
    .filter(/** @param {any} m */ m => m)
    .slice(0, MAX_MEASURES);
  const levers = (Array.isArray(raw.levers) ? raw.levers : [])
    .map(/** @param {any} l */ l => {
      const label = typeof l?.label === "string" ? l.label.trim() : "";
      const paths = (Array.isArray(l?.paths) ? l.paths : []).filter(/** @param {any} p */ p => typeof p === "string" && p);
      const min = Number(l?.min);
      const max = Number(l?.max);
      if (!label || !paths.length || !Number.isFinite(min) || !Number.isFinite(max) || max <= min) return null;
      return { label, paths: [...new Set(paths)], min, max };
    })
    .filter(/** @param {any} l */ l => l)
    .slice(0, MAX_LEVERS);
  const caveat = typeof raw.caveat === "string" ? raw.caveat.trim().slice(0, MAX_CAVEAT) : "";
  return { question, levers: /** @type {ProblemLever[]} */ (levers), measures: /** @type {ProblemMeasure[]} */ (measures), caveat };
}

/**
 * @param {number} value
 * @param {MeasureGoal} goal
 */
function goalMet(value, goal) {
  switch (goal.operator) {
    case ">=": return value >= goal.percent;
    case "<=": return value <= goal.percent;
    case ">": return value > goal.percent;
    default: return value < goal.percent;
  }
}

/** @param {any} rep */
function sojournValues(rep) {
  const values = rep?.result?.sojournDist?.values;
  return Array.isArray(values) ? values : [];
}

/**
 * The share of finished stays (as a percentage) that took at most / more than
 * `limit` model time units, over every replication pooled, plus the lowest and
 * highest single-run share so a reader sees how much runs differ. Stays still
 * in progress when a run ended are not counted, and the page says so.
 *
 * @param {ProblemMeasure} measure
 * @param {any[]} reps  Replication results from runReplications.
 * @returns {{ value: number|null, low: number|null, high: number|null, stays: number, met: boolean|null }}
 */
export function computeMeasure(measure, reps) {
  let hits = 0;
  let stays = 0;
  /** @type {number[]} */
  const perRun = [];
  for (const rep of reps || []) {
    const values = sojournValues(rep);
    if (!values.length) continue;
    const count = values.reduce((n, v) => n + ((measure.kind === "within" ? v <= measure.limit : v > measure.limit) ? 1 : 0), 0);
    hits += count;
    stays += values.length;
    perRun.push((count / values.length) * 100);
  }
  if (!stays) return { value: null, low: null, high: null, stays: 0, met: null };
  const value = (hits / stays) * 100;
  return {
    value,
    low: Math.min(...perRun),
    high: Math.max(...perRun),
    stays,
    met: measure.goal ? goalMet(value, measure.goal) : null,
  };
}

/**
 * Where finished stays spent their waiting: the average wait in each queue,
 * pooled across replications and weighted by how many waited, longest first.
 * @param {any[]} reps
 * @param {number} [top]
 * @returns {Array<{ name: string, mean: number, count: number }>}
 */
export function waitsByQueue(reps, top = 5) {
  /** @type {Map<string, { sum: number, count: number }>} */
  const byQueue = new Map();
  for (const rep of reps || []) {
    const dist = rep?.result?.waitDist;
    if (!dist || typeof dist !== "object") continue;
    for (const [name, entry] of Object.entries(Array.isArray(dist) ? {} : dist)) {
      const n = Number(entry?.n);
      const mean = Number(entry?.mean);
      if (!(n > 0) || !Number.isFinite(mean)) continue;
      const slot = byQueue.get(name) || { sum: 0, count: 0 };
      slot.sum += mean * n;
      slot.count += n;
      byQueue.set(name, slot);
    }
  }
  return [...byQueue.entries()]
    .map(([name, { sum, count }]) => ({ name, mean: sum / count, count }))
    .sort((a, b) => b.mean - a.mean)
    .slice(0, top);
}

/**
 * A lever matched against the model's current parameters. A lever whose rows
 * no longer all exist (a renamed or deleted shift) is returned in `broken`
 * rather than silently moving fewer rows than it says.
 * @param {Record<string, any>} model
 * @param {Problem} problem
 * @returns {{ levers: Array<ProblemLever & { index: number, params: any[], today: number, uniform: boolean, todayText: string }>, broken: string[] }}
 */
export function resolveLevers(model, problem) {
  const byPath = new Map(enumerateSweepableParams(model).map(/** @param {any} p */ p => [p.path, p]));
  /** @type {any[]} */
  const levers = [];
  /** @type {string[]} */
  const broken = [];
  problem.levers.forEach((lever, index) => {
    const params = lever.paths.map(path => byPath.get(path));
    if (params.some(p => !p)) { broken.push(lever.label); return; }
    const values = params.map(p => Number(p.currentValue));
    levers.push({ ...lever, index, params, today: values[0], uniform: values.every(v => v === values[0]), todayText: values.every(v => v === values[0]) ? String(values[0]) : `${Math.min(...values)} to ${Math.max(...values)}` });
  });
  return { levers, broken };
}

/**
 * The model with each moved lever's rows set to its chosen value, clamped to
 * the lever's range. A lever left at today's value changes nothing.
 * @param {Record<string, any>} model
 * @param {Array<{ min: number, max: number, params: any[], today: number }>} levers
 * @param {Array<number|undefined>} values  One per lever, by position.
 */
export function applyLeverValues(model, levers, values) {
  /** @type {Array<{ paramConfig: any, value: number }>} */
  const deltas = [];
  levers.forEach((lever, i) => {
    const raw = Number(values[i]);
    if (!Number.isFinite(raw)) return;
    const value = Math.min(lever.max, Math.max(lever.min, raw));
    if (value === lever.today) return;
    for (const paramConfig of lever.params) deltas.push({ paramConfig, value });
  });
  return deltas.length ? applySweepValues(model, deltas) : model;
}

// The model element a lever's parameter lives in, as a backing-link target.
/** @type {Record<string, string>} */
const TARGET_TYPE_BY_PARAM = {
  entityTypeCount: "entity_type",
  shiftCapacity: "entity_type",
  schedulePatternBaseCapacity: "entity_type",
  schedulePatternPeriodCapacity: "entity_type",
  schedulePatternDefaultCapacity: "entity_type",
  queueCapacity: "queue",
  bEventDistParam: "b_event",
  bEventPiecewisePeriodParam: "b_event",
  cEventDistParam: "c_event",
  cEventPiecewisePeriodParam: "c_event",
  stateVarInit: "state_variable",
  containerCapacity: "container_type",
  containerInitialLevel: "container_type",
};

/** @type {Record<string, number>} */
const RANK = { unbacked: 0, assumed: 1, evidenced: 2 };

/**
 * What stands behind a lever's starting value: "evidenced" when a piece of
 * evidence is attached to that part of the model, "assumed" when only an
 * assumption is, otherwise "unbacked". A link to the whole element counts, as
 * does a link to a parameter inside it; the weakest of a lever's rows is
 * reported, because the lever is only as well founded as its least founded
 * row. This is the register the model already has (ADR-021); nothing is
 * inferred.
 * @param {Record<string, any>} model
 * @param {Array<Record<string, any>>} params  The lever's resolved parameters.
 * @returns {"evidenced"|"assumed"|"unbacked"}
 */
export function leverBacking(model, params) {
  const links = Array.isArray(model?.backingLinks) ? model.backingLinks : [];
  let weakest = "evidenced";
  for (const param of params || []) {
    const targetType = TARGET_TYPE_BY_PARAM[param?.type];
    let best = "unbacked";
    if (targetType && param?.targetId != null) {
      for (const link of links) {
        if (link?.targetType !== targetType || String(link.targetId) !== String(param.targetId)) continue;
        const status = link.recordType === "evidence" ? "evidenced" : "assumed";
        if (RANK[status] > RANK[best]) best = status;
      }
    }
    if (RANK[best] < RANK[weakest]) weakest = best;
  }
  return /** @type {"evidenced"|"assumed"|"unbacked"} */ (weakest);
}

/**
 * Contested assumptions in the register, for the "keep in mind" panel.
 * @param {Record<string, any>} model
 * @returns {string[]}
 */
export function contestedAssumptions(model) {
  return (Array.isArray(model?.assumptions) ? model.assumptions : [])
    .filter(/** @param {any} a */ a => a?.contested)
    .map(/** @param {any} a */ a => String(a.name || a.text || "").trim())
    .filter(Boolean);
}
