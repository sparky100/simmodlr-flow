// Estimated cost and grouping for the Admin "AI usage" report.
//
// The cost is an ESTIMATE: list prices per million tokens by model family,
// entered here by hand (they can drift from what Anthropic invoices, and
// discounts or an unlisted model are not reflected). Models that match no
// family are counted but not priced, and the screen says so.

// [input, output] US dollars per million tokens.
const FAMILY_PRICES = [
  [/^claude-opus-/i, [5, 25]],
  [/^claude-sonnet-/i, [3, 15]],
  [/^claude-haiku-/i, [1, 5]],
];
const CACHE_READ_FACTOR = 0.1;   // of the input price
const CACHE_WRITE_FACTOR = 1.25; // of the input price

export function priceForModel(model) {
  const hit = FAMILY_PRICES.find(([re]) => re.test(String(model || "")));
  return hit ? { input: hit[1][0], output: hit[1][1] } : null;
}

/** Estimated dollars for one report row, or null when the model isn't priced. */
export function estimateCost(row) {
  const price = priceForModel(row.model);
  if (!price) return null;
  const n = k => Number(row[k]) || 0;
  return (n("input_tokens") * price.input
    + n("cache_read_tokens") * price.input * CACHE_READ_FACTOR
    + n("cache_write_tokens") * price.input * CACHE_WRITE_FACTOR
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
