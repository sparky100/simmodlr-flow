// Smart pattern: mend the one link the AI most often misses, so the user is not blocked by it.
//
// A queue that serves by PRIORITY needs a numeric "priority" on its customer type (error V4). The Add
// pattern's Priority queue does both steps; if the AI sets only the queue, this adds the attribute the
// same way Add pattern does (20% urgent = 1, 80% routine = 2) and says so.

import { addPriorityAttribute } from "../graph-operations.js";

/** @returns {{ model: object, notes: string[] }} */
export function repairPriorityLink(model) {
  let current = model;
  const notes = [];
  for (const q of model?.queues || []) {
    if (String(q.discipline || "").toUpperCase() !== "PRIORITY") continue;
    const type = (current.entityTypes || []).find(t => String(t.name || "").trim().toLowerCase() === String(q.customerType || "").trim().toLowerCase());
    if (!type) continue;
    const attr = (type.attrDefs || []).find(a => String(a.name || "").trim().toLowerCase() === "priority");
    if (attr && attr.valueType === "number") continue;
    if (attr) {
      current = { ...current, entityTypes: current.entityTypes.map(t => t.id === type.id ? { ...t, attrDefs: t.attrDefs.map(a => a === attr ? { ...a, valueType: "number" } : a) } : t) };
    } else {
      current = addPriorityAttribute(current, type.name);
    }
    notes.push(`${type.name} had no priority number, so I added one: 20% urgent (1), 80% routine (2).`);
  }
  return { model: current, notes };
}
