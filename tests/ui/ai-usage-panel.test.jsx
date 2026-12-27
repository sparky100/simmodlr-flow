import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "../../src/ui/shared/ThemeContext.jsx";
import { AiUsagePanel } from "../../src/ui/AiUsagePanel.jsx";

const report = vi.hoisted(() => vi.fn());
vi.mock("../../src/db/models.js", () => ({ fetchLlmUsageReport: report }));

const base = { feature: "results", model: "claude-sonnet-5-5", user_id: "u1", calls: 2, input_tokens: 1000000, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0 };
const show = () => render(<ThemeProvider><AiUsagePanel users={[{ id: "u1", email: "a@example.test" }]} /></ThemeProvider>);

describe("AiUsagePanel", () => {
  it("shows requests, an estimated cost, and who paid", async () => {
    report.mockResolvedValue([{ ...base, app: "flow", key_source: "platform" }, { ...base, app: "loop", key_source: "own" }]);
    show();
    await waitFor(() => expect(screen.getAllByText("Estimated cost").length).toBeGreaterThan(0));
    expect(screen.getByText(/estimates from list prices/i)).toBeTruthy();
    expect(screen.getByText("User's own key")).toBeTruthy();
    expect(screen.getAllByText("a@example.test").length).toBeGreaterThan(0);
  });
  it("says so when nothing is recorded", async () => {
    report.mockResolvedValue([]);
    show();
    await waitFor(() => expect(screen.getByText(/No AI requests recorded/i)).toBeTruthy());
  });
  it("shows a load failure", async () => {
    report.mockRejectedValue(new Error("nope"));
    show();
    await waitFor(() => expect(screen.getByText("nope")).toBeTruthy());
  });
});
