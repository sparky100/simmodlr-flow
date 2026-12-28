// Smart pattern: the AI sends back only what is new or changed, not the whole model.
//
// Sending the whole model back costs as many output tokens as the model is long (about 10,000 for the
// children's A&E model, over the 8,000 limit). So the AI is asked for the changed items only, and this
// puts them over the user's model. If the AI sends a whole model anyway (no `changesOnly` flag), that
// still works: the draft code takes it as it always did.

export const KEYED_PARTS = ["entityTypes", "stateVariables", "bEvents", "cEvents", "queues", "skills", "containerTypes", "distances"];
const SCALAR_PARTS = ["epoch", "timeUnit"];

const keyOf = (item) => (typeof item === "string" ? item : item?.id ?? item?.name ?? null);
const nameOf = (item) => (typeof item === "string" ? item : item?.name ?? null);
const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

/** Index of the item in `list` that `next` is a new version of: same id, else same name. */
function findIndex(list, next) {
  const id = typeof next === "string" ? next : next?.id;
  if (id != null) { const i = list.findIndex(x => keyOf(x) != null && same(typeof x === "string" ? x : x?.id, id)); if (i >= 0) return i; }
  const name = nameOf(next);
  if (name != null) return list.findIndex(x => nameOf(x) != null && same(nameOf(x), name));
  return -1;
}

const attrKey = (a) => String(a?.id ?? a?.name ?? "").trim().toLowerCase();

/**
 * An item the AI sends for something that already exists is laid over the original, so a reply that
 * leaves out a field (the name, the role) does not wipe it. A list of attributes keeps the ones not mentioned.
 */
function mergeItem(old, next) {
  if (!old || typeof old !== "object" || !next || typeof next !== "object" || Array.isArray(next)) return next;
  const merged = { ...old, ...next };
  if (Array.isArray(old.attrDefs) && Array.isArray(next.attrDefs)) {
    const mentioned = new Set(next.attrDefs.map(a => attrKey(a)));
    const byName = new Set(next.attrDefs.map(a => String(a?.name ?? "").trim().toLowerCase()));
    merged.attrDefs = [...old.attrDefs.filter(a => !mentioned.has(attrKey(a)) && !byName.has(String(a?.name ?? "").trim().toLowerCase())), ...next.attrDefs];
  }
  return merged;
}

/**
 * Lay the AI's changed items over the user's model.
 * @param {object} model the user's model as it is now
 * @param {{ proposedModel?: object, removed?: Record<string, string[]> }} response what the AI sent
 * @returns {object} the whole proposed model (only the parts the AI may build)
 */
export function applyChangesOnly(model = {}, response = {}) {
  const patch = response.proposedModel || {};
  const source = patch.model_json || patch.modelJson || patch.model || patch;
  const out = {};
  for (const part of KEYED_PARTS) out[part] = (model[part] || []).map(x => (x && typeof x === "object" ? { ...x } : x));
  for (const part of SCALAR_PARTS) if (model[part] != null) out[part] = model[part];

  const removed = response.removed && typeof response.removed === "object" ? response.removed : {};
  for (const part of KEYED_PARTS) {
    const gone = Array.isArray(removed[part]) ? removed[part] : [];
    out[part] = out[part].filter(x => !gone.some(g => same(g, keyOf(x)) || (nameOf(x) != null && same(g, nameOf(x)))));
    for (const next of Array.isArray(source[part]) ? source[part] : []) {
      const i = findIndex(out[part], next);
      if (i >= 0) out[part][i] = mergeItem(out[part][i], next); else out[part].push(next);
    }
  }
  for (const part of SCALAR_PARTS) if (source[part]) out[part] = source[part];
  // Anything else the AI sent (evidence, assumptions) is passed on as it came.
  for (const [k, v] of Object.entries(source)) if (!KEYED_PARTS.includes(k) && !SCALAR_PARTS.includes(k)) out[k] = v;
  return out;
}

/** Said to the AI, in place of "complete proposedModel". */
export const CHANGES_ONLY_RULE =
  "Reply with only what is new or changed, not the whole model: in proposedModel put just the new items and the changed items, each one complete (an item you change must carry all of its fields, with its existing id), under their usual lists (entityTypes, queues, bEvents, cEvents, stateVariables, skills, containerTypes, distances). Do not repeat anything that stays as it is. If something must be removed, list its id under a top-level \"removed\" object by list name, for example {\"removed\": {\"cEvents\": [\"c_old\"]}}. Add a top-level \"changesOnly\": true to your reply. Use intent \"refine\" and keep the explanation short.";
