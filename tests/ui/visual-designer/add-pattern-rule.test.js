// One rule for Add pattern: it changes the selected things it fits (settings only, the same numbers as
// its own copy); if nothing selected fits it adds its own copy below the diagram; the message says which.
import { describe, test, expect } from "vitest";
import { addVisualPattern, createStarterFlowModel, VISUAL_PATTERNS, patternSelectionHint } from "../../../src/ui/visual-designer/graph-operations.js";
import { deriveGraphFromModel } from "../../../src/ui/visual-designer/graph.js";
import { validateModel } from "../../../src/engine/validation.js";

const base = createStarterFlowModel({ name: "m", entityTypes: [], queues: [], bEvents: [], cEvents: [] });
const nodes = deriveGraphFromModel(base).nodes;
const of = type => nodes.find(n => n.type === type);
const queue = of("queue"), activity = of("activity"), sink = of("sink"), source = of("source");
const sectionOnly = VISUAL_PATTERNS.map(p => p.id).filter(id => !patternSelectionHint(id));

describe("Add pattern rule", () => {
  test("six patterns say what to select; the other eight say nothing", () => {
    expect(VISUAL_PATTERNS.map(p => p.id).filter(id => patternSelectionHint(id)).sort())
      .toEqual(["batching", "cost-tracking", "finite-capacity", "priority-queue", "reneging", "server-failure"]);
  });

  test("a fitting selection is changed in place: no section, no new events (except batching), message says what changed", () => {
    for (const [id, node] of [["finite-capacity", queue], ["priority-queue", queue], ["reneging", queue], ["server-failure", activity], ["cost-tracking", activity], ["cost-tracking", sink]]) {
      const r = addVisualPattern(base, id, { anchorNodes: [node] });
      expect(r.appliedToSelection, id).toBe(true);
      expect(r.model.sections || [], id).toEqual(base.sections || []);
      expect(r.model.bEvents.length, id).toBe(base.bEvents.length);
      expect(r.model.cEvents.length, id).toBe(base.cEvents.length);
      expect(r.message, id).toMatch(/now|already/);
    }
  });

  test("in-place numbers match the pattern's own copy", () => {
    const own = id => addVisualPattern({ entityTypes: [], queues: [], bEvents: [], cEvents: [], stateVariables: [] }, id).model;
    const cap = addVisualPattern(base, "finite-capacity", { anchorNodes: [queue] }).model.queues[0].capacity;
    expect(cap).toBe(own("finite-capacity").queues[0].capacity);
    const ren = addVisualPattern(base, "reneging", { anchorNodes: [queue] }).model.queues[0];
    const renOwn = own("reneging").queues[0];
    expect([ren.renegeDist, ren.renegeDistParams]).toEqual([renOwn.renegeDist, renOwn.renegeDistParams]);
    const pri = addVisualPattern(base, "priority-queue", { anchorNodes: [queue] }).model.entityTypes.find(t => t.role === "customer").attrDefs.find(a => a.name === "priority");
    const priOwn = own("priority-queue").entityTypes.find(t => t.name === "Priority Customer").attrDefs[0];
    expect([pri.defaultValue, pri.dist, pri.distParams]).toEqual([priOwn.defaultValue, priOwn.dist, priOwn.distParams]);
  });

  test("several selected: every card that fits is changed", () => {
    const two = addVisualPattern(base, "finite-capacity", { anchorNodes: [queue] }).model;
    const r = addVisualPattern(two, "cost-tracking", { anchorNodes: [queue, activity, sink] });
    expect(r.appliedToSelection).toBe(true);
    expect(r.model.bEvents.filter(e => JSON.stringify(e.effect).includes("COST("))).toHaveLength(1); // activity and sink share one completion event
    const q2 = addVisualPattern(base, "finite-capacity", { anchorNodes: [queue, activity, source] });
    expect(q2.model.queues[0].capacity).toBe("5");
  });

  test("a selection that does not fit adds a separate copy and says why", () => {
    const r = addVisualPattern(base, "finite-capacity", { anchorNodes: [activity] });
    expect(r.appliedToSelection).toBe(false);
    expect(r.model.sections).toHaveLength(1);
    expect(r.message).toMatch(/separate copy/);
    expect(r.message).toMatch(/Select a queue/);
    const src = addVisualPattern(base, "cost-tracking", { anchorNodes: [source] });
    expect(src.appliedToSelection).toBe(false);
    expect(src.message).toMatch(/Select a service or an exit/);
  });

  test("patterns that never use a selection say so only when something was selected", () => {
    for (const id of sectionOnly) {
      const withSel = addVisualPattern(base, id, { anchorNodes: [queue] });
      expect(withSel.appliedToSelection, id).toBe(false);
      expect(withSel.message, id).toMatch(/your selection was not used/);
      expect(addVisualPattern(base, id, {}).message, id).not.toMatch(/selection/);
    }
  });

  test("asking twice changes nothing and says it already has it", () => {
    for (const [id, node] of [["finite-capacity", queue], ["reneging", queue], ["server-failure", activity], ["cost-tracking", sink]]) {
      const once = addVisualPattern(base, id, { anchorNodes: [node] }).model;
      const again = addVisualPattern(once, id, { anchorNodes: [node] });
      expect(again.model, id).toEqual(once);
      expect(again.message, id).toMatch(/already/);
    }
  });

  test("server failure says which other services share the server", () => {
    const shared = { ...base, cEvents: [...base.cEvents, { ...base.cEvents[0], id: "second", name: "Second Service" }] };
    const a = deriveGraphFromModel(shared).nodes.find(n => n.type === "activity" && n.refId === base.cEvents[0].id);
    expect(addVisualPattern(shared, "server-failure", { anchorNodes: [a] }).message).toMatch(/also serves Second Service/);
  });

  test("batching in place: a counter, a Form Batch step, and only whole batches are served", () => {
    const r = addVisualPattern(base, "batching", { anchorNodes: [queue] });
    const m = r.model;
    expect(r.appliedToSelection).toBe(true);
    expect(m.stateVariables).toHaveLength(1);
    const counter = m.stateVariables[0].name;
    expect(m.bEvents.find(e => JSON.stringify(e.effect).includes("ARRIVE")).effect).toEqual(expect.arrayContaining([`SET(${counter}, ${counter} + 1)`]));
    expect(m.cEvents.find(c => c.name.startsWith("Form"))).toEqual(expect.objectContaining({ condition: `${counter} >= 5` }));
    expect(m.cEvents.find(c => String(c.effect).startsWith("ASSIGN")).condition).toContain(`> ${counter}`);
    expect(validateModel(m).errors).toEqual([]);
  });

  test("batching in place says what it added, and leaves a queue alone if another route feeds it", () => {
    const r = addVisualPattern(base, "batching", { anchorNodes: [queue] });
    expect(r.message).toMatch(/added a counter/);
    const routed = { ...base, bEvents: base.bEvents.map((e, i) => i === 1 ? { ...e, probabilisticRouting: [{ probability: 1, queueName: base.queues[0].name }] } : e) };
    const blocked = addVisualPattern(routed, "batching", { anchorNodes: [queue] });
    expect(blocked.model).toBe(routed);
    expect(blocked.appliedToSelection).toBe(true);
    expect(blocked.message).toMatch(/was not changed/);
  });
});
