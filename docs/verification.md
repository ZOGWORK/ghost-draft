# Live verification

An action is **verified** only after it ran in a real Onshape Part Studio and Ghost Draft's own read-back
matched what was asked (AGENTS.md rule 6). Unit tests do not count.

## Page reader

| Function | Status | Date | Onshape build | Evidence |
| --- | --- | --- | --- | --- |
| `tabs()`, `activeTab()` | verified | 2026-12-08 | 1.224.1000707 | Read 12 tabs and the active one in a 161-feature Part Studio |
| `features()` (names, default vs user, hidden) | verified | 2026-12-08 | 1.224.1000707 | Read Origin/Top/Front/Right and the rendered user rows |
| `features()` type, states and error message | verified | 2026-12-08 | 1.224.1000707 | Icon hrefs give the type (`new-sketch`, `extrude`) and the `underdefined` overlay; a broken Mirror and a broken Sketch read as errors with Onshape's own message |
| `features()` warning flag | **unverified** | | | No feature with a warning was available; `ns-list-item-warning` is a guess |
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

All runs were in the "Agent sandbox" Part Studio of one document, Onshape 1.224.1000707, on 2026-12-08,
driving the page with synthetic events from the injected script. Volumes come from Ghost Draft's own
`massProperties()` read-back.

| Action | Status | Evidence |
| --- | --- | --- |
| `newSketch(plane)` | verified | Sketches on Top, Front and Right; the dialog's "Sketch plane" was checked each time |
| `rectangle({ width, height })` | verified | 40 x 20 on Front: extruded 10 mm, volume 7999.999 mm³ (8000 expected) |
| `rectangle({ ..., anchor: 'origin' })` | verified on Top, **not reliable on Right** | Top: 30 x 20 came out fully defined (no underdefined overlay). Right, in a 38-feature tree, the anchor did not take in three runs (see lessons) |
| `circle({ diameter })` | verified | Ø30 on Top extruded 15 mm: 10602.875 mm³ exact |
| `circle({ ..., anchor: 'origin' })` | verified on Top and Front | Ø8 quarter hole at the plate corner: sketch fully defined; Ø6 on Front fully defined |
| `constrain(name, picks)` | verified for Coincident, Horizontal, Vertical, Perpendicular, Equal, Tangent, Fix, Concentric, Parallel | Each tool applied (icons seen on the geometry). A contradictory Parallel made the sketch unsolvable; `constrain` reported `error: Sketch could not be solved.` and undid it, leaving the sketch solvable |
| `constrain` for Midpoint, Normal, Pierce, Symmetric, Curvature | **unverified** | Listed in `SEL.constraints`, not run |
| `sketchState()` | verified | `defined`, `underdefined` and `error: …` all read back live |
| `line`, `arc`, `spline` | line verified; arc verified; spline **unverified** | Line 40 mm used as a revolve axis; arc r20 typed (measured 14.16 before); spline only seen drawn |
| `closeSketch()` | verified | Every sketch above |
| `extrude({ operation: 'New' })` | verified | 12 x 18 x 5 → 1080 mm³ exact; part count checked |
| `extrude({ operation: 'Remove', scope })` | verified | Quarter hole Ø8 x 5 in a 30 x 20 x 5 plate: 2937.168 mm³ exact. A second hole was cut after Onshape's "do not intersect" notice made `extrude` flip the direction by itself |
| `extrude` Add / Intersect | **unverified** | |
| `revolve({ sketch, axisAt })` | verified | Sketch on Right revolved about a drawn line: new part, 25003 mm³ |
| `fillet({ edgesAt, radius })` | verified | r2 on the top edge of the Ø30 cylinder: 10524.382 mm³ (10524.38 expected) |
| `shell({ parts, thickness })` | verified | Hollow 2 mm of the 40 x 20 x 10 block: 4544.000 mm³ exact |
| `shell({ faceAt })` | **unverified** | |
| `split({ parts, plane })` | verified | Split by the Right plane: parts 2 → 3 |
| `boolean({ parts })` union | verified | Parts 3 → 2 |
| `boolean` subtract (via `feature`) | verified | `feature('Boolean', { operation: 'Subtract', Tools: 'Part 2', Targets: 'Part 8' }, { parts: 'fewer' })`: parts 9 → 8, target 2806.888 → 1986.147 mm³ (1986.1 expected: the overlap removed is π(15² − 4²)/4 × 5 mm) |
| `boolean` intersect | **unverified** | |
| `describeDialog()` | verified | Plane dialog read as Entities (selection), Offset distance (number, 25 mm), Flip normal (checkbox) |
| `feature(toolName, fields)` | verified | Plane 1 made from Top at 12 mm with Flip normal; Boolean subtract above |
| `editFeature` / `fill` / `finishEdit` | verified | Plane 1 offset changed 12 → 20 mm; re-opening showed 20 mm, feature count unchanged |
| `fill` for `list` (drop-down) fields | **unverified** | The option selector has not been seen live |
| `draw`, `dimensionAt` | **unverified** | Built on the same presses as `rectangle`/`circle` |
| Count-based `settle` | verified | Plane 1 and Boolean 2 found at the end of a 39–40 feature tree |
| `viewFor` with a focused input | verified | Filter box focused before `newSketch('Front')`: the view key did not type into it (value stayed empty) |
| `closeSketch()` by name | verified | Sketch 16 found and reported by name |
| `mirror({ parts, plane })` | verified | Part 1 about Right: new 8000 mm³ part |
| `renameFeature(from, to)` | verified | Extrude 1 → "Block" |
| `massProperties(part)` | verified | Every volume above |
| `createPartStudio(name)`, `renameTab(from, to)` | **unverified as functions** | Their steps were done by hand-run script when the sandbox tab was made |
| `revealRow(name)` | verified | Found Origin and sketch rows scrolled out of a 38-feature tree |
| `pointAt`, `locateOrigin` | verified (readout only) | Corners read as model coordinates; both screen axes gave 6.381 px/mm on Right |

### Modelling lessons

- **Synthetic events drive Onshape**, but a press must be the full pointer/mouse sequence on the element
  itself. `.click()` alone does not open menus, and a press dispatched on an SVG `<use>` is ignored.
- **Typing a size while drawing does not work**, even with real keystrokes. Draw roughly, then set the
  size with the Dimension tool's value box.
- **A typed dimension moves edges.** Setting a width moves the left edge, the right edge, or both. Draw
  near the final size and retry the next pick where the edge could have gone.
- **Escape commits a dimension at its measured value**; it does not cancel it.
- **Each named view has its own zoom.** px/mm on Top (4.97) was not px/mm on Right (6.38), so a scale from
  one plane must not be reused on another.
- **"n" (normal to sketch) flips to the far side** when you are already looking straight at the plane.
  `newSketch` uses the named views (Shift+1/4/5) instead.
- **A Remove extrude cuts away from the part by default** when its sketch is on a default plane under the
  part. Onshape shows "Selected tools and targets do not intersect" and the part is unchanged. `extrude`
  reads that notice and flips once.
- **The feature list is virtualized** and pressing in the viewport scrolls it back to the active sketch, so
  a row revealed before a canvas pick can be gone after it. `constrain` presses canvas picks first, then
  reveals and presses row picks.
- **Origin anchoring on Right is open.** In three runs in a crowded Right view the rectangle ended with a
  different corner on the Origin and a changed size. The cause was not isolated: the area also holds parts
  from earlier runs, which a pick can grab. Anchor in a clear area, check `state === 'defined'`, and treat
  `ok: false` as real.
- **Selections accumulate in a sketch**; pressing a selected point deselects it. Escape does not clear it.
