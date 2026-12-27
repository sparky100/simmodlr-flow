// ui/AiPolicyPanel.jsx — admin control of who may use AI beyond Help, for
// Flow, Loop and Lens (one policy, one proxy). Help is always free and is not
// affected by anything here. Sits in Admin > Usage next to the AI usage report.
import { useEffect, useState } from "react";
import { Btn, SH, InfoBox } from "./shared/components.jsx";
import { useTheme } from "./shared/ThemeContext.jsx";
import { getPlatformConfig, setPlatformConfig, fetchAiOverrides, saveAiOverride } from "../db/models.js";

export const POLICY_MODES = [
  { id: "free", label: "Free for everyone", hint: "Everyone uses the platform key, as today." },
  { id: "taster", label: "Free trial, then own key", hint: "A limited free trial; after that people add their own Anthropic key." },
  { id: "key_required", label: "Own key required", hint: "Nobody uses the platform key for AI (Help stays free)." },
];
const PERSON_MODES = [
  { id: "", label: "Follow the default" },
  { id: "free", label: "Free (always)" },
  { id: "key_required", label: "Own key required" },
  { id: "blocked", label: "Blocked (no AI)" },
];
const DAY = 86_400_000;
const dateInput = iso => (iso ? new Date(iso).toISOString().slice(0, 10) : "");

