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
window.build = G.runPlan(plan); // start once
G.planStatus();                 // poll while running
// G.stopPlan();                // stop after the current action
await window.build;             // inspect completed, trace, before, after, failed, last and reason
```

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
