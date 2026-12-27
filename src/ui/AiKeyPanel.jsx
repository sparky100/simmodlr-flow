// ui/AiKeyPanel.jsx — "Your AI key" in Settings > AI. One key serves Flow, Loop and Lens.
import { useState, useEffect, useCallback } from "react";
import { Btn, SH, InfoBox } from "./shared/components.jsx";
import { useTheme } from "./shared/ThemeContext.jsx";
import { fetchUserAiKeyStatus, saveUserAiKey, removeUserAiKey, fetchAiPolicyStatus, describeAiPolicy } from "../llm/userKey.js";

export default function AiKeyPanel() {
  const { C, FONT } = useTheme();
  const [status, setStatus] = useState(null); // null while loading
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null); // { kind: "ok" | "error", text }

  const [policy, setPolicy] = useState(""); // plain sentence about trial / own-key rules
  const refresh = useCallback(async () => {
    setStatus(await fetchUserAiKeyStatus());
    setPolicy(describeAiPolicy(await fetchAiPolicyStatus()));
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const save = async () => {
    setBusy(true); setMessage(null);
    const result = await saveUserAiKey(draft);
    setBusy(false);
    if (result.ok) { setDraft(""); setMessage({ kind: "ok", text: "Key saved." }); refresh(); }
    else setMessage({ kind: "error", text: result.message });
  };
  const remove = async () => {
    setBusy(true); setMessage(null);
    const result = await removeUserAiKey();
    setBusy(false);
    if (result.ok) { setMessage({ kind: "ok", text: "Key removed." }); refresh(); }
    else setMessage({ kind: "error", text: result.message });
  };

  const text = { fontSize: 11, color: C.muted, fontFamily: FONT, lineHeight: 1.5 };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }} data-testid="ai-key-panel">
      <SH label="Your AI key" color={C.accent} />
      <div style={text}>
        Help is always free. For design and analysis AI you can use your own Anthropic key.
        One key works in Flow, Loop and Lens. It is stored encrypted and never shown again.
      </div>
      {policy && <div style={{ ...text, color: C.text }} data-testid="ai-policy-line">{policy}</div>}
      {status === null && <div style={text}>Checking…</div>}
      {status?.set && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ ...text, color: C.text }}>Key set, ends {status.last4}</span>
          <Btn onClick={remove} disabled={busy}>Remove key</Btn>
        </div>
      )}
      {status && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            type="password" autoComplete="off" spellCheck={false}
            aria-label="Anthropic key" placeholder="sk-ant-…"
            value={draft} onChange={e => setDraft(e.target.value)}
            style={{ flex: "1 1 220px", minWidth: 0, padding: "6px 8px", fontFamily: FONT, fontSize: 12, background: C.surface, color: C.text, border: `1px solid ${C.border}`, borderRadius: 4 }}
          />
          <Btn variant="primary" onClick={save} disabled={busy || !draft.trim()}>
            {status.set ? "Replace key" : "Save key"}
          </Btn>
        </div>
      )}
      {message && <InfoBox color={message.kind === "ok" ? C.green : C.red}>{message.text}</InfoBox>}
    </div>
  );
}
