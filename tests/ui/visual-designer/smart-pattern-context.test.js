// Smart pattern: suggestions in the model's own words, fitted to the selected card, and "which one?" when
// a request could mean either of two activities. Tested with none, one and two activities, a queue that feeds two
// activities, and long names.
import { describe, expect, it, vi } from "vitest";
import { addVisualPattern } from "../../../src/ui/visual-designer/graph-operations.js";
import { suggestionsFor } from "../../../src/ui/visual-designer/smartPattern/smartPatternSuggestions.js";
import { modelFacts, anchorSentence, whichOneQuestion } from "../../../src/ui/visual-designer/smartPattern/smartPatternContext.js";
import { draftSmartChange } from "../../../src/ui/visual-designer/smartPattern/smartPatternDraft.js";

const empty = () => ({ entityTypes: [], stateVariables: [], queues: [], bEvents: [], cEvents: [] });
const one = () => structuredClone(addVisualPattern(empty(), "single-queue").model); // Customer, Server, Service Queue, Service
const two = () => structuredClone(addVisualPattern(one(), "single-queue").model);   // + Server 2, Service Queue 2, Service 2
const FORBIDDEN = /nurse|doctor|machine|patient|clinic/i;

/** One queue feeding two activities, each with its own staff. */
function queueFeedsTwo() {
  const m = one();
  m.entityTypes.push({ id: "et_s2", name: "Server B", role: "server", count: 1, attrDefs: [] });
  m.bEvents.push({ id: "b_done_b", name: "Service B Complete", scheduledTime: "9999", effect: ["COMPLETE()"], schedules: [] });
  m.cEvents.push({ id: "c_b", name: "Service B", priority: 2, condition: "queue(Service Queue).length > 0 AND idle(Server B).count > 0", effect: ["ASSIGN(Service Queue, Server B)"], cSchedules: [{ eventId: "b_done_b", dist: "Exponential", distParams: { mean: "4" } }] });
  return m;
}

describe("suggestions", () => {
  it("an empty model gets generic wording, with no nurse, doctor or machine", () => {
    const list = suggestionsFor(empty(), null);
    expect(list.length).toBeGreaterThanOrEqual(5);
    expect(list.join(" ")).not.toMatch(FORBIDDEN);
  });

  it("one service: uses the model's own customer, queue, activity and staff names", () => {
    const list = suggestionsFor(one(), null);
    expect(list).toContain("Some Customers leave Service Queue after 15 minutes");
    expect(list).toContain("Service needs two kinds of staff together");
    expect(list.some(t => /^Server works Monday to Friday/.test(t))).toBe(true);
    expect(list.join(" ")).not.toMatch(FORBIDDEN);
    expect(list.length).toBeLessThanOrEqual(6);
  });

  it("nurses and doctors appear only when they are in the model", () => {
    const m = one();
    m.entityTypes.find(e => e.name === "Server").name = "Nurse";
    m.cEvents[0].condition = m.cEvents[0].condition.replace(/Server/g, "Nurse");
    m.cEvents[0].effect = m.cEvents[0].effect.map(e => e.replace(/Server/g, "Nurse"));
    expect(suggestionsFor(m, null).join(" ")).toMatch(/Nurse works Monday to Friday/);
    expect(suggestionsFor(one(), null).join(" ")).not.toMatch(/Nurse/);
  });

  it("two activities, nothing selected: every suggestion names the one it means", () => {
    const list = suggestionsFor(two(), null);
    const named = list.filter(t => /Service Queue|Service\b|Server/.test(t));
    expect(named.length).toBeGreaterThanOrEqual(4);
    expect(list.some(t => /Service Queue 2|Service 2|Server 2/.test(t))).toBe(false); // the first of each kind, named
  });

  it("a selected queue gets queue suggestions about that queue, and nothing about staff", () => {
    const list = suggestionsFor(two(), { type: "queue", refId: "pat_sq_queue_2", label: "Service Queue 2" });
    expect(list).toContain("Some Customers leave Service Queue 2 after 15 minutes");
    expect(list.every(t => !/works Monday|breaks down|two kinds of staff/.test(t))).toBe(true);
  });

  it("a selected activity gets suggestions about it and its own staff, not the other activity's", () => {
    const list = suggestionsFor(two(), { type: "activity", refId: "pat_sq_serve_2", label: "Service 2" });
    expect(list).toContain("Service 2 needs two kinds of staff together");
    expect(list.some(t => /^Server 2 works Monday to Friday/.test(t))).toBe(true);
    expect(list.join(" ")).not.toMatch(/Server works|Service Queue after|\bService needs/);
    expect(list.some(t => /leave .* after 15 minutes/.test(t))).toBe(false); // queue ideas do not fit an activity
  });

  it("a selected arrivals card gets arrival suggestions only", () => {
    const list = suggestionsFor(one(), { type: "source", refId: "pat_sq_arrive", label: "Customer Arrival" });
    expect(list).toEqual(["More Customers arrive in the morning than in the afternoon", "Twice as many Customers arrive on Mondays"]);
  });

  it("long names are used in full (the panel wraps them)", () => {
    const m = one();
    const long = "Emergency Department Main Waiting Room (Adults and Children)";
    m.queues[0].name = long;
    m.cEvents[0].condition = m.cEvents[0].condition.replace(/Service Queue/g, long);
    m.cEvents[0].effect = m.cEvents[0].effect.map(e => e.replace(/Service Queue/g, long));
    expect(suggestionsFor(m, null)).toContain(`Some Customers leave ${long} after 15 minutes`);
  });
});