export function AiPolicyPanel({ userId, users = [] }) {
  const { C, FONT } = useTheme();
  const [policy, setPolicy] = useState(null);
  const [overrides, setOverrides] = useState([]);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [person, setPerson] = useState({ email: "", mode: "", extraRequests: 0, extraDays: 0 });

  useEffect(() => {
    let live = true;
    Promise.all([getPlatformConfig("ai_policy"), fetchAiOverrides()])
      .then(([cfg, ov]) => {
        if (!live) return;
        setPolicy({ mode: cfg?.mode || "free", tasterRequests: cfg?.tasterRequests ?? 15, tasterDays: cfg?.tasterDays ?? 30, enforceFrom: cfg?.enforceFrom || null });
        setOverrides(ov);
      })
      .catch(e => live && setMsg({ kind: "error", text: e.message || "Couldn't load the AI access settings." }));
    return () => { live = false; };
  }, []);

  const emailOf = Object.fromEntries(users.map(u => [u.id, u.email]));
  const text = { fontSize: 11, color: C.muted, fontFamily: FONT, lineHeight: 1.5 };
  const input = { padding: "5px 8px", fontFamily: FONT, fontSize: 12, background: C.surface, color: C.text, border: `1px solid ${C.border}`, borderRadius: 4 };

  const choose = id => {
    // Switching to a limit starts a 14-day notice by default, so current users aren't cut off without warning.
    const enforceFrom = id === "free" ? null : (policy.enforceFrom || new Date(Date.now() + 14 * DAY).toISOString());
    setPolicy({ ...policy, mode: id, enforceFrom });
  };
  const run = async (fn, ok) => {
    setBusy(true); setMsg(null);
    try { await fn(); setMsg({ kind: "ok", text: ok }); } catch (e) { setMsg({ kind: "error", text: e.message || "Couldn't save." }); }
    setBusy(false);
  };
  const savePolicy = () => run(() => setPlatformConfig("ai_policy", {
    mode: policy.mode, tasterRequests: Number(policy.tasterRequests) || 0, tasterDays: Number(policy.tasterDays) || 0, enforceFrom: policy.enforceFrom,
  }, userId), "Saved. It applies to Flow, Loop and Lens.");

  const target = users.find(u => (u.email || "").toLowerCase() === person.email.trim().toLowerCase());
  const savePerson = () => run(async () => {
    await saveAiOverride(target.id, { mode: person.mode || null, extraRequests: Number(person.extraRequests) || 0, extraDays: Number(person.extraDays) || 0 }, userId);
    setOverrides(await fetchAiOverrides());
  }, "Saved for that person.");
  const removePerson = id => run(async () => {
    await saveAiOverride(id, { mode: null, extraRequests: 0, extraDays: 0 }, userId);
    setOverrides(await fetchAiOverrides());
  }, "Back to the default for that person.");

  if (!policy) return msg ? <InfoBox color={C.red}>{msg.text}</InfoBox> : <div style={text}>Loading AI access settings…</div>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }} data-testid="ai-policy-panel">
      <SH label="AI access (Flow, Loop and Lens)" color={C.accent} />
      <div style={text}>Help is always free and never counted. This decides who can use the platform key for everything else. A saved own key always works, unless someone is blocked.</div>
      {POLICY_MODES.map(m => (
        <label key={m.id} style={{ display: "flex", gap: 8, alignItems: "flex-start", fontFamily: FONT, fontSize: 12, color: C.text, cursor: "pointer" }}>
          <input type="radio" name="ai-policy-mode" checked={policy.mode === m.id} onChange={() => choose(m.id)} style={{ marginTop: 3 }} />
          <span>{m.label}<span style={{ display: "block", ...text }}>{m.hint}</span></span>
        </label>
      ))}
      {policy.mode === "taster" && (
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", ...text }}>
          <label>Requests <input aria-label="Trial requests" type="number" min={0} style={{ ...input, width: 70 }} value={policy.tasterRequests} onChange={e => setPolicy({ ...policy, tasterRequests: e.target.value })} /></label>
          <label>or days, whichever comes first <input aria-label="Trial days" type="number" min={0} style={{ ...input, width: 70 }} value={policy.tasterDays} onChange={e => setPolicy({ ...policy, tasterDays: e.target.value })} /></label>
        </div>
      )}
      {policy.mode !== "free" && (
        <label style={{ ...text, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          Starts on
          <input aria-label="Starts on" type="date" style={input} value={dateInput(policy.enforceFrom)}
            onChange={e => setPolicy({ ...policy, enforceFrom: e.target.value ? new Date(e.target.value + "T00:00:00Z").toISOString() : null })} />
          <span>Until then everyone is treated as free, and people see a notice in Settings.</span>
        </label>
      )}
      <div><Btn variant="primary" onClick={savePolicy} disabled={busy}>Save default</Btn></div>

      <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, fontFamily: FONT, letterSpacing: 1, textTransform: "uppercase" }}>For one person</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input aria-label="Person's email" list="ai-policy-users" placeholder="email" style={{ ...input, flex: "1 1 200px" }} value={person.email} onChange={e => setPerson({ ...person, email: e.target.value })} />
        <datalist id="ai-policy-users">{users.slice(0, 200).map(u => <option key={u.id} value={u.email} />)}</datalist>
        <select aria-label="Their access" style={input} value={person.mode} onChange={e => setPerson({ ...person, mode: e.target.value })}>
          {PERSON_MODES.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
        <label style={text}>+requests <input aria-label="Extra requests" type="number" min={0} style={{ ...input, width: 64 }} value={person.extraRequests} onChange={e => setPerson({ ...person, extraRequests: e.target.value })} /></label>
        <label style={text}>+days <input aria-label="Extra days" type="number" min={0} style={{ ...input, width: 64 }} value={person.extraDays} onChange={e => setPerson({ ...person, extraDays: e.target.value })} /></label>
        <Btn onClick={savePerson} disabled={busy || !target}>Save for this person</Btn>
      </div>
      {person.email && !target && <div style={text}>No user with that email.</div>}
      {overrides.length === 0 ? <div style={{ ...text, fontStyle: "italic" }}>Everyone follows the default.</div> : (
        <table style={{ borderCollapse: "collapse", fontFamily: FONT, fontSize: 11 }}>
          <tbody>
            {overrides.map(o => (
              <tr key={o.userId} style={{ borderBottom: `1px solid ${C.border}` }}>
                <td style={{ padding: "5px 10px", color: C.text }}>{emailOf[o.userId] || o.userId}</td>
                <td style={{ padding: "5px 10px", color: C.text }}>{PERSON_MODES.find(m => m.id === (o.mode || ""))?.label}</td>
                <td style={{ padding: "5px 10px", color: C.muted }}>{o.extraRequests || o.extraDays ? `+${o.extraRequests} requests, +${o.extraDays} days` : ""}</td>
                <td style={{ padding: "5px 10px" }}><Btn small onClick={() => removePerson(o.userId)} disabled={busy}>Remove</Btn></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {msg && <InfoBox color={msg.kind === "ok" ? C.green : C.red}>{msg.text}</InfoBox>}
    </div>
  );
}
