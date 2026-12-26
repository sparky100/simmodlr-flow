// Smart pattern chat panel: what the user sees and can press. The AI's answer is supplied by the test.
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SmartPatternPanel } from "../../../src/ui/visual-designer/smartPattern/SmartPatternPanel.jsx";
import { addVisualPattern } from "../../../src/ui/visual-designer/graph-operations.js";

const empty = () => ({ entityTypes: [], stateVariables: [], queues: [], bEvents: [], cEvents: [] });
const base = () => structuredClone(addVisualPattern(empty(), "single-queue").model);

function withDoctor() {
  const m = base();
  m.entityTypes.push({ id: "et_doctor", name: "Doctor", role: "server", count: 1, attrDefs: [] });
  const rule = m.cEvents[0];
  rule.condition = "queue(Service Queue).length > 0 AND idle(Server).count > 0 AND idle(Doctor).count > 0";
  rule.effect = ["COSEIZE(Service Queue, Server, Doctor)"];
  m.bEvents.find(b => /complete/i.test(b.name)).effect = ["COMPLETE()"];
  m.bEvents.find(b => /arriv/i.test(b.name)).schedules[0].distParams = { mean: "6" };
  return m;
}

const fakeClient = (reply) => ({
  system: () => "SYSTEM",
  stream: vi.fn(async () => reply),
  call: vi.fn(async () => reply),
});

async function ask(user, text) {
  await user.type(screen.getByLabelText("What do you want?"), text);
  await user.click(screen.getByRole("button", { name: "Send" }));
}

