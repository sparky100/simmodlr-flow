// Smart pattern: does the proposal fit the model it changes? Empty model, one service with a different
// server, staff that already exist, and several services.
import { describe, expect, it } from "vitest";
import { addVisualPattern } from "../../../src/ui/visual-designer/graph-operations.js";
import { checkProposal } from "../../../src/ui/visual-designer/smartPattern/smartPatternTrial.js";
import { draftSmartChange, EMPTY_MODEL_NOTE, SMART_RULES } from "../../../src/ui/visual-designer/smartPattern/smartPatternDraft.js";

const empty = () => ({ entityTypes: [], stateVariables: [], queues: [], bEvents: [], cEvents: [] });
const one = () => structuredClone(addVisualPattern(empty(), "single-queue").model);
const two = () => structuredClone(addVisualPattern(one(), "single-queue").model);
const staff = (name, extra = {}) => ({ id: `et_${name}`, name, role: "server", count: 1, attrDefs: [], ...extra });
const titles = (r) => r.findings.map(f => f.title);
const find = (r, title) => r.findings.find(f => f.title === title);

/** Make a service need staff together: the queue stays, the staff list changes. */
function needTogether(model, ruleId, queue, staffNames) {
  const rule = model.cEvents.find(c => c.id === ruleId);
  rule.condition = `queue(${queue}).length > 0 AND ${staffNames.map(n => `idle(${n}).count > 0`).join(" AND ")}`;
  rule.effect = [`COSEIZE(${queue}, ${staffNames.join(", ")})`];
  return model;
}

describe("an empty model", () => {
  it("is told to build at once with no questions, and the clinic it gets passes every check", async () => {
    const before = empty();
    const after = needTogether(one(), "pat_sq_serve", "Service Queue", ["Server", "Doctor"]);
    after.entityTypes.push(staff("Doctor"));
    const result = checkProposal(before, after);
    expect(result.blocking).toBe(false);
    expect(titles(result)).not.toContain("Built beside your model");

    const sent = [];
    await draftSmartChange({ model: before, text: "each service needs a nurse and a doctor together",
      client: { system: () => "S", stream: async (_s, messages) => { sent.push(messages.at(-1).content); return { intent: "clarify", questions: ["q"] }; }, call: async () => null } });
    expect(sent[0]).toContain(EMPTY_MODEL_NOTE);
    expect(EMPTY_MODEL_NOTE).toMatch(/no questions first/);
    expect(EMPTY_MODEL_NOTE).toMatch(/assumed/);
  });
});

describe("one service with a different server", () => {
  const clerkModel = () => {
    const m = one();
    m.entityTypes.find(e => e.name === "Server").name = "Clerk";
    m.cEvents[0].condition = m.cEvents[0].condition.replace(/Server/g, "Clerk");
    m.cEvents[0].effect = m.cEvents[0].effect.map(e => e.replace(/Server/g, "Clerk"));
    return m;
  };

  it("changes the existing service in place and passes", () => {
    const before = clerkModel();
    const after = needTogether(clerkModel(), "pat_sq_serve", "Service Queue", ["Nurse", "Doctor"]);
    after.entityTypes.push(staff("Nurse"), staff("Doctor"));
    const result = checkProposal(before, after);
    expect(titles(result)).not.toContain("Built beside your model");
    expect(result.blocking).toBe(false);
  });

  it("warns, without blocking, about a second model built beside the first", () => {
    const before = clerkModel();
    const after = structuredClone(addVisualPattern(before, "single-queue").model); // new source, queue, service, exit
    const result = checkProposal(before, after);
    const f = find(result, "Built beside your model");
    expect(f?.level).toBe("warn");
    expect(result.blocking).toBe(false);
  });

  it("applies an explicit request for a separate service: its own arrivals, queue and service, the first left alone", () => {
    const before = clerkModel();
    const after = structuredClone(addVisualPattern(before, "single-queue").model);
    after.entityTypes.push(staff("Pharmacist"));
    const rule = after.cEvents.find(c => c.id === "pat_sq_serve_2");
    rule.condition = rule.condition.replace(/Server 2/g, "Pharmacist");
    rule.effect = rule.effect.map(e => e.replace(/Server 2/g, "Pharmacist"));
    after.entityTypes = after.entityTypes.filter(e => e.name !== "Server 2");
    const result = checkProposal(before, after);
    expect(result.blocking).toBe(false); // nothing stops Apply; the note just says what it did
    expect(result.findings.some(f => f.level === "error")).toBe(false);
    expect(result.changes.changed).toEqual([]); // the existing service was not touched
  });

  it("tells the AI a separate stream is fine when asked for explicitly", () => {
    expect(SMART_RULES).toMatch(/unless I explicitly ask for a separate service or stream/);
  });
});

