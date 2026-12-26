// RunStageList — the Run diagram as a readable list, for phones.
// The diagram shrinks until its cards cannot be read on a narrow screen, so below the phone
// breakpoint Run shows the same stages, in flow order, one row each with the live numbers the
// cards show. Tapping a row opens the same inspector a card click does.
import { useMemo } from "react";
import { FONT, SANS } from "../shared/tokens.js";
import { useTheme } from "../shared/ThemeContext.jsx";

const STAGE_TYPES = new Set(["source", "queue", "activity", "sink", "container"]);

/** Stages in flow order (left to right, then top to bottom), without section boxes or cards. */
export function stageListNodes(nodes) {
  return (nodes || [])
    .filter(n => n && STAGE_TYPES.has(n.type) && !n.virtual)
    .slice()
    .sort((a, b) => (a.x ?? 0) - (b.x ?? 0) || (a.y ?? 0) - (b.y ?? 0));
}

/** The one line of live numbers for a stage, or null before the run has started. */
export function stageSummary(node) {
  const live = node.liveData;
  if (!live) return null;
  if (node.type === "queue") {
    const depth = live.depth ?? 0;
    return { text: live.capacity ? `${depth} waiting of ${live.capacity}` : `${depth} waiting`, active: depth > 0 };
  }
  if (node.type === "activity") {
    if (live.isDelay) return { text: `${live.busyCount ?? 0} held`, active: (live.busyCount ?? 0) > 0 };
    const busy = live.busyCount ?? live.activityBusyCount ?? 0;
    if (live.capacity != null) return { text: `${busy} busy, ${live.idleCount ?? Math.max(0, live.capacity - busy)} idle`, active: busy > 0 };
    return { text: `${busy} busy`, active: busy > 0 };
  }
  if (node.type === "source") return { text: `${live.arrived ?? 0} arrived`, active: false };
  if (node.type === "sink") {
    const lost = (live.reneged ?? 0) + (live.balked ?? 0);
    return { text: lost > 0 ? `${live.served ?? 0} served, ${lost} left` : `${live.served ?? 0} served`, active: false };
  }
  if (node.type === "container") {
    const level = Number(live.level ?? 0);
    return { text: live.capacity != null ? `${level} of ${live.capacity}` : `level ${level}`, active: level > 0 };
  }
  return null;
}

/**
 * @param {{ nodes: any[], sections?: {id: string, name?: string}[], selectedLabel?: string|null, onSelect: (node: any) => void }} props
 */
export function RunStageList({ nodes, sections = [], selectedLabel = null, onSelect }) {
  const { C } = useTheme();
  const colors = { source: C.green, queue: C.cEvent, activity: C.purple, sink: C.red, container: C.amber };
  const stages = useMemo(() => stageListNodes(nodes), [nodes]);
  const sectionName = useMemo(() => new Map((sections || []).map(s => [s.id, s.name || s.id])), [sections]);

  return (
    <ol aria-label="Run stages" style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
      {stages.map(node => {
        const color = colors[node.type] || C.accent;
        const summary = stageSummary(node);
        const selected = selectedLabel != null && selectedLabel === node.label;
        const section = node.sectionId ? sectionName.get(node.sectionId) : null;
        return (
          <li key={node.id}>
            <button
              type="button"
              data-tap=""
              aria-pressed={selected}
              onClick={() => onSelect(node)}
              style={{
                width: "100%", display: "flex", alignItems: "center", gap: 10, textAlign: "left",
                background: C.panel, border: `1px solid ${selected ? C.accent : C.border}`,
                borderLeft: `4px solid ${color}`, borderRadius: 6, padding: "10px 12px",
                color: C.text, cursor: "pointer", fontFamily: SANS,
              }}
            >
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ color, fontSize: 9, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase" }}>
                  {node.type}{section ? ` · ${section}` : ""}
                </span>
                <span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.3, overflowWrap: "anywhere" }}>{node.label}</span>
              </span>
              {summary && (
                <span style={{
                  flexShrink: 0, fontFamily: FONT, fontSize: 12, fontWeight: 700,
                  color: summary.active ? C.amber : C.muted, textAlign: "right",
                }}>
                  {summary.text}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
