# ADR-028: What the Draw inspector edits and what stays in Define

**Date:** 2027-01-01
**Status:** Accepted (Simon, 2027-01-01)
**Amends:** ADR-010 (Inspector Strategy)

## Context

The Draw inspector was a "deliberate quick-edit subset" of the Define tabs. That rule existed only as a code comment, and it was applied by implementation effort rather than by what the setting is. Add pattern (PR 687) and Smart pattern now set reneging, breakdowns and capacity from Draw, but the inspector showed those values read-only, so changing one number meant leaving Draw, and returning lost the selected card.

## Decision

1. **Simple settings are edited in the Draw inspector.** A simple setting is one value or one distribution on one element: queue capacity, overflow queue, balking probability, reneging patience, a server type's count, and its breakdowns (time between failures, time to repair, scope). They reuse the same building blocks as the Define editors (`DistPicker`) and write the same model fields.
2. **Settings with several parts or a table stay in Define only:** routing and branches, batching, matching, splitting, co-seizing, preemption rules, shift schedules and weekly patterns, named timetables, a balk condition, loop guards and advanced effects. The inspector shows a read-only summary and a jump link.
3. **Shared settings say so.** Server count and breakdowns live on the server type, so the inspector notes when other services use it.
4. **A jump to Define and back keeps the selected card.** The selection is remembered for the tab switch only; an ordinary visit to Draw starts clean.

## Consequences

- Add pattern, Smart pattern and the inspector now agree on which settings are reachable from Draw.
- The Define editors remain the complete view; nothing moved out of them.
- A new setting goes in the inspector if it is one value or one distribution on one element; otherwise it stays in Define with a pointer.
