import { describe, it, expect } from "vitest";
import { describeIncomingLink } from "../AuthShell.jsx";

describe("describeIncomingLink", () => {
  it("recognises a viewer link and points at the public page", () => {
    expect(describeIncomingLink("#model/abc?view=1")).toEqual({ kind: "viewer", publicHash: "#/published/abc" });
  });
  it("recognises a plain model link", () => {
    expect(describeIncomingLink("#model/abc")).toEqual({ kind: "model", publicHash: "#/published/abc" });
  });
  it("recognises an import link", () => {
    expect(describeIncomingLink("#import=xyz")).toEqual({ kind: "import" });
  });
  it("falls back to the stored link when the hash was cleared", () => {
    expect(describeIncomingLink("", { modelId: "abc", view: "1" })).toEqual({ kind: "viewer", publicHash: "#/published/abc" });
  });
  it("returns null for a plain visit", () => {
    expect(describeIncomingLink("")).toBeNull();
  });
});