describe("staff that already exist", () => {
  const withNurse = () => {
    const m = one();
    m.entityTypes.push(staff("Nurse", { count: 2, shiftPattern: { type: "weekly", days: [1, 2, 3, 4, 5], start: "08:00", end: "16:00" } }));
    return m;
  };

  it("reusing the nurse, with her numbers and shifts as they were, shows no change to her and no warning", () => {
    const before = withNurse();
    const after = needTogether(withNurse(), "pat_sq_serve", "Service Queue", ["Nurse", "Doctor"]);
    after.entityTypes.push(staff("Doctor"));
    const result = checkProposal(before, after);
    expect(result.changes.added.map(c => c.name)).toEqual(expect.arrayContaining(["Doctor"]));
    expect(result.changes.added.map(c => c.name)).not.toContain("Nurse");
    expect(result.changes.changed.filter(c => c.name === "Nurse")).toEqual([]);
    expect(titles(result).filter(t => /may already exist/.test(t))).toEqual([]);
  });

  it("warns when a second nurse is added beside the first, in any of the usual spellings", () => {
    for (const name of ["Nurse 2", "Nurses", "nurse", "Nurse_2"]) {
      const before = withNurse();
      const after = needTogether(withNurse(), "pat_sq_serve", "Service Queue", [name, "Server"]);
      after.entityTypes.push(staff(name));
      const result = checkProposal(before, after);
      expect(find(result, `${name} may already exist`), name).toBeTruthy();
    }
  });

  it("tells the AI to reuse staff that match and keep their numbers and shifts", () => {
    expect(SMART_RULES).toMatch(/already exist/);
    expect(SMART_RULES).toMatch(/keep their numbers, shifts and breakdowns/);
    expect(SMART_RULES).toMatch(/Do not build a second model beside it/);
  });
});

describe("several services", () => {
  it("warns when only one of two services got the new staff", () => {
    const before = two();
    const after = needTogether(two(), "pat_sq_serve", "Service Queue", ["Server", "Nurse"]);
    after.entityTypes.push(staff("Nurse"));
    const result = checkProposal(before, after);
    const f = find(result, "Not every service uses Nurse");
    expect(f?.text).toContain("Service 2");
    expect(f?.level).toBe("warn");
    expect(result.blocking).toBe(false); // a warning to read, not a block
  });

  it("is quiet when every service got them", () => {
    const before = two();
    let after = needTogether(two(), "pat_sq_serve", "Service Queue", ["Server", "Nurse"]);
    after = needTogether(after, "pat_sq_serve_2", "Service Queue 2", ["Server 2", "Nurse"]);
    after.entityTypes.push(staff("Nurse"));
    const result = checkProposal(before, after);
    expect(titles(result).filter(t => /Not every service/.test(t))).toEqual([]);
  });

  it("tells the AI that 'each service' means all of them and to ask only when truly ambiguous", () => {
    expect(SMART_RULES).toMatch(/means all of the services/);
    expect(SMART_RULES).toMatch(/at most one short question/);
    expect(SMART_RULES).toMatch(/replace the current ones or join them/);
  });
});
