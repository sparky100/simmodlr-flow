// ui/AiUsagePanel.jsx — AI usage of Flow, Loop and Lens (they share one proxy),
// for the Admin "Usage" tab. Cost is an estimate from list prices.
import { useEffect, useState } from "react";
import { SH, InfoBox } from "./shared/components.jsx";
import { useTheme } from "./shared/ThemeContext.jsx";
import { fetchLlmUsageReport } from "../db/models.js";
import { groupUsage, formatCost, LONG_CONTEXT_MODELS } from "../llm/usageCost.js";

const DAY_CHOICES = [7, 30, 90];
const APP_NAMES = { flow: "Flow", loop: "Loop", lens: "Lens", unknown: "Unknown app" };
const KEY_NAMES = { platform: "Platform key (you pay)", own: "User's own key", unknown: "Not recorded (either key)" };

export function AiUsagePanel({ users = [] }) {
  const { C, FONT } = useTheme();
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let live = true;
    setRows(null); setError(null);
    fetchLlmUsageReport(days)
      .then(r => { if (live) setRows(r); })
      .catch(e => { if (live) setError(e.message || "Couldn't load AI usage."); });
    return () => { live = false; };
  }, [days]);

  const emailOf = Object.fromEntries(users.map(u => [u.id, u.email]));
  const labelFor = {
    app: k => APP_NAMES[k] || k,
    key_source: k => KEY_NAMES[k] || k,
    user_id: k => emailOf[k] || (k === "unknown" ? "Unknown user" : `${String(k).slice(0, 8)}…`),
  };
  const all = rows ? groupUsage(rows, "app") : [];
  const total = all.reduce((t, g) => ({ calls: t.calls + g.calls, tokens: t.tokens + g.tokens, cost: t.cost + g.cost, unpriced: t.unpriced + g.unpriced }),
    { calls: 0, tokens: 0, cost: 0, unpriced: 0 });
  const unknownCalls = rows ? rows.filter(r => r.key_source === "unknown").reduce((n, r) => n + (Number(r.calls) || 0), 0) : 0;
  const platform = rows ? groupUsage(rows.filter(r => r.key_source === "platform"), "app").reduce((s, g) => s + g.cost, 0) : 0;

  const th = { textAlign: "left", padding: "6px 10px", color: C.muted, fontWeight: 700, fontSize: 10, letterSpacing: 0.5, textTransform: "uppercase", fontFamily: FONT };
  const td = { padding: "6px 10px", fontSize: 11, color: C.text, fontFamily: FONT };
  const table = (title, field) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }} key={field}>
      <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, fontFamily: FONT, letterSpacing: 1, textTransform: "uppercase" }}>{title}</div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr style={{ borderBottom: `1px solid ${C.border}` }}>
            {["Name", "Requests", "Tokens", "Estimated cost"].map(h => <th key={h} scope="col" style={th}>{h}</th>)}
          </tr></thead>
          <tbody>
            {groupUsage(rows, field).slice(0, 25).map(g => (
              <tr key={g.key} style={{ borderBottom: `1px solid ${C.border}` }}>
                <td style={td}>{(labelFor[field] || (k => k))(g.key)}</td>
                <td style={td}>{g.calls.toLocaleString()}</td>
                <td style={td}>{g.tokens.toLocaleString()}</td>
                <td style={td}>{formatCost(g.cost)}{g.unpriced ? ` (+${g.unpriced} not priced)` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }} data-testid="ai-usage-panel">
      <SH label="AI usage (Flow, Loop and Lens)" color={C.accent} />
      <div style={{ display: "flex", gap: 8, alignItems: "center", fontFamily: FONT, fontSize: 11, color: C.muted }}>
        Last
        {DAY_CHOICES.map(d => (
          <button key={d} type="button" onClick={() => setDays(d)} aria-pressed={days === d}
            style={{ padding: "3px 10px", borderRadius: 6, border: `1px solid ${days === d ? C.accent : C.border}`, background: "transparent", color: days === d ? C.accent : C.muted, cursor: "pointer", fontFamily: FONT, fontSize: 11 }}>
            {d} days
          </button>
        ))}
      </div>
      {error && <InfoBox color={C.red}>{error}</InfoBox>}
      {!error && !rows && <div style={{ fontSize: 12, color: C.muted, fontFamily: FONT }}>Loading AI usage…</div>}
      {rows && rows.length === 0 && (
        <div style={{ fontSize: 12, color: C.muted, fontFamily: FONT, fontStyle: "italic" }}>No AI requests recorded in the last {days} days.</div>
      )}
      {rows && rows.length > 0 && (<>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, fontFamily: FONT }}>
          {[["Requests", total.calls.toLocaleString()], ["Tokens", total.tokens.toLocaleString()],
            ["Estimated cost", formatCost(total.cost)], ["Estimated cost on your key", formatCost(platform) + (unknownCalls ? "+" : "")]].map(([label, value]) => (
            <div key={label} style={{ padding: 12, border: `1px solid ${C.border}`, borderRadius: 8, minWidth: 130 }}>
              <div style={{ fontSize: 9, color: C.muted, letterSpacing: 1, textTransform: "uppercase" }}>{label}</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: C.text }}>{value}</div>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 11, color: C.muted, fontFamily: FONT }}>
          Costs are estimates from list prices per model family, not an invoice. {total.unpriced ? `${total.unpriced} requests used a model with no price and are counted but not costed. ` : ""}{unknownCalls ? `${unknownCalls} requests don't say which key paid (made since saved keys went live), so they are not in "on your key". ` : ""}{rows.some(r => LONG_CONTEXT_MODELS.includes(r.model)) ? "Haiku 5.5 costs five times more for prompts over 100,000 tokens, so its figure is a minimum. " : ""}Token counts only; no prompts or replies are stored.
        </div>
        {table("By app", "app")}
        {table("By feature", "feature")}
        {table("By model", "model")}
        {table("By key", "key_source")}
        {table("By person", "user_id")}
      </>)}
    </div>
  );
}
