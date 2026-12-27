// Estimated cost and grouping for the Admin "AI usage" report.
//
// The cost is an ESTIMATE: Anthropic's list prices per million tokens for the
// exact model, entered by hand from
// https://platform.claude.com/docs/en/about-claude/pricing (read 2026-12-27).
// They can drift from an invoice, and discounts are not reflected. A model not
// in this table is counted but not priced, and the screen says so. Cache
// writes use the 5-minute rate, which is what the proxy's cache marker gets.
//
// [input, cache write, cache read, output] US dollars per million tokens.
const PRICES = {
  "claude-fable-5-2": [8, 10, 0.2, 40],
  "claude-fable-5-1": [10, 12.5, 0.25, 50],
  "claude-fable-5": [10, 12.5, 1, 50],
  "claude-mythos-5-2": [8, 10, 0.2, 40],
  "claude-mythos-5-1": [10, 12.5, 0.25, 50],
  "claude-mythos-5": [10, 12.5, 1, 50],
  "claude-opus-5-6": [4, 5, 0.2, 20],
  "claude-opus-5-5": [4, 5, 0.2, 20],
  "claude-opus-5": [5, 6.25, 0.5, 25],
  "claude-opus-4-8": [5, 6.25, 0.5, 25],
  "claude-opus-4-7": [5, 6.25, 0.5, 25],
  "claude-opus-4-6": [5, 6.25, 0.5, 25],
  "claude-opus-4-5": [5, 6.25, 0.5, 25],
  "claude-opus-4-1": [15, 18.75, 1.5, 75],
  "claude-opus-4": [15, 18.75, 1.5, 75],
  "claude-sonnet-5-6": [2, 2.5, 0.1, 10],
  "claude-sonnet-5-5": [2, 2.5, 0.1, 10],
  "claude-sonnet-5": [2, 2.5, 0.2, 10],
  "claude-sonnet-4-6": [3, 3.75, 0.3, 15],
  "claude-sonnet-4-5": [3, 3.75, 0.3, 15],
  "claude-sonnet-4": [3, 3.75, 0.3, 15],
  // Prompts over 100,000 tokens cost five times this; the report is totalled
  // per model so those requests can't be told apart (see LONG_CONTEXT_MODELS).
  "claude-haiku-5-5": [0.1, 0.125, 0.01, 0.5],
  "claude-haiku-4-5": [1, 1.25, 0.1, 5],
};
// Models whose price jumps for very long prompts, so the estimate is a minimum.
export const LONG_CONTEXT_MODELS = ["claude-haiku-5-5"];

// A dated id (claude-sonnet-5-5-20261001) prices as its undated model.
export function priceForModel(model) {
  const id = String(model || "").trim().toLowerCase().replace(/-\d{8}$/, "");
  const p = Object.hasOwn(PRICES, id) ? PRICES[id] : null;
  return p ? { input: p[0], cacheWrite: p[1], cacheRead: p[2], output: p[3] } : null;
}

/** Estimated dollars for one report row, or null when the model isn't priced. */
export function estimateCost(row) {
  const price = priceForModel(row.model);
  if (!price) return null;
  const n = k => Number(row[k]) || 0;
  return (n("input_tokens") * price.input
    + n("cache_read_tokens") * price.cacheRead
    + n("cache_write_tokens") * price.cacheWrite
    + n("output_tokens") * price.output) / 1e6;
}

/**
 * Groups report rows by one field ("app", "feature", "model", "user_id" or
 * "key_source") and totals each group. `unpriced` counts calls whose model has
 * no price, so their cost is missing from `cost`.
 */
export function groupUsage(rows, field) {
  const groups = new Map();
  for (const row of rows || []) {
    const key = row[field] ?? "unknown";
    const g = groups.get(key) || { key, calls: 0, tokens: 0, cost: 0, unpriced: 0 };
    const cost = estimateCost(row);
    const calls = Number(row.calls) || 0;
    g.calls += calls;
    g.tokens += ["input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens"].reduce((s, k) => s + (Number(row[k]) || 0), 0);
    if (cost == null) g.unpriced += calls; else g.cost += cost;
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.cost - a.cost || b.tokens - a.tokens);
}

export function formatCost(value) {
  if (value > 0 && value < 0.01) return "<$0.01";
  return `$${value.toFixed(2)}`;
}