describe("Smart pattern panel", () => {
  it("shows what would change and the trial run, then applies once", async () => {
    const user = userEvent.setup();
    const model = base();
    const onApply = vi.fn();
    const client = fakeClient({ intent: "refine", explanation: "Each service now needs a doctor too.", proposedModel: withDoctor() });
    render(<SmartPatternPanel model={model} canEdit onApply={onApply} onClose={() => {}} client={client} />);

    await ask(user, "each service needs a doctor as well");
    const card = await screen.findByLabelText("Proposed change", {}, { timeout: 15000 });
    expect(card).toHaveTextContent("Each service now needs a doctor too.");
    expect(card).toHaveTextContent("+ Doctor (staff)");
    expect(card).toHaveTextContent(/stay exactly as they are/);
    expect(card).toHaveTextContent(/customers served/);
    expect(card).toHaveTextContent(/Drafted by the assistant/);
    expect(onApply).not.toHaveBeenCalled(); // nothing is applied until Apply is pressed

    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply).toHaveBeenCalledTimes(1);
    const applied = onApply.mock.calls[0][0];
    expect(applied.entityTypes.map(e => e.name)).toContain("Doctor");
    expect(applied.graph).toBeTruthy(); // laid out, with the existing cards where they were
    expect(screen.getByText(/Undo is above the diagram/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Proposed change")).not.toBeInTheDocument();
  });

  it("does not offer Apply for a change that serves nobody", async () => {
    const user = userEvent.setup();
    const wrong = withDoctor();
    wrong.bEvents.find(b => /complete/i.test(b.name)).effect = ["RELEASE_COSEIZED([Server, Doctor])", "COMPLETE()"];
    const onApply = vi.fn();
    render(<SmartPatternPanel model={base()} canEdit onApply={onApply} onClose={() => {}} client={fakeClient({ intent: "refine", proposedModel: wrong })} />);
    await ask(user, "needs a doctor too");
    const card = await screen.findByLabelText("Proposed change", {}, { timeout: 15000 });
    expect(card).toHaveTextContent("Nobody was served");
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    expect(card).toHaveTextContent(/can't be applied as it is/);
    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.queryByLabelText("Proposed change")).not.toBeInTheDocument();
    expect(onApply).not.toHaveBeenCalled();
  });

  it("shows the AI's question and lets the user answer it", async () => {
    const user = userEvent.setup();
    const client = fakeClient({ intent: "clarify", questions: ["How many doctors?"] });
    render(<SmartPatternPanel model={base()} canEdit onApply={() => {}} onClose={() => {}} client={client} />);
    await ask(user, "add doctors");
    expect(await screen.findByText("How many doctors?")).toBeInTheDocument();
    expect(screen.queryByLabelText("Proposed change")).not.toBeInTheDocument();
  });

  it("says plainly when the AI could not help", async () => {
    const user = userEvent.setup();
    const client = { system: () => "", stream: async () => { throw new Error("The AI service is unavailable."); }, call: async () => null };
    render(<SmartPatternPanel model={base()} canEdit onApply={() => {}} onClose={() => {}} client={client} />);
    await ask(user, "add doctors");
    expect(await screen.findByRole("alert")).toHaveTextContent("The AI service is unavailable.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("names the selected card, and is about the whole model when none is selected", () => {
    const { rerender } = render(<SmartPatternPanel model={base()} canEdit onApply={() => {}} onClose={() => {}} anchor={{ type: "activity", label: "Service" }} />);
    expect(screen.getByText("About: Service")).toBeInTheDocument();
    rerender(<SmartPatternPanel model={base()} canEdit onApply={() => {}} onClose={() => {}} anchor={null} />);
    expect(screen.getByText("About: the whole model")).toBeInTheDocument();
  });

  it("is read-only for someone who can't edit, and closes", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<SmartPatternPanel model={base()} canEdit={false} onApply={() => {}} onClose={onClose} />);
    expect(screen.getByLabelText("What do you want?")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Close Smart pattern" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("treats a new copy of the same model, a rename or a moved card as no change at all", async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const client = fakeClient({ intent: "refine", proposedModel: withDoctor() });
    const model = base();
    const { rerender } = render(<SmartPatternPanel model={model} canEdit onApply={onApply} onClose={() => {}} client={client} />);
    await ask(user, "needs a doctor too");
    await screen.findByLabelText("Proposed change", {}, { timeout: 15000 });
    rerender(<SmartPatternPanel model={{ ...structuredClone(model), name: "Renamed meanwhile", graph: { nodes: [] } }} canEdit onApply={onApply} onClose={() => {}} client={client} />);
    expect(screen.queryByText(/changed the model/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Apply" }));
    const applied = onApply.mock.calls[0][0];
    expect(applied.name).toBe("Renamed meanwhile"); // what changed meanwhile is kept
    expect(applied.entityTypes.map(e => e.name)).toContain("Doctor");
  });

  it("won't apply a change prepared before the user really changed the model, and offers to redo it", async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const client = fakeClient({ intent: "refine", proposedModel: withDoctor() });
    const model = base();
    const { rerender } = render(<SmartPatternPanel model={model} canEdit onApply={onApply} onClose={() => {}} client={client} />);
    await ask(user, "needs a doctor too");
    await screen.findByLabelText("Proposed change", {}, { timeout: 15000 });
    const edited = structuredClone(model);
    edited.queues[0].name = "Edited queue";
    rerender(<SmartPatternPanel model={edited} canEdit onApply={onApply} onClose={() => {}} client={client} />);
    expect(screen.getByText(/You changed the model while this was being prepared/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Apply" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Redo this request" }));
    await screen.findByText(/Working out|Running a short trial|WILL CHANGE/);
    await waitFor(() => expect(client.stream).toHaveBeenCalledTimes(2), { timeout: 15000 });
    expect(onApply).not.toHaveBeenCalled();
  });

  it("keeps a failure in the chat with a Try again button", async () => {
    const user = userEvent.setup();
    const stream = vi.fn()
      .mockRejectedValueOnce(new Error("The AI service is unavailable."))
      .mockResolvedValueOnce({ intent: "clarify", questions: ["How many doctors?"] });
    render(<SmartPatternPanel model={base()} canEdit onApply={() => {}} onClose={() => {}} client={{ system: () => "", stream, call: async () => null }} />);
    await ask(user, "add doctors");
    await screen.findByText("The AI service is unavailable.");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("How many doctors?")).toBeInTheDocument();
  });

  it("opens with suggestions in the model's own words, fitted to the selected card, and wraps long names", async () => {
    const user = userEvent.setup();
    const long = "Emergency Department Main Waiting Room (Adults and Children)";
    const model = base();
    model.queues[0].name = long;
    model.cEvents[0].condition = model.cEvents[0].condition.replace(/Service Queue/g, long);
    model.cEvents[0].effect = model.cEvents[0].effect.map(e => e.replace(/Service Queue/g, long));
    const { rerender } = render(<SmartPatternPanel model={model} canEdit onApply={() => {}} onClose={() => {}} anchor={{ type: "queue", refId: model.queues[0].id, label: long }} />);
    const button = screen.getByRole("button", { name: `Some Customers leave ${long} after 15 minutes` });
    expect(button.style.overflowWrap).toBe("anywhere");
    expect(screen.queryByRole("button", { name: /works Monday/ })).not.toBeInTheDocument(); // a queue is selected: no staff ideas
    await user.click(button);
    expect(screen.getByLabelText("What do you want?")).toHaveValue(`Some Customers leave ${long} after 15 minutes`);
    rerender(<SmartPatternPanel model={empty()} canEdit onApply={() => {}} onClose={() => {}} anchor={null} />);
    expect(screen.getByRole("button", { name: "Each service needs two kinds of staff together" })).toBeInTheDocument();
    expect(screen.queryByText(/nurse|doctor|machine/i)).not.toBeInTheDocument();
  });
});
