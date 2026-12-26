// ui/ModelDetailHeader.jsx — Top header bar for an open model
;
import { Tag, Btn } from "./shared/components.jsx";
import { useTheme } from "./shared/ThemeContext.jsx";
import { SaveBanner } from "./SaveBanner.jsx";
import { useViewport } from "./shared/hooks.js";

export function ModelDetailHeader({ model, canEdit, dirty, visualPending, saving, saved, saveError, discardConfirm, setDiscardConfirm, canUndo, canRedo, onBack, onUndo, onRedo, onSave, onDiscard, currentVersion }) {
  const { C, FONT } = useTheme();
  // On a phone the header is one row: back, name, then icon-only undo and redo.
  const { isMobile } = useViewport();
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: isMobile ? 6 : 10, padding: isMobile ? "6px 10px" : "11px 20px",
      borderBottom: `1px solid ${C.border}`, background: C.surface,
      flexShrink: 0, flexWrap: "wrap",
    }}>
      <Btn small variant="ghost" onClick={onBack}>← Back</Btn>
      <div style={{
        flex: isMobile ? "1 1 0" : "1 1 220px", minWidth: 0, fontWeight: 700, fontSize: 14,
        color: C.text, fontFamily: FONT, overflow: "hidden",
        textOverflow: "ellipsis", whiteSpace: "nowrap",
      }}>
        {model.name}
      </div>
      <Tag label={model.visibility} color={model.visibility === "public" ? C.green : C.accent} />
      {currentVersion && !isMobile && (
        <Tag label={`V${currentVersion}`} color={C.purple} />
      )}
      {canEdit && (
        <Btn small variant="ghost" onClick={onUndo} disabled={!canUndo}
          title="Undo the last model edit (Ctrl+Z)" ariaLabel="Undo last model edit"
          style={isMobile ? { minWidth: 44, justifyContent: "center" } : undefined}>
          {isMobile ? "↩" : "↩ Undo"}
        </Btn>
      )}
      {canEdit && (
        <Btn small variant="ghost" onClick={onRedo} disabled={!canRedo}
          title="Redo the last undone model edit (Ctrl+Shift+Z)" ariaLabel="Redo last model edit"
          style={isMobile ? { minWidth: 44, justifyContent: "center" } : undefined}>
          {isMobile ? "↪" : "↪ Redo"}
        </Btn>
      )}
      <SaveBanner {...{ canEdit, dirty, visualPending, saving, saved, saveError, discardConfirm, setDiscardConfirm, onSave, onDiscard }} />
    </div>
  );
}
