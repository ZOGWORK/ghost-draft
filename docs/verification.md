# Live verification

An action is **verified** only after it ran in a real Onshape Part Studio and Ghost Draft's own read-back
matched what was asked (AGENTS.md rule 6). Unit tests do not count.

## Page reader

| Function | Status | Date | Onshape build | Evidence |
| --- | --- | --- | --- | --- |
| `tabs()`, `activeTab()` | verified | 2026-12-08 | 1.224.1000707 | Read 12 tabs and the active one in a 161-feature Part Studio |
| `features()` (names, default vs user, hidden) | verified | 2026-12-08 | 1.224.1000707 | Read Origin/Top/Front/Right and the rendered user rows |
| `features()` error / warning flags | **unverified** | | | No feature in error was available; the class pattern is a guess |
| `parts()`, `partCount()` | verified | 2026-12-08 | 1.224.1000707 | 12 of 12 parts, matching "Parts (12)" |
| `featureCount()` | verified | 2026-12-08 | 1.224.1000707 | "Features (161)" |
| `snapshot().complete` | verified | 2026-12-08 | 1.224.1000707 | 28 rows rendered of 161: `complete: false` |
| `tools()`, `findTool()` | verified | 2026-12-08 | 1.224.1000707 | 41 toolbar tools with shortcuts, e.g. "Extrude (shift+e)" |

### What the live run taught us

- **The feature list is virtualized.** Onshape keeps only the rows near the visible area in the page. In a
  161-feature Part Studio only 28 user rows were readable. A small sandbox Part Studio renders every row;
  in a large one, look features up through the list's "Filter by name or type" box.
- **Screenshots are unreliable while Onshape renders.** The browser extension's screenshot often timed out on
  a heavy Part Studio while reading page text and running scripts kept working. Ghost Draft therefore
  verifies by reading the page, not by looking at pixels.
- **Script clicks work.** `element.click()` on the "Insert new tab" button opened Onshape's menu, so
  actions can drive the UI from inside the page without moving the real mouse.

## Modelling actions

None verified yet.
