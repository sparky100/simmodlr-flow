// What the model has, in the user's own words: customer types, staff, queues and activities, and which
// queue feeds which activity. Used for the opening suggestions, for telling the AI what is selected, and
// for asking "which one?" when a request could mean either of two activities.

import { staffInRule, macroCalls } from "./smartPatternFit.js";

const effectText = (effect) => (Array.isArray(effect) ? effect.join(" ") : String(effect || ""));

/** The queue a service rule takes from: the first argument of its ASSIGN or COSEIZE. */
function queueOfRule(rule) {
  const call = macroCalls(effectText(rule.effect))[0];
  return call?.args[0] || "";
}

/** @returns {{customers: string[], staff: string[], queues: {id: string, name: string, feeds: string[]}[], activities: {id: string, name: string, queue: string, staff: string[]}[]}} */
export function modelFacts(model) {
  const types = model?.entityTypes || [];
  const activities = (model?.cEvents || [])
    .filter(c => staffInRule(c).size > 0)
    .map(c => ({ id: c.id, name: c.name, queue: queueOfRule(c), staff: [...staffInRule(c)] }));
  const queues = (model?.queues || []).map(q => ({ id: q.id, name: q.name, feeds: activities.filter(a => a.queue === q.name).map(a => a.name) }));
  return {
    customers: types.filter(t => t.role === "customer").map(t => t.name),
    staff: types.filter(t => t.role === "server").map(t => t.name),
    queues,
    activities,
  };
}

/** The selected card, matched to what it is in the model (by id first, then by name). */
export function resolveAnchor(model, anchor) {
  if (!anchor?.label && !anchor?.refId) return null;
  const facts = modelFacts(model);
  const byRef = (list) => list.find(x => anchor.refId && x.id === anchor.refId) || list.find(x => x.name === anchor.label) || null;
  if (anchor.type === "queue") { const q = byRef(facts.queues); return q ? { kind: "queue", ...q } : { kind: "queue", name: anchor.label, feeds: [] }; }
  if (anchor.type === "activity") { const a = byRef(facts.activities); return a ? { kind: "activity", ...a } : { kind: "activity", name: anchor.label, staff: [], queue: "" }; }
  return { kind: anchor.type || "card", name: anchor.label };
}

const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0] || "");

/** A sentence for the AI saying what is selected and what it connects to, so "each service" or "this" is not a guess. */
export function anchorSentence(model, anchor) {
  const a = resolveAnchor(model, anchor);
  if (!a) return "";
  if (a.kind === "queue") {
    const feeds = a.feeds?.length ? ` It feeds ${a.feeds.length === 1 ? "the activity" : "the activities"} ${list(a.feeds.map(n => `"${n}"`))}; a request about "its services" means ${a.feeds.length === 1 ? "that one" : "all of them"}.` : "";
    return `The user has selected the waiting area "${a.name}" on the diagram. Their request is about it unless they say otherwise.${feeds}`;
  }
  if (a.kind === "activity") {
    const parts = [a.queue ? `it takes from "${a.queue}"` : "", a.staff?.length ? `it is run by ${list(a.staff.map(n => `"${n}"`))}` : ""].filter(Boolean);
    return `The user has selected the activity "${a.name}" on the diagram${parts.length ? ` (${parts.join(", ")})` : ""}. Their request is about this activity only unless they say each, all or every.`;
  }
  const words = { source: "arrivals", sink: "exit", container: "container" };
  return `The user has selected the ${words[a.kind] || "card"} "${a.name}" on the diagram. Their request is about it unless they say otherwise.`;
}

const EVERY = /\b(each|every|all|both|any|either|everything)\b/i;
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * With two or more activities (or queues) and nothing selected, a request that names none of them and does not say
 * "each" or "all" is a guess if the proposal then changes just one. Ask which, once, offering the names.
 * @returns {{question: string, asked: "which"}|null}
 */
export function whichOneQuestion({ before, after, text, anchor, turns = [] }) {
  if (resolveAnchor(before, anchor)?.kind === "queue" || resolveAnchor(before, anchor)?.kind === "activity") return null;
  if (turns.some(t => t?.role === "assistant" && t.asked === "which")) return null;
  const said = String(text || "");
  if (EVERY.test(said)) return null;
  const lower = said.toLowerCase();
  const facts = modelFacts(before);
  const named = (n) => n && lower.includes(String(n).toLowerCase());

  const touched = (items, beforeList, afterList) => items.filter(x => {
    const a = (beforeList || []).find(y => y.id === x.id);
    const b = (afterList || []).find(y => y.id === x.id);
    return b && a && !sameJson(a, b);
  });
  const activityNames = facts.activities.map(a => a.name);
  const queueNames = facts.queues.map(q => q.name);
  const changedActivities = touched(facts.activities, before.cEvents, after.cEvents);
  const changedQueues = touched(facts.queues, before.queues, after.queues);

  const orList = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}` : names[0]);
  const ask = (names, noun) => ({ question: `You have ${names.length} ${noun}. Which do you mean: ${orList(names)}?`, asked: "which" });
  if (activityNames.length > 1 && changedActivities.length === 1 && !activityNames.some(named)) return ask(activityNames, "activities");
  if (queueNames.length > 1 && changedQueues.length === 1 && !queueNames.some(named)) return ask(queueNames, "waiting areas");
  return null;
}
