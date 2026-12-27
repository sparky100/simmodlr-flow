// ui/PhoneModelHeader.jsx — The open model's header on a phone: one row.
// Back, the model's name with its save state underneath, Save when there is
// something to save, and a ••• menu for everything used less often. The app bar
// is not shown while a model is open on a phone (see App.jsx), so Help lives here.
import { useCallback, useRef, useState } from "react";
import { Btn } from "./shared/components.jsx";
import { useTheme } from "./shared/ThemeContext.jsx";
import { ResponsivePanel } from "./shared/ResponsivePanel.jsx";
import { SaveBanner } from "./SaveBanner.jsx";

export function PhoneMenuItem({ children, onClick, disabled = false, active = false, danger = false }) {
  const { C, FONT } = useTheme();
  return (
    <button type="button" data-tap="" onClick={onClick} disabled={disabled} aria-current={active ? "page" : undefined}
      style={{
        display: "flex", alignItems: "center", gap: 10, width: "100%", textAlign: "left",
        background: active ? `${C.accent}22` : "transparent", border: "none", borderRadius: 6,
        color: danger ? C.red : active ? C.accent : C.text, opacity: disabled ? 0.4 : 1,
        fontFamily: FONT, fontSize: 13, fontWeight: active ? 700 : 500, padding: "0 10px",
        cursor: disabled ? "not-allowed" : "pointer",
      }}>
      {children}
    </button>
  );
}

export function PhoneModelHeader({ model, tab, isOwner, canEdit, dirty, visualPending, saving, saved, saveError, discardConfirm, setDiscardConfirm, canUndo, canRedo, onBack, onUndo, onRedo, onSave, onDiscard, onHelpOpen, onOpenAssistant, onOpenTab }) {
  const { C, FONT } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const closeMenu = useCallback(() => { setMenuOpen(false); setDiscardConfirm?.(false); }, [setDiscardConfirm]);
  const pick = action => () => { closeMenu(); action?.(); };

  const pending = canEdit && (dirty || visualPending);
  const status = saving ? "Saving model…" : pending ? "Unsaved changes" : canEdit && saved ? "Saved" : null;
  const place = tab === "access" ? "Access" : tab === "versions" ? "Versions" : null;
  const square = { width: 44, height: 44, padding: 0, justifyContent: "center", background: "none", border: "none", fontSize: 18 };
  const rule = <div style={{ height: 1, background: C.border, margin: "2px 0" }} />;

  return (
    <div style={{ background: C.surface, borderBottom: `1px solid ${C.border}`, flexShrink: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 4, padding: "2px 4px" }}>
        <Btn variant="ghost" ariaLabel="Back" title="Back to the library" onClick={onBack} style={square}>←</Btn>
        <div style={{ flex: "1 1 0", minWidth: 0, fontFamily: FONT }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {model.name}
          </div>
          {(status || place) && (
            <div style={{ fontSize: 10, color: C.muted }}>
              {place}{place && status ? " · " : ""}
              {status && <span role="status" style={{ color: pending ? C.amber : C.muted }}>{status}</span>}
            </div>
          )}
        </div>
        {/* Undo stays in sight once there is something to undo; Redo is in the menu. */}
        {canEdit && canUndo && <Btn variant="ghost" ariaLabel="Undo" title="Undo" onClick={onUndo} style={square}>↩</Btn>}
        {pending && !saveError && (
          <Btn variant="primary" ariaLabel="Save model" onClick={() => { setDiscardConfirm(false); onSave(); }} disabled={saving}>Save</Btn>
        )}
        <div ref={menuRef}>
          <Btn variant="ghost" ariaLabel="More model actions" onClick={() => setMenuOpen(true)} style={square}>•••</Btn>
        </div>
      </div>
      {/* A failed save needs its full message and Retry, so it gets a row of its own. */}
      {saveError && (
        <div style={{ padding: "0 10px 8px" }}>
          <SaveBanner {...{ canEdit, dirty, visualPending, saving, saved, saveError, discardConfirm, setDiscardConfirm, onSave, onDiscard }} />
        </div>
      )}
      <ResponsivePanel open={menuOpen} onClose={closeMenu} anchorRef={menuRef} title={model.name || "Model"} width={280} testId="phone-model-menu">
        {canEdit && <PhoneMenuItem onClick={onRedo} disabled={!canRedo}>↪ Redo</PhoneMenuItem>}
        {pending && (discardConfirm
          ? <PhoneMenuItem danger onClick={pick(onDiscard)}>Confirm discard</PhoneMenuItem>
          : <PhoneMenuItem onClick={() => setDiscardConfirm(true)}>Discard changes…</PhoneMenuItem>)}
        {canEdit && rule}
        {isOwner && <PhoneMenuItem active={tab === "access"} onClick={pick(() => onOpenTab("access"))}>Access ({model.visibility})</PhoneMenuItem>}
        {isOwner && <PhoneMenuItem active={tab === "versions"} onClick={pick(() => onOpenTab("versions"))}>Versions</PhoneMenuItem>}
        {isOwner && rule}
        <PhoneMenuItem onClick={pick(onOpenAssistant)}>Simulation Assistant</PhoneMenuItem>
        {onHelpOpen && <PhoneMenuItem onClick={pick(onHelpOpen)}>Help</PhoneMenuItem>}
      </ResponsivePanel>
    </div>
  );
}
