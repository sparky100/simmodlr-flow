import { describe, expect, it } from "vitest";
import {
  applyLeverValues, computeMeasure, contestedAssumptions, leverBacking, resolveLevers, resolveProblem, waitsByQueue,
} from "../../src/engine/problem-page.js";
import { createSampleMm1Model } from "../../src/App.jsx";

const rep = (values, waitDist) => ({ result: { sojournDist: { values }, waitDist } });

describe("resolveProblem", () => {
  it("is null without a question, however much else is set", () => {
    expect(resolveProblem({})).toBeNull();
    expect(resolveProblem({ problem: { question: "   ", measures: [{ label: "x", kind: "within", limit: 5 }] } })).toBeNull();
    expect(resolveProblem({ problem: [] })).toBeNull();
  });

  it("keeps valid measures and levers and drops malformed ones", () => {
    const p = resolveProblem({ problem: {
      question: " Can we? ",
      measures: [
        { label: "Fast", kind: "within", limit: 240, goal: { operator: ">=", percent: 95 } },
        { label: "", kind: "within", limit: 5 },
        { label: "Bad kind", kind: "mean", limit: 5 },
        { label: "No limit", kind: "over", limit: 0 },
        { label: "Bad goal", kind: "over", limit: 5, goal: { operator: "~", percent: 5 } },
      ],
      levers: [
        { label: "Staff", paths: ["a", "a", "b"], min: 1, max: 5 },
        { label: "Flat", paths: ["a"], min: 3, max: 3 },
        { label: "No rows", paths: [], min: 1, max: 2 },
      ],
    } });
    expect(p.question).toBe("Can we?");
    expect(p.measures.map(m => m.label)).toEqual(["Fast", "Bad goal"]);
    expect(p.measures[1].goal).toBeUndefined();
    expect(p.levers).toEqual([{ label: "Staff", paths: ["a", "b"], min: 1, max: 5 }]);
  });
});

describe("computeMeasure", () => {
  it("pools finished stays across runs and reports the spread between runs", () => {
    const within = { label: "In time", kind: "within", limit: 10, goal: { operator: ">=", percent: 75 } };
    const r = computeMeasure(within, [rep([1, 2, 3, 20]), rep([5, 6, 7, 8])]);
    expect(r.stays).toBe(8);
    expect(r.value).toBeCloseTo(87.5);
    expect(r.low).toBe(75);
    expect(r.high).toBe(100);
    expect(r.met).toBe(true);
  });

  it("counts the share over a limit, and reports a missed goal", () => {
    const over = { label: "Long", kind: "over", limit: 10, goal: { operator: "<=", percent: 1 } };
    const r = computeMeasure(over, [rep([1, 11, 12, 3])]);
    expect(r.value).toBe(50);
    expect(r.met).toBe(false);
  });

  it("has no answer, not zero, when nobody finished", () => {
    const m = { label: "In time", kind: "within", limit: 10 };
    expect(computeMeasure(m, [rep([]), { result: {} }])).toEqual({ value: null, low: null, high: null, stays: 0, met: null });
  });
});

describe("waitsByQueue", () => {
  it("weights each run's average by how many waited, longest first", () => {
    const rows = waitsByQueue([
      rep([], { A: { n: 10, mean: 10 }, B: { n: 5, mean: 30 } }),
      rep([], { A: { n: 30, mean: 20 } }),
    ]);
    expect(rows.map(r => r.name)).toEqual(["B", "A"]);
    expect(rows[1].mean).toBeCloseTo(17.5);
  });
});

describe("levers", () => {
  const model = { ...createSampleMm1Model(), id: "m" };
  const path = "entityTypes.et_srv.count";
  const problem = resolveProblem({ problem: { question: "q", levers: [{ label: "Tellers", paths: [path], min: 1, max: 6 }, { label: "Gone", paths: ["entityTypes.et-gone.count"], min: 1, max: 3 }] } });

  it("matches a lever to the model and reports one whose rows have gone", () => {
    const { levers, broken } = resolveLevers(model, problem);
    expect(levers).toHaveLength(1);
    expect(levers[0].today).toBe(model.entityTypes.find(e => e.id === "et_srv").count);
    expect(broken).toEqual(["Gone"]);
  });

  it("applies a moved lever, clamped to its range, and leaves the model alone otherwise", () => {
    const { levers } = resolveLevers(model, problem);
    const moved = applyLeverValues(model, levers, [99]);
    expect(moved.entityTypes.find(e => e.id === "et_srv").count).toBe(6);
    expect(model.entityTypes.find(e => e.id === "et_srv").count).not.toBe(6);
    expect(applyLeverValues(model, levers, [levers[0].today])).toBe(model);
  });

  it("moves every row of a grouped lever together", () => {
    const m = { ...model, entityTypes: model.entityTypes.map(e => (e.id === "et_srv" ? { ...e, schedulePattern: { type: "weekly", mode: "absolute", defaultCapacity: 2, periods: [
      { dayOfWeek: 1, start: "08:00", end: "12:00", capacity: 2 }, { dayOfWeek: 2, start: "08:00", end: "12:00", capacity: 2 }, { dayOfWeek: 2, start: "12:00", end: "16:00", capacity: 5 } ] } } : e)) };
    const pr = resolveProblem({ problem: { question: "q", levers: [{ label: "Mornings", paths: [0, 1].map(i => `entityTypes.et_srv.schedulePattern.periods[${i}].capacity`), min: 1, max: 9 }] } });
    const { levers } = resolveLevers(m, pr);
    expect(levers[0].uniform).toBe(true);
    const moved = applyLeverValues(m, levers, [4]);
    const periods = moved.entityTypes.find(e => e.id === "et_srv").schedulePattern.periods;
    expect(periods.map(p => p.capacity)).toEqual([4, 4, 5]);
  });
});

describe("leverBacking and contested assumptions", () => {
  const model = {
    backingLinks: [
      { recordType: "evidence", recordId: "e", targetType: "entity_type", targetId: "et_a" },
      { recordType: "assumption", recordId: "a", targetType: "entity_type", targetId: "et_b" },
    ],
    assumptions: [{ id: "a", name: "Guessed staff", contested: true }, { id: "b", name: "Fine", contested: false }],
  };
  const param = id => ({ type: "entityTypeCount", targetId: id });

  it("reports what is recorded for a lever, and the weakest row of a group", () => {
    expect(leverBacking(model, [param("et_a")])).toBe("evidenced");
    expect(leverBacking(model, [param("et_b")])).toBe("assumed");
    expect(leverBacking(model, [param("et_c")])).toBe("unbacked");
    expect(leverBacking(model, [param("et_a"), param("et_b")])).toBe("assumed");
  });

  it("lists contested assumptions only", () => {
    expect(contestedAssumptions(model)).toEqual(["Guessed staff"]);
  });
});
