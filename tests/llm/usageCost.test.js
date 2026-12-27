import { describe, expect, it } from "vitest";
import { estimateCost, groupUsage, formatCost, priceForModel } from "../../src/llm/usageCost.js";

const row = (o) => ({ app: "flow", feature: "results", model: "claude-sonnet-5-5", key_source: "platform", user_id: "u1", calls: 1,
  input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0, ...o });

describe("usage cost estimate", () => {
  it("prices by model family and counts cache reads and writes", () => {
    expect(estimateCost(row({ input_tokens: 1e6, output_tokens: 1e6 }))).toBeCloseTo(18);
    expect(estimateCost(row({ cache_read_tokens: 1e6 }))).toBeCloseTo(0.3);
    expect(estimateCost(row({ cache_write_tokens: 1e6 }))).toBeCloseTo(3.75);
  });
  it("leaves an unknown model unpriced rather than guessing", () => {
    expect(priceForModel("something-new")).toBeNull();
    const [g] = groupUsage([row({ model: "something-new", calls: 3, input_tokens: 10 })], "app");
    expect(g).toMatchObject({ calls: 3, tokens: 10, cost: 0, unpriced: 3 });
  });
  it("groups by any field, biggest cost first", () => {
    const g = groupUsage([row({ app: "flow", input_tokens: 1e6 }), row({ app: "lens", input_tokens: 2e6 }), row({ app: "lens", calls: 2 })], "app");
    expect(g.map(x => x.key)).toEqual(["lens", "flow"]);
    expect(g[0].calls).toBe(3);
  });
  it("formats small costs", () => {
    expect(formatCost(0)).toBe("$0.00");
    expect(formatCost(0.004)).toBe("<$0.01");
    expect(formatCost(12.345)).toBe("$12.35");
  });
});
