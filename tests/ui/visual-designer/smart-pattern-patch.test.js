// Smart pattern: the AI returns only what changed; it is laid over the user's model.
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import { applyChangesOnly, CHANGES_ONLY_RULE } from "../../../src/ui/visual-designer/smartPattern/smartPatternPatch.js";
import { draftSmartChange, SMART_RULES } from "../../../src/ui/visual-designer/smartPattern/smartPatternDraft.js";
import { addVisualPattern } from "../../../src/ui/visual-designer/graph-operations.js";

const empty = () => ({ entityTypes: [], stateVariables: [], queues: [], bEvents: [], cEvents: [] });
const one = () => structuredClone(addVisualPattern(empty(), "single-queue").model);
const ae = () => JSON.parse(fs.readFileSync("tests/fixtures/ae-qeuh-revised.json", "utf8"));
const aeModel = () => { const j = ae(); return j.model_json || j.model || j; };

describe("applyChangesOnly", () => {
  it("keeps everything not mentioned, replaces a changed item by id, and adds a new one", () => {
    const m = one();
    const changed = { ...m.entityTypes.find(e => e.role === "server"), count: 3 };
    const added = { id: "et_new", name: "Porter", role: "server", count: 1, attrDefs: [] };
    const out = applyChangesOnly(m, { proposedModel: { entityTypes: [changed, added] } });
    expect(out.entityTypes.map(e => e.name)).toEqual([...m.entityTypes.map(e => e.name), "Porter"]);
    expect(out.entityTypes.find(e => e.id === changed.id).count).toBe(3);
    expect(out.queues).toEqual(m.queues);
    expect(out.cEvents).toEqual(m.cEvents);
    expect(out.bEvents).toEqual(m.bEvents);
  });
  it("matches by name when the AI gives a new id to something that already exists", () => {
    const m = one();
    const out = applyChangesOnly(m, { proposedModel: { queues: [{ ...m.queues[0], id: "q_other", capacity: 7 }] } });
    expect(out.queues).toHaveLength(m.queues.length);
    expect(out.queues[0].capacity).toBe(7);
  });
  it("removes what is listed under removed, by id or name", () => {
    const m = one();
    const out = applyChangesOnly(m, { proposedModel: {}, removed: { cEvents: [m.cEvents[0].id], queues: [m.queues[0].name] } });
    expect(out.cEvents).toHaveLength(m.cEvents.length - 1);
    expect(out.queues).toHaveLength(m.queues.length - 1);
  });
  it("handles skills (plain words), the start date and time unit, and passes other fields through", () => {
    const m = { ...one(), skills: ["Triage"], timeUnit: "minutes" };
    const out = applyChangesOnly(m, { proposedModel: { skills: ["Triage", "Surgery"], epoch: "2026-01-05T00:00", assumptions: [{ text: "x" }] } });
    expect(out.skills).toEqual(["Triage", "Surgery"]);
    expect(out.epoch).toBe("2026-01-05T00:00");
    expect(out.timeUnit).toBe("minutes");
    expect(out.assumptions).toEqual([{ text: "x" }]);
  });
  it("does not change the model it was given, and an empty change returns the same content", () => {
    const m = one(); const before = JSON.stringify(m);
    const out = applyChangesOnly(m, { proposedModel: {} });
    expect(JSON.stringify(m)).toBe(before);
    expect(out.cEvents).toEqual(m.cEvents);
  });
  it("the rules ask for changed items only", () => {
    expect(SMART_RULES).toContain(CHANGES_ONLY_RULE);
    expect(SMART_RULES).not.toMatch(/complete proposedModel/);
  });
});

describe("through the draft", () => {
  const client = (reply) => ({ system: () => "S", stream: vi.fn(async () => reply), call: vi.fn(async () => reply) });

  it("a changes-only reply on a large model gives the same proposal as the whole model would, from far fewer tokens", async () => {
    const m = aeModel();
    const rule = m.cEvents.find(c => /ASSIGN|COSEIZE/.test(Array.isArray(c.effect) ? c.effect.join(" ") : c.effect));
    const tweaked = { ...rule, priority: (Number(rule.priority) || 1) + 5 };
    const patch = { intent: "refine", changesOnly: true, explanation: "Raised the priority.", proposedModel: { cEvents: [tweaked] } };
    const whole = { intent: "refine", explanation: "Raised the priority.", proposedModel: { ...m, cEvents: m.cEvents.map(c => (c.id === rule.id ? tweaked : c)) } };
    const a = await draftSmartChange({ model: m, text: "raise the priority of every service", client: client(patch) });
    const b = await draftSmartChange({ model: m, text: "raise the priority of every service", client: client(whole) });
    expect(a.type).toBe("proposal");
    expect(a.proposal.cEvents).toEqual(b.proposal.cEvents);
    expect(a.proposal.entityTypes).toEqual(b.proposal.entityTypes);
    expect(a.proposal.queues).toEqual(b.proposal.queues);
    expect(JSON.stringify(patch).length).toBeLessThan(JSON.stringify(whole).length / 20);
  });

  it("a whole-model reply (no flag) still works as before", async () => {
    const m = one();
    const whole = { intent: "refine", proposedModel: { ...m, queues: m.queues.map(q => ({ ...q, capacity: 9 })) } };
    const r = await draftSmartChange({ model: m, text: "capacity 9", client: client(whole) });
    expect(r.type).toBe("proposal");
    expect(r.proposal.queues[0].capacity).toBe(9);
  });

  it("the message to the AI asks for changed items only", async () => {
    const m = one();
    const c = client({ intent: "refine", changesOnly: true, proposedModel: { queues: [{ ...m.queues[0], capacity: 4 }] } });
    await draftSmartChange({ model: m, text: "capacity 4", client: c });
    const sent = c.stream.mock.calls[0][1].at(-1).content;
    expect(sent).toContain("only what is new or changed");
    expect(sent).toContain("changesOnly");
  });

  it("a fix-up after a model error also returns only the changed items, laid over the draft", async () => {
    const m = one();
    const bad = { intent: "refine", changesOnly: true, proposedModel: { cEvents: [{ ...m.cEvents[0], condition: "queue(Nowhere).length > 0" }] } };
    const fixed = { intent: "refine", changesOnly: true, proposedModel: { cEvents: [m.cEvents[0]] } };
    const c = { system: () => "S", stream: vi.fn(async () => bad), call: vi.fn(async () => fixed) };
    const r = await draftSmartChange({ model: m, text: "tweak", client: c });
    expect(r.type).toBe("proposal");
    expect(c.call).toHaveBeenCalledTimes(1);
    expect(c.call.mock.calls[0][1].at(-1).content).toContain("Return only the items you change");
    expect(r.proposal.cEvents.find(e => e.id === m.cEvents[0].id).condition).toBe(m.cEvents[0].condition);
  });
});
