// ui/PhoneModelNav.jsx — Moving around an open model on a phone.
// Four equal tabs that always fit, and in Design one button that names the open
// section and lists the others in a sheet. Access and Versions are in the
// header's ••• menu.
import { useCallback, useRef, useState } from "react";
import { useTheme } from "./shared/ThemeContext.jsx";
import { ResponsivePanel } from "./shared/ResponsivePanel.jsx";
import { PhoneMenuItem } from "./PhoneModelHeader.jsx";
import { DEFINE_TAB_IDS, IconDescribe, IconDraw, IconHealth, SUB_ICONS } from "./modelTabIcons.jsx";

const IN_HEADER_MENU = ["access", "versions"];
const iconFor = id => (id === "visual" ? <IconDraw /> : id === "ai" ? <IconDescribe /> : id === "validate" ? <IconHealth /> : SUB_ICONS[id]);

function IssueCount({ counts }) {
  const { C } = useTheme();
  const errors = counts?.errors || 0;
  const n = errors || counts?.warnings || 0;
  if (!n) return null;
  const color = errors ? C.red : C.amber;
  return (
    <span aria-label={`${n} ${errors ? "error" : "warning"}${n === 1 ? "" : "s"}`}
      style={{ background: `${color}22`, border: `1px solid ${color}66`, borderRadius: 10, color, fontSize: 10, fontWeight: 700, padding: "0 5px", lineHeight: 1.5 }}>
      {n}
    </span>
  );
}

export function PhoneModelNav({ tab, setTab, DISPLAY_MODES, activeMode, visibleSelectableTabs, tabIssueCounts }) {
  const { C, FONT } = useTheme();
  const [open, setOpen] = useState(false);
  const anchorRef = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  const modes = DISPLAY_MODES.filter(m => !IN_HEADER_MENU.includes(m.id));
  const current = visibleSelectableTabs.find(t => t.id === tab);
  const inDefine = DEFINE_TAB_IDS.includes(tab);
  const define = visibleSelectableTabs.filter(t => DEFINE_TAB_IDS.includes(t.id));
  const others = visibleSelectableTabs.filter(t => !DEFINE_TAB_IDS.includes(t.id));

  const item = t => (
    <PhoneMenuItem key={t.id} active={t.id === tab} onClick={() => { close(); setTab(t.id); }}>
      {iconFor(t.id)}
      <span style={{ flex: 1 }}>{t.label}</span>
      <IssueCount counts={tabIssueCounts[t.id]} />
    </PhoneMenuItem>
  );

  return (
    <>
      <nav aria-label="Mobile model workflow" style={{ display: "grid", gridTemplateColumns: `repeat(${modes.length}, 1fr)`, borderBottom: `1px solid ${C.border}`, background: C.surface, flexShrink: 0 }}>
        {modes.map(mode => {
          const selected = activeMode.id === mode.id;
          return (
            <button key={mode.id} type="button" data-tap="" aria-pressed={selected} onClick={() => setTab(mode.primaryTab)}
              style={{
                background: "none", border: "none", borderBottom: `2px solid ${selected ? C.accent : "transparent"}`,
                color: selected ? C.accent : C.muted, cursor: "pointer", fontFamily: FONT, fontSize: 12,
                fontWeight: selected ? 700 : 500, padding: "0 2px", whiteSpace: "nowrap",
              }}>
              {mode.label}
            </button>
          );
        })}
      </nav>
      {activeMode.id === "design" && current && (
        <div ref={anchorRef} style={{ borderBottom: `1px solid ${C.border}`, background: C.bg, flexShrink: 0 }}>
          <button type="button" data-tap="" aria-haspopup="dialog" aria-expanded={open} aria-label={`Design section: ${current.label}. Change section`}
            onClick={() => setOpen(true)}
            style={{
              display: "flex", alignItems: "center", gap: 8, width: "100%", background: "none", border: "none",
              color: C.text, cursor: "pointer", fontFamily: FONT, fontSize: 13, fontWeight: 700, padding: "0 14px", textAlign: "left",
            }}>
            {iconFor(tab)}
            <span style={{ flex: 1 }}>{inDefine && <span style={{ color: C.muted, fontWeight: 500 }}>Define › </span>}{current.label}</span>
            <IssueCount counts={tabIssueCounts.validate} />
            <span aria-hidden="true" style={{ color: C.muted }}>▾</span>
          </button>
          <ResponsivePanel open={open} onClose={close} anchorRef={anchorRef} title="Design" width={300} align="start" testId="phone-section-switcher">
            <div>{others.map(item)}</div>
            {define.length > 0 && (
              <div>
                <div style={{ color: C.muted, fontFamily: FONT, fontSize: 10, fontWeight: 700, letterSpacing: 1.2, padding: "4px 10px" }}>DEFINE</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr" }}>{define.map(item)}</div>
              </div>
            )}
          </ResponsivePanel>
        </div>
      )}
    </>
  );
}
