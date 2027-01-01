// A side panel docked beside a canvas: it takes its width from the row
// instead of floating over the page, slides open and closed by animating
// that width, and has a resize handle on its left edge. Used by the Draw
// inspector and the Run inspector so the two behave the same way.
//
// `overlay` is for narrow screens, where docking would squeeze the canvas
// to nothing: the panel then sits over the canvas's right edge, inside the
// row (the row must be `position: relative`), never over the page header.
//
// `bottomSheet` is for details on a phone: the panel slides up from the bottom and covers about
// two thirds of the screen, leaving the top of the diagram visible. It must have its own close button.
//
// `fullScreen` is for chat-style panels on a phone: the panel covers the
// whole screen like a sheet, so its text box and buttons are all reachable.
// The panel must give the user a way to close it.
import { useState } from "react";
import { useTheme } from "./ThemeContext.jsx";
import { ResizeHandle } from "./ResizeHandle.jsx";

/**
 * @param {{
 *   open: boolean,
 *   size: { width: number, setWidth: Function, reset: () => void, min: number, max: number },
 *   resizeLabel: string,
 *   overlay?: boolean,
 *   fullScreen?: boolean,
 *   bottomSheet?: boolean,
 *   sheetLabel?: string,
 *   children: import("react").ReactNode,
 * }} props
 */
export function DockedSidePanel({ open, size, resizeLabel, overlay = false, fullScreen = false, bottomSheet = false, sheetLabel, scrollInside = false, children }) {
  const { C } = useTheme();
  const [dragging, setDragging] = useState(false);

  if (bottomSheet) {
    if (!open) return null;
    return (
      <div role="dialog" aria-label={sheetLabel || resizeLabel} style={{
        position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 1000,
        height: "68vh",
        background: C.panel,
        borderTop: `1px solid ${C.border}`,
        borderRadius: "12px 12px 0 0",
        boxShadow: "0 -6px 24px rgba(0,0,0,0.25)",
        display: "flex", flexDirection: "column",
        overflow: "hidden",
      }}>
        {children}
      </div>
    );
  }

  if (fullScreen) {
    if (!open) return null;
    return (
      <div role="dialog" aria-label={resizeLabel} style={{
        position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000,
        background: C.panel,
        display: "flex", flexDirection: "column",
        overflow: "hidden",
      }}>
        {children}
      </div>
    );
  }

  if (overlay) {
    if (!open) return null;
    return (
      <div style={{
        position: "absolute", top: 0, right: 0, bottom: 0, zIndex: 5,
        width: `min(${size.width}px, 100%)`,
        borderLeft: `1px solid ${C.border}`,
        background: C.panel,
        display: "flex", flexDirection: "column",
      }}>
        {children}
      </div>
    );
  }

  return (
    <div style={{
      flexShrink: 0,
      position: "relative",
      width: open ? size.width : 0,
      transition: dragging ? "none" : "width 220ms cubic-bezier(0.4,0,0.2,1)",
      overflow: "hidden",
    }}>
      {open && (
        <div style={{ position: "absolute", left: 4, top: 0, bottom: 0 }}>
          <ResizeHandle {...size} label={resizeLabel} onDragChange={setDragging} />
        </div>
      )}
      {/* Fixed inner width prevents content reflow during the slide animation */}
      {/* scrollInside: take the height of the row instead of adding to it, so a long
          panel scrolls on its own and never carries the canvas beside it out of view. */}
      <div style={{ width: size.width, borderLeft: `1px solid ${C.border}`, height: "100%", display: "flex", flexDirection: "column",
        ...(scrollInside ? { position: "absolute", top: 0, bottom: 0, left: 0, height: "auto" } : {}) }}>
        {children}
      </div>
    </div>
  );
}
