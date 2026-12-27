import { describe, test, expect } from "vitest";
import { addVisualPattern } from "../../../src/ui/visual-designer/graph-operations.js";
import { deriveGraphFromModel, VISUAL_NODE_TYPES } from "../../../src/ui/visual-designer/graph.js";
import { hasReneging } from "../../../src/model/balkRenegeFormat.js";

describe("Add pattern: reneging on a selected queue", () => {
  const base = addVisualPattern({}, "single-queue").model;
  const queue = base.queues[0];
  const graph = deriveGraphFromModel(base);
  const anchor = graph.nodes.find(n => n.type === VISUAL_NODE_TYPES.QUEUE && n.refId === queue.id);

  test("sets the queue's own patience, adds no stray timer or sink", () => {
    const r = addVisualPattern(base, "reneging", { anchorNode: anchor });
    expect(r.appliedToSelection).toBe(true);
    const q = r.model.queues.find(x => x.id === queue.id);
    expect(hasReneging(q)).toBe(true);
    expect(q.renegeDist).toBe("Exponential");
    expect(q.renegeDistParams.mean).toBe("4");   // same patience as the pattern's own copy
    expect(r.model.bEvents.length).toBe(base.bEvents.length);
    expect(r.model.bEvents.some(e => e.effect === "RENEGE(ctx)")).toBe(false);
  });

  test("keeps patience already configured", () => {
    const m = { ...base, queues: base.queues.map(q => ({ ...q, renegeDist: "Exponential", renegeDistParams: { mean: "3" } })) };
    const r = addVisualPattern(m, "reneging", { anchorNode: anchor });
    expect(r.model.queues[0].renegeDist).toBe("Exponential");
  });
});