describe("telling the AI what is selected", () => {
  it("a queue that feeds two activities: the AI is told both, and that its services means all of them", () => {
    const m = queueFeedsTwo();
    expect(modelFacts(m).queues[0].feeds).toEqual(["Service", "Service B"]);
    const s = anchorSentence(m, { type: "queue", refId: "pat_sq_queue", label: "Service Queue" });
    expect(s).toContain('"Service Queue"');
    expect(s).toContain('"Service" and "Service B"');
    expect(s).toMatch(/means all of them/);
  });

  it("an activity: the request is about it only, unless each, all or every is said", () => {
    const s = anchorSentence(two(), { type: "activity", refId: "pat_sq_serve_2", label: "Service 2" });
    expect(s).toContain('"Service 2"');
    expect(s).toContain('takes from "Service Queue 2"');
    expect(s).toContain('"Server 2"');
    expect(s).toMatch(/only unless they say each, all or every/);
  });

  it("nothing selected: no sentence", () => {
    expect(anchorSentence(two(), null)).toBe("");
  });
});

describe("which one?", () => {
  const touchOnly = (model, id) => { const m = structuredClone(model); m.cEvents.find(c => c.id === id).priority = 9; return m; };
  const args = (over = {}) => ({ before: two(), after: touchOnly(two(), "pat_sq_serve"), text: "it needs a nurse too", anchor: null, turns: [], ...over });

  it("asks, naming both, when the request names none and the proposal changed just one", () => {
    expect(whichOneQuestion(args())).toEqual({ question: "You have 2 activities. Which do you mean: Service or Service 2?", asked: "which" });
  });
  it("does not ask when the request says each, all, every or both", () => {
    for (const text of ["each service needs a nurse", "all of them", "every activity", "both"]) expect(whichOneQuestion(args({ text }))).toBeNull();
  });
  it("does not ask when the request names one, when one is selected, when it changed both, or with one activity", () => {
    expect(whichOneQuestion(args({ text: "Service 2 needs a nurse" }))).toBeNull();
    expect(whichOneQuestion(args({ anchor: { type: "activity", refId: "pat_sq_serve", label: "Service" } }))).toBeNull();
    expect(whichOneQuestion(args({ anchor: { type: "queue", refId: "pat_sq_queue", label: "Service Queue" } }))).toBeNull();
    const both = touchOnly(touchOnly(two(), "pat_sq_serve"), "pat_sq_serve_2");
    expect(whichOneQuestion(args({ after: both }))).toBeNull();
    expect(whichOneQuestion({ before: one(), after: touchOnly(one(), "pat_sq_serve"), text: "x", anchor: null, turns: [] })).toBeNull();
  });
  it("asks only once", () => {
    expect(whichOneQuestion(args({ turns: [{ role: "assistant", asked: "which" }] }))).toBeNull();
  });
  it("two queues and a change to only one asks about the waiting areas", () => {
    const after = structuredClone(two()); after.queues[1].discipline = "LIFO";
    expect(whichOneQuestion({ before: two(), after, text: "last in first out", anchor: null, turns: [] }).question).toBe("You have 2 waiting areas. Which do you mean: Service Queue or Service Queue 2?");
  });

  it("through the draft: the question is shown instead of a guess, then the answer goes through", async () => {
    const before = two();
    const proposal = touchOnly(two(), "pat_sq_serve");
    const client = { system: () => "S", stream: vi.fn(async () => ({ intent: "refine", proposedModel: proposal })), call: vi.fn(async () => ({ intent: "refine", proposedModel: proposal })) };
    const first = await draftSmartChange({ model: before, text: "it needs a nurse too", client });
    expect(first).toMatchObject({ type: "clarify", asked: "which" });
    const turns = [{ role: "user", content: "it needs a nurse too" }, { role: "assistant", content: first.question, asked: "which" }];
    const second = await draftSmartChange({ model: before, turns, text: "Service", client });
    expect(second.type).toBe("proposal");
  });
});

describe("names with brackets and commas-free punctuation", () => {
  it("a queue called 'Room (Adults and Children)' is still read as the queue of its service, with its staff", () => {
    const m = one();
    const long = "Emergency Department Main Waiting Room (Adults and Children)";
    m.queues[0].name = long;
    m.cEvents[0].condition = m.cEvents[0].condition.replace(/Service Queue/g, long);
    m.cEvents[0].effect = m.cEvents[0].effect.map(e => e.replace(/Service Queue/g, long));
    const facts = modelFacts(m);
    expect(facts.activities).toEqual([{ id: "pat_sq_serve", name: "Service", queue: long, staff: ["Server"] }]);
    expect(facts.queues[0].feeds).toEqual(["Service"]);
    const list = suggestionsFor(m, null);
    expect(list).toContain("Service needs two kinds of staff together");
    expect(list.some(t => /^Server works Monday/.test(t))).toBe(true);
  });
});
