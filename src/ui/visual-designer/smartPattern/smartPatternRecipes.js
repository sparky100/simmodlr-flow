// Smart pattern: a request that is just one of the standard patterns runs the Add pattern code itself.
//
// "Make this a priority queue" with a queue selected is exactly Priority queue in Add pattern, so it is
// done the same way, with the same numbers, instead of asking the AI to work it out again (which can miss
// a step, such as the priority number the customers need). Anything else, or a request that names two
// things, goes to the AI as before.

import { addVisualPattern, patternFitsNodeType } from "../graph-operations.js";
import { validateModel } from "../../../engine/validation.js";

const RECIPES = [
  { id: "priority-queue", re: /\bpriorit(y|ies|ise|ize|ised|ized)\b/i, not: /preempt|interrupt|take[s]? (over )?a server/i },
  { id: "finite-capacity", re: /\b(finite|limited|max(imum)?|fixed) (capacity|size|length)\b|\bcapacity\b|\b(limit|cap)\b.*\b(queue|waiting|space)\b|\b(queue|waiting area)\b.*\b(limit|cap|full)\b/i },
  { id: "reneging", re: /\b(reneg\w*|abandon\w*|give[s]? up|gives? up|patience|impatien\w*|walk(s)? away)\b/i },
  { id: "batching", re: /\bbatch\w*/i },
  { id: "server-failure", re: /\b(break ?downs?|breaks? down|fail(s|ure|ures)?|repair\w*)\b/i },
  { id: "cost-tracking", re: /\bcosts?\b/i },
];
const MAX_WORDS = 16;

/** @returns {{ patternId: string, capacity?: number }|null} */
export function matchStandardPattern(text, anchor) {
  const said = String(text || "").trim();
  if (!anchor?.type || !said || said.split(/\s+/).length > MAX_WORDS) return null;
  const hits = RECIPES.filter(r => r.re.test(said) && !(r.not && r.not.test(said)));
  if (hits.length !== 1) return null; // none, or two things asked at once: the AI handles it
  const [{ id }] = hits;
  if (!patternFitsNodeType(id, anchor.type)) return null;
  const n = said.match(/\b(\d{1,4})\b/);
  return id === "finite-capacity" && n ? { patternId: id, capacity: Number(n[1]) } : { patternId: id };
}

/**
 * @returns {{ type: "proposal", proposal: object, explanation: string, validation: object, pattern: string }
 *   | { type: "clarify", question: string, asked: "pattern" } | null}
 */
export function runStandardPattern(model, anchor, match) {
  const done = addVisualPattern(model, match.patternId, { anchorNode: anchor });
  if (!done?.appliedToSelection) return null;
  let next = done.model;
  if (next === model || JSON.stringify(next.queues) === JSON.stringify(model.queues) && JSON.stringify(next.entityTypes) === JSON.stringify(model.entityTypes)
      && JSON.stringify(next.cEvents) === JSON.stringify(model.cEvents) && JSON.stringify(next.bEvents) === JSON.stringify(model.bEvents)) {
    return { type: "clarify", question: String(done.message || "That is already set up.").replace(/^[^:]+: /, ""), asked: "pattern" };
  }
  let explanation = done.message;
  if (match.capacity) {
    const ref = anchor.refId;
    next = { ...next, queues: next.queues.map(q => q.id === ref ? { ...q, capacity: String(match.capacity) } : q) };
    explanation = explanation.replace(/holds \d+ waiting/, `holds ${match.capacity} waiting`);
  }
  const proposal = {};
  for (const k of ["entityTypes", "stateVariables", "bEvents", "cEvents", "queues", "skills", "containerTypes", "distances"]) if (next[k]) proposal[k] = next[k];
  if (next.epoch) proposal.epoch = next.epoch;
  if (next.timeUnit) proposal.timeUnit = next.timeUnit;
  return { type: "proposal", proposal, explanation, validation: validateModel(proposal), pattern: match.patternId };
}
