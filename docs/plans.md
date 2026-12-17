# Checked build plans

Experimental, unverified in Onshape. Use in a small Part Studio with the whole tree visible,
after the owner approves the document and tab. Each profile anchors to the Origin. A block
uses its lower left corner, a cylinder or tube its center. Separate solids on the same plane
can overlap. Use the low-level tools for other placements.

```js
const G = window.GhostDraft;
const plan = {
  tab: 'Agent sandbox',
  items: [
    { kind: 'tube', name: 'Hub', plane: 'Top', at: [-190, 90], diameter: 20, bore: 10, depth: 10 }
  ]
};
G.previewPlan(plan); // pure, inspect both steps and expected volumes first
```

Use positive numeric millimeters. A cylinder omits bore. A block takes width and height
instead of diameter and bore. All require name, plane, at and depth. Choose at in a clear
area of the viewport in CSS pixels relative to its center. A named view can change the zoom.
Preview validates input and arithmetic only. It cannot see interference, zoom or missed picks.

```js
const runId = 'hub-20261217-01'; // choose and record a fresh ID before submitting
window.build = G.runPlan(plan, { runId }); // start once
G.planStatus();                 // poll while running
// G.stopPlan();                // stop after the current action
await window.build;             // inspect completed, trace, before, after, failed, last and reason
```

### Recovering a result after a timeout

Call `GhostDraft.planReport('hub-20261217-01')` in the same page without injecting again.
The report is a copy. Reading it never presses a control. The last five finished reports
and the active run are available. Run IDs may contain 1-96 letters, digits, underscores or
hyphens. A repeated ID is refused even for a different plan or an evicted report.

- `running` means the action can still change the document. Poll or request a stop.
- `completed` means the original checks passed. Compare with the current tree before further work.
- `stopped` includes failures. Check the last action, any incomplete sketch and the before/after
  snapshots. A missing final snapshot can mean the active tab changed or the page reader failed.
- `unknown` or `expired` gives no evidence about what was built. Inspect the document manually.

Reloading the page or replacing the bundle clears the history and duplicate protection.
A different ID can still submit the same plan. Never retry automatically. Without a supplied
ID, use `planReport()` for the latest accepted run. Input validation failures create no record.

Keep the document and tab active. Avoid concurrent manual edits and low-level calls. The
runner checks the tab name between actions. It cannot interrupt a press sequence already
in flight or identify a different document by tab name alone. Stop leaves accepted changes
and may leave a sketch open. Inspect the tree and dialog before any recovery. Never replay
a partial build automatically. A trace entry records the underlying action's own result.
The top-level result includes the additional checks. The runner requires a fully defined sketch,
an unambiguous new row, a clean named feature and volume within 0.01% in cubic millimeters.
Matching volume alone cannot prove position, orientation or design intent.

Four blocks generate 28 action calls inside the page in the offline test. One plan submission
can replace 28 separate agent dispatches, plus any result collection or polling. The existing
JavaScript interface also allows hand-written batching. This does not accelerate Onshape's
own regeneration or imply a 28x reduction in elapsed time.

## Tree checkpoints

Use `G.readTree()` for feature rows, completeness, counts and part names from one scan.
Each call reads the current DOM. A plan refreshes this view after edits, renames and
measurement, then checks previously completed features for new warnings or errors.
The synthetic cylinder test dropped from 77 full list scans to 35. This measures DOM
queries only. Live regeneration and rendering time remain unmeasured.

## Recovering after a tab change

Keep the approved Part Studio active for the whole run. The plan remembers its tab
element. The modelling actions it uses check the active tab before input and recheck
uniqueness after timed waits. A tab redraw that replaces the element can stop a run
even if the label stays the same. Tab creation, tab renaming and low-level helpers
used outside these actions do not have this protection.

If `last.tabLost` is true or the report says the tab was wrong or ambiguous,
the runner omits the final snapshot. An input may already have reached Onshape.
Return to the approved tab, inspect its open dialog and compare a fresh snapshot
with the report before deciding what remains. Do not replay the plan blindly.
