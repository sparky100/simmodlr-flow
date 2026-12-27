import { describe, it, expect } from "vitest";
import { addVisualPattern, deleteVisualNodes } from "../../../src/ui/visual-designer/graph-operations.js";
import { deriveGraphFromModel } from "../../../src/ui/visual-designer/graph.js";

const base = () => ({ entityTypes: [{ id: "cust", name: "Customer", role: "customer", attrDefs: [] }], queues: [], bEvents: [], cEvents: [], sections: [] });
const add = (m, id) => addVisualPattern(m, id).model;
const names = (m) => m.entityTypes.map(t => t.name);

describe("deleting what a pattern added leaves nothing behind", () => {
  for (const id of ["single-queue", "two-stage", "priority-queue", "finite-capacity"]) {
    it(`${id}: deleting every card removes its entity types and section`, () => {
      const m = add(base(), id);
      expect(m.sections.length).toBe(1);
      const nodes = deriveGraphFromModel(m).nodes;
      const out = deleteVisualNodes(m, nodes);
      expect(names(out)).toEqual(["Customer"]);
      expect(out.sections).toEqual([]);
    });
  }

  it("keeps a second copy of the pattern intact", () => {
    let m = add(base(), "single-queue");
    const firstIds = new Set(deriveGraphFromModel(m).nodes.map(n => n.id));
    m = add(m, "single-queue");
    const first = deriveGraphFromModel(m).nodes.filter(n => firstIds.has(n.id));
    const out = deleteVisualNodes(m, first);
    expect(out.sections.length).toBe(1);
    expect(names(out)).toContain("Server 2");
    expect(names(out)).not.toContain("Server");
  });

  it("does not remove an entity type the user made that nothing used", () => {
    let m = add(base(), "single-queue");
    m = { ...m, entityTypes: [...m.entityTypes, { id: "mine", name: "Porter", role: "server", count: 1, attrDefs: [] }] };
    const out = deleteVisualNodes(m, deriveGraphFromModel(m).nodes);
    expect(names(out)).toContain("Porter");
  });
});
