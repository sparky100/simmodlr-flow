// Smart pattern: "each service needs a nurse and a doctor together" on a model that already has one service
// run by a Server. Simon: ask who the Server is first (nurse, doctor or someone else), then add only who is missing.
import { describe, expect, it, vi } from "vitest";
import { addVisualPattern } from "../../../src/ui/visual-designer/graph-operations.js";
import { draftSmartChange } from "../../../src/ui/visual-designer/smartPattern/smartPatternDraft.js";
import { checkProposal } from "../../../src/ui/visual-designer/smartPattern/smartPatternTrial.js";
import { staffQuestion, replacedStaff } from "../../../src/ui/visual-designer/smartPattern/smartPatternFit.js";
import { validateModel } from "../../../src/engine/validation.js";

const empty = () => ({ entityTypes: [], stateVariables: [], queues: [], bEvents: [], cEvents: [] });
const one = () => structuredClone(addVisualPattern(empty(), "single-queue").model); // Server runs "Service"
const staff = (name, extra = {}) => ({ id: `et_${name.toLowerCase()}`, name, role: "server", count: 1, attrDefs: [], ...extra });

function runBy(model, names) {
  const rule = model.cEvents.find(c => c.id === "pat_sq_serve");
  rule.condition = `queue(Service Queue).length > 0 AND ${names.map(n => `idle(${n}).count > 0`).join(" AND ")}`;
  rule.effect = [`COSEIZE(Service Queue, ${names.join(", ")})`];
  return model;
}

// The three things the AI might build for "a nurse and a doctor together":
const replacesServer = () => { const m = runBy(one(), ["Nurse", "Doctor"]); m.entityTypes = m.entityTypes.filter(e => e.name !== "Server").concat(staff("Nurse"), staff("Doctor")); return m; };
const serverIsNurse = () => { const m = one(); const s = m.entityTypes.find(e => e.name === "Server"); s.name = "Nurse"; m.entityTypes.push(staff("Doctor")); return runBy(m, ["Nurse", "Doctor"]); };
const serverIsSomeoneElse = () => { const m = one(); m.entityTypes.push(staff("Nurse"), staff("Doctor")); return runBy(m, ["Server", "Nurse", "Doctor"]); };

const clientReturning = (...answers) => {
  const stream = vi.fn(async () => answers[0]);
  const call = vi.fn(async () => answers[1] || answers[0]);
  return { client: { system: () => "S", stream, call }, stream, call };
};
const refine = (proposedModel) => ({ intent: "refine", explanation: "ok", proposedModel });

describe("a single service run by a Server, asked for a nurse and a doctor together", () => {
  it("asks who the Server is before replacing it, and offers no draft yet", async () => {
    const { client } = clientReturning(refine(replacesServer()));
    const r = await draftSmartChange({ model: one(), text: "each service needs a nurse and a doctor together", client });
    expect(r.type).toBe("clarify");
    expect(r.asked).toBe("staff");
    expect(r.question).toBe("Your service is run by Server. Is that the nurse or doctor, or someone else?");
    expect(r.question).not.toMatch(/json|c-event/i);
  });

  it("answer 'the nurse': the Server is renamed (same id, numbers kept) and only the Doctor is added", async () => {
    const asked = [{ role: "user", content: "each service needs a nurse and a doctor together" }, { role: "assistant", content: "Is that the nurse or doctor, or someone else?", asked: "staff" }];
    const { client } = clientReturning(refine(serverIsNurse()));
    const before = one();
    const r = await draftSmartChange({ model: before, turns: asked, text: "the nurse", client });
    expect(r.type).toBe("proposal"); // not asked a second time
    const check = checkProposal(before, r.proposal);
    expect(check.changes.added.map(c => c.name)).toEqual(expect.arrayContaining(["Doctor"]));
    expect(check.changes.added.map(c => c.name)).not.toContain("Nurse");
    expect(check.changes.changed.some(c => c.section === "entityTypes")).toBe(true); // the rename
    expect(check.findings.filter(f => /no longer uses/.test(f.title))).toEqual([]);
    expect(check.blocking).toBe(false);
    expect(r.proposal.entityTypes.find(e => e.id === "pat_sq_server").name).toBe("Nurse");
  });

  it("answer 'someone else': the Server stays and joins the new nurse and doctor", async () => {
    const asked = [{ role: "user", content: "x" }, { role: "assistant", content: "q", asked: "staff" }];
    const { client } = clientReturning(refine(serverIsSomeoneElse()));
    const before = one();
    const r = await draftSmartChange({ model: before, turns: asked, text: "someone else", client });
    expect(r.type).toBe("proposal");
    const check = checkProposal(before, r.proposal);
    expect(check.changes.added.map(c => c.name).sort()).toEqual(expect.arrayContaining(["Doctor", "Nurse"]));
    expect(check.changes.removed).toEqual([]);
    expect(check.findings.filter(f => /no longer uses/.test(f.title))).toEqual([]);
    expect(check.blocking).toBe(false);
  });

  it("if the Server is dropped anyway after the question was answered, the draft says so", () => {
    const check = checkProposal(one(), replacesServer());
    expect(check.findings.some(f => /Service no longer uses Server/.test(f.title))).toBe(true);
    expect(check.blocking).toBe(false);
  });

  it("does not ask when every named member of staff already exists", async () => {
    const before = one();
    before.entityTypes.push(staff("Nurse"), staff("Doctor"));
    const after = runBy(structuredClone(before), ["Nurse", "Doctor"]); // reuses them; nothing new
    const { client } = clientReturning(refine(after));
    const r = await draftSmartChange({ model: before, text: "each service needs a nurse and a doctor together", client });
    expect(r.type).toBe("proposal");
    expect(replacedStaff(before, after)).toEqual([]);
  });

  it("builds at once, asking nothing, on an empty model", async () => {
    const { client } = clientReturning(refine(replacesServer()));
    const r = await draftSmartChange({ model: empty(), text: "each service needs a nurse and a doctor together", client });
    expect(r.type).toBe("proposal");
  });

  it("asks only once per conversation", () => {
    expect(staffQuestion(one(), replacesServer(), [])).toMatch(/Is that the nurse or doctor/);
    expect(staffQuestion(one(), replacesServer(), [{ role: "assistant", asked: "staff" }])).toBeNull();
  });
});

describe("a nurse or doctor added as a customer type instead of staff", () => {
  it("is named plainly and blocks Apply (the model rules alone would let it through; only the trial run would catch it)", () => {
    const before = one();
    const after = runBy(structuredClone(before), ["Nurse", "Doctor"]);
    after.entityTypes.push({ id: "et_nurse", name: "Nurse", role: "customer", attrDefs: [] }, { id: "et_doctor", name: "Doctor", role: "customer", attrDefs: [] });
    expect(validateModel(after).errors).toEqual([]); // a gap in the model rules, covered here
    const check = checkProposal(before, after);
    expect(check.blocking).toBe(true);
    expect(check.findings.map(f => f.title)).toEqual(expect.arrayContaining(["Nurse is set up as a customer", "Doctor is set up as a customer"]));
  });
});
