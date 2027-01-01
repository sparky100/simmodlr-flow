// Shown on the Business view and the problem page when a run stopped at a safety
// limit before reaching its intended end. Those results are partial, so the
// reader is told rather than left to trust them.
import { useTheme } from "./ThemeContext.jsx";

const SANS = "system-ui, -apple-system, 'Segoe UI', sans-serif";

/** True when any replication stopped early (cycle limit, scan limit, or unresolved conditional events). */
export function repsStoppedEarly(reps) {
  return (reps || []).some(p => {
    const r = p?.result;
    return !!(r?.cycleLimitReached || r?.summary?.cycleLimitReached
      || r?.scanLimitReached || r?.summary?.scanLimitReached
      || r?.phaseCTruncated || r?.summary?.phaseCTruncated);
  });
}

export function EarlyStopNotice({ reps }) {
  const { C } = useTheme();
  if (!repsStoppedEarly(reps)) return null;
  const stopped = reps.filter(p => repsStoppedEarly([p])).length;
  return (
    <div role="alert" style={{ background: C.amber + "18", border: `1px solid ${C.amber}44`, borderRadius: 6, padding: 12, fontFamily: SANS }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: C.amber }}>
        {stopped === reps.length ? "This run stopped early, so these results are partial." : `${stopped} of ${reps.length} runs stopped early, so these results are partial.`}
      </div>
      <div style={{ fontSize: 12, color: C.amber, marginTop: 4, lineHeight: 1.5 }}>
        The simulation hit a safety limit before it reached its planned end. Treat the numbers below as incomplete, and tell the model's owner.
      </div>
    </div>
  );
}
