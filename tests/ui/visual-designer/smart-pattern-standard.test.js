// Smart pattern and the standard patterns: a plain request runs Add pattern's code, and incomplete AI answers are mended.
import { describe, expect, it } from "vitest";
import { draftSmartChange } from "../../../src/ui/visual-designer/smartPattern/smartPatternDraft.js";
import { matchStandardPattern } from "../../../src/ui/visual-designer/smartPattern/smartPatternRecipes.js";
import { applyChangesOnly } from "../../../src/ui/visual-designer/smartPattern/smartPatternPatch.js";
import { addVisualPattern } from "../../../src/ui/visual-designer/graph-operations.js";

const empty = () => ({ entityTypes: [], stateVariables: [], queues: [], bEvents: [], cEvents: [] });
const base = () => structuredClone(addVisualPattern(empty(), "single-queue").model);
const queueAnchor = (m) => ({ type: "queue", label: m.queues[0].name, refId: m.queues[0].id });
const fake = (replies) => { let i = 0; const calls = []; return { calls, system: () => "s", stream: async () => { calls.push("stream"); return replies[i++]; }, call: async (_s, m) => { calls.push(m[m.length - 1].content); return replies[i++]; } }; };
const noAi = { system: () => "s", stream: async () => { throw new Error("the AI must not be called"); }, call: async () => { throw new Error("the AI must not be called"); } };

describe("matchStandardPattern", () => {
  const q = { type: "queue", label: "Q" };
  it("matches a plain request that fits the selected card", () => {
    expect(matchStandardPattern("make this a priority queue", q)).toEqual({ patternId: "priority-queue" });
    expect(matchStandardPattern("limit this queue to 8", q)).toEqual({ patternId: "finite-capacity", capacity: 8 });
    expect(matchStandardPattern("customers give up if they wait too long", q)).toEqual({ patternId: "reneging" });
    expect(matchStandardPattern("the server breaks down", { type: "activity", label: "A" })).toEqual({ patternId: "server-failure" });
  });
  it("leaves it to the AI when nothing is selected, the card does not fit, or two things are asked", () => {
    expect(matchStandardPattern("make this a priority queue", null)).toBeNull();
    expect(matchStandardPattern("add breakdowns", q)).toBeNull();
    expect(matchStandardPattern("make it priority and add reneging", q)).toBeNull();
    expect(matchStandardPattern("urgent patients interrupt and take a server with priority", q)).toBeNull();
  });
});

describe("Smart pattern runs the standard pattern", () => {
  it("priority queue on a selected queue gives exactly what Add pattern gives, without the AI", async () => {
    const m = base();
    const r = await draftSmartChange({ model: m, text: "make this a priority queue", anchor: queueAnchor(m), client: noAi });
    const std = addVisualPattern(m, "priority-queue", { anchorNode: queueAnchor(m) }).model;
    expect(r.type).toBe("proposal");
    expect(r.proposal.queues).toEqual(std.queues);
    expect(r.proposal.entityTypes).toEqual(std.entityTypes);
    expect(r.validation.errors).toEqual([]);
  });
  it("uses the number the user gave for capacity", async () => {
    const m = base();
    const r = await draftSmartChange({ model: m, text: "limit this queue to 12", anchor: queueAnchor(m), client: noAi });
    expect(r.proposal.queues[0].capacity).toBe("12");
    expect(r.explanation).toContain("12");
  });
  it("says so when the card already has it", async () => {
    const m = addVisualPattern(base(), "priority-queue", { anchorNode: queueAnchor(base()) }).model;
    const r = await draftSmartChange({ model: m, text: "make this a priority queue", anchor: queueAnchor(m), client: noAi });
    expect(r.type).toBe("clarify");
    expect(r.question).toMatch(/already/);
  });
});

describe("incomplete AI answers", () => {
  const ask = (m, replies) => draftSmartChange({ model: m, text: "put the urgent ones first", anchor: queueAnchor(m), client: fake(replies) });
  it("adds the missing priority number when the AI only changed the queue", async () => {
    const m = base();
    const r = await ask(m, [{ intent: "refine", changesOnly: true, explanation: "Done.", proposedModel: { queues: [{ ...m.queues[0], discipline: "PRIORITY" }] } }]);
    expect(r.validation.errors).toEqual([]);
    const cust = r.proposal.entityTypes.find(t => t.role === "customer");
    expect(cust.attrDefs.some(a => a.name === "priority" && a.valueType === "number")).toBe(true);
    expect(r.explanation).toMatch(/priority number/);
  });
  it("keeps the name and role when the AI sends a partial customer type", async () => {
    const m = base();
    const c = m.entityTypes.find(t => t.role === "customer");
    const r = await ask(m, [{ intent: "refine", changesOnly: true, proposedModel: { queues: [{ ...m.queues[0], discipline: "PRIORITY" }], entityTypes: [{ id: c.id, attrDefs: [{ id: "a_p", name: "priority", valueType: "number", defaultValue: 1 }] }] } }]);
    const cust = r.proposal.entityTypes.find(t => t.id === c.id);
    expect(cust.name).toBe(c.name);
    expect(cust.role).toBe("customer");
    expect(r.validation.errors).toEqual([]);
  });
  it("keeps attributes the AI did not mention", () => {
    const m = base();
    const c = m.entityTypes.find(t => t.role === "customer");
    m.entityTypes = m.entityTypes.map(t => t.id === c.id ? { ...t, attrDefs: [{ id: "a_x", name: "age", valueType: "number" }] } : t);
    const out = applyChangesOnly(m, { proposedModel: { entityTypes: [{ id: c.id, attrDefs: [{ id: "a_p", name: "priority", valueType: "number" }] }] } });
    expect(out.entityTypes.find(t => t.id === c.id).attrDefs.map(a => a.name)).toEqual(["age", "priority"]);
  });
  it("a retry carries the current customer types and queues", async () => {
    const m = base();
    const f = fake([
      { intent: "refine", changesOnly: true, proposedModel: { queues: [{ ...m.queues[0], customerType: "Nobody", discipline: "PRIORITY" }] } },
      { intent: "refine", changesOnly: true, proposedModel: {} },
    ]);
    await draftSmartChange({ model: m, text: "put the urgent ones first", anchor: queueAnchor(m), client: f });
    expect(f.calls.some(c => /as they are now/.test(c) && c.includes("Nobody"))).toBe(true);
  });
});
