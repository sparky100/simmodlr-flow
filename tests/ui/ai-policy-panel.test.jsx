import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ThemeProvider } from "../../src/ui/shared/ThemeContext.jsx";
import { AiPolicyPanel } from "../../src/ui/AiPolicyPanel.jsx";

const m = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), list: vi.fn(), save: vi.fn() }));
vi.mock("../../src/db/models.js", () => ({
  getPlatformConfig: m.get, setPlatformConfig: m.set, fetchAiOverrides: m.list, saveAiOverride: m.save,
}));

const users = [{ id: "u1", email: "sam@example.test" }, { id: "u2", email: "pat@example.test" }];
const show = () => render(<ThemeProvider><AiPolicyPanel userId="admin1" users={users} /></ThemeProvider>);

describe("AiPolicyPanel", () => {
  beforeEach(() => { vi.resetAllMocks(); m.list.mockResolvedValue([]); m.set.mockResolvedValue({ ok: true }); m.save.mockResolvedValue(); });

  it("starts as free for everyone when nothing is set", async () => {
    m.get.mockResolvedValue(null);
    show();
    const free = await screen.findByLabelText(/Free for everyone/);
    expect(free.checked).toBe(true);
    expect(screen.queryByLabelText("Trial requests")).toBeNull();
  });

  it("choosing the trial offers 15 requests / 30 days and a start date 14 days ahead, then saves", async () => {
    m.get.mockResolvedValue(null);
    show();
    fireEvent.click(await screen.findByLabelText(/Free trial, then own key/));
    expect(screen.getByLabelText("Trial requests").value).toBe("15");
    expect(screen.getByLabelText("Trial days").value).toBe("30");
    const start = screen.getByLabelText("Starts on").value;
    expect(Date.parse(start)).toBeGreaterThan(Date.now() + 12 * 86400000);
    fireEvent.click(screen.getByRole("button", { name: "Save default" }));
    await waitFor(() => expect(m.set).toHaveBeenCalled());
    const [key, value, who] = m.set.mock.calls[0];
    expect([key, who]).toEqual(["ai_policy", "admin1"]);
    expect(value).toMatchObject({ mode: "taster", tasterRequests: 15, tasterDays: 30 });
    expect(Date.parse(value.enforceFrom)).toBeGreaterThan(Date.now() + 12 * 86400000);
  });

  it("sets one person's access by email and lists overrides with a way back to the default", async () => {
    m.get.mockResolvedValue({ mode: "key_required", tasterRequests: 15, tasterDays: 30, enforceFrom: null });
    m.list.mockResolvedValue([{ userId: "u2", mode: "blocked", extraRequests: 0, extraDays: 0 }]);
    show();
    expect(await screen.findByText("pat@example.test")).toBeTruthy();
    expect(screen.getAllByText("Blocked (no AI)").length).toBeGreaterThan(1);
    fireEvent.change(screen.getByLabelText("Person's email"), { target: { value: "sam@example.test" } });
    fireEvent.change(screen.getByLabelText("Their access"), { target: { value: "free" } });
    fireEvent.click(screen.getByRole("button", { name: "Save for this person" }));
    await waitFor(() => expect(m.save).toHaveBeenCalledWith("u1", { mode: "free", extraRequests: 0, extraDays: 0 }, "admin1"));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(m.save).toHaveBeenCalledWith("u2", { mode: null, extraRequests: 0, extraDays: 0 }, "admin1"));
  });

  it("won't save for an email that isn't a user", async () => {
    m.get.mockResolvedValue(null);
    show();
    fireEvent.change(await screen.findByLabelText("Person's email"), { target: { value: "nobody@example.test" } });
    expect(screen.getByRole("button", { name: "Save for this person" }).disabled).toBe(true);
    expect(screen.getByText("No user with that email.")).toBeTruthy();
  });
});
