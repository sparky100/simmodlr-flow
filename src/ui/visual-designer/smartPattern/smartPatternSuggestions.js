// Opening suggestions for the Smart pattern chat: in the words of the user's own model, fitted to what is selected.
// An empty model gets generic wording (no nurse, doctor or machine). A suggestion that makes no sense for the model is left out.

import { modelFacts, resolveAnchor } from "./smartPatternContext.js";

const GENERIC = [
  "Customers arrive every 10 minutes and each is served in about 8 minutes",
  "Each service needs two kinds of staff together",
  "Staff work Monday to Friday, 8 to 4",
  "Some customers give up waiting after 15 minutes",
  "Send 70% of finished customers one way and 30% another",
  "A resource breaks down about every 10 hours and takes 30 minutes to fix",
];

const MAX = 6;
const plural = (name) => (/s$/i.test(name) ? name : `${name}s`);

/** @returns {string[]} */
export function suggestionsFor(model, anchor = null) {
  const facts = modelFacts(model);
  if (!facts.queues.length && !facts.activities.length && !facts.customers.length && !facts.staff.length) return GENERIC.slice();

  const target = resolveAnchor(model, anchor);
  const customer = facts.customers[0] || "customer";
  const customers = plural(customer);
  const out = [];
  const add = (text) => { if (text && !out.includes(text)) out.push(text); };

  // The card in question, or the first of each kind when nothing is selected (so a suggestion always names what it means).
  const queue = target?.kind === "queue" ? target : (target?.kind === "activity" ? facts.queues.find(q => q.name === target.queue) : facts.queues[0]);
  const activity = target?.kind === "activity" ? target : (target?.kind === "queue" ? facts.activities.find(a => a.queue === target.name) : facts.activities[0]);
  const staff = (activity?.staff?.[0]) || facts.staff[0];
  const onlyQueue = target?.kind === "queue";
  const onlyActivity = target?.kind === "activity";
  const onlySource = target?.kind === "source";

  if (queue?.name && !onlyActivity && !onlySource) {
    add(`Some ${customers} leave ${queue.name} after 15 minutes`);
    add(`Turn ${customers} away when ${queue.name} has 10 waiting`);
  }
  if (activity?.name && !onlyQueue && !onlySource) {
    add(`${activity.name} needs two kinds of staff together`);
    add(`Send 70% of ${customers} leaving ${activity.name} one way and 30% another`);
  }
  if (staff && !onlyQueue && !onlySource) {
    add(`${staff} works Monday to Friday, 8 to 4`);
    add(`${staff} breaks down about every 10 hours and takes 30 minutes to fix`);
  }
  if (facts.customers.length || onlySource) add(`More ${customers} arrive in the morning than in the afternoon`);
  if (onlySource) add(`Twice as many ${customers} arrive on Mondays`);
  if (onlyQueue && queue?.name) add(`${customers} with the shortest jobs are served first from ${queue.name}`);
  if (onlyActivity && activity?.name) add(`${activity.name} takes about 8 minutes`);

  // Fill from the generic ones that still make sense, never past the limit and never with a duplicate idea.
  return out.slice(0, MAX);
}
