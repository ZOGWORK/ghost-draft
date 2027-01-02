---
name: ghost-draft
description: Model parts in Onshape through the user's signed-in browser tab, without the Onshape API. Inject Ghost Draft, sketch with typed dimensions and constraints, extrude, surface extrude, thicken, revolve, loft, sweep, fillet, chamfer, hole, draft, pattern, shell, split, boolean and mirror, and trim overlapping shapes into one outline, offset curves, draw slots and polygons, fillet sketch corners, dimension between points, lines and angles and edit existing dimensions, drive sketch sizes from variables, keep the feature tree within a budget, and check every step by reading the feature list and the part's volume.
---

# Modelling in Onshape with Ghost Draft

Ghost Draft drives Onshape's own page: it presses the toolbar, the feature list and the viewport, types
values into Onshape's fields, and reads the feature list back. It makes no network requests.

## Design it before you draw it

If you have to decide any part of the shape yourself, read [designing-parts.md](designing-parts.md) first.
It covers planning a part, choosing the base feature, constraining a sketch the way a person does, default
sizes and clearances, and checking the result, with four worked examples. For a case, a cover, a knob or anything else that
people see or hold, read [design-taste.md](design-taste.md) too, and look at screenshots before you call it finished. In short: plan the part and its
feature list, draw the shape, constrain it, then type only the sizes a person would want to change. This
file says what each action does.

## Rules

1. **No API.** Never call the Onshape REST API or Onshape's internal `/api/...` endpoints, not even with
   `fetch` from the page. Drive the UI only.
2. **Ask before changing a document for the first time.** Say which document and tab you will change.
3. **Work in a tab named "Agent sandbox"** (or the tab the user names). Touch no other tab.
4. **Delete nothing without asking.** That includes features, parts and tabs.
5. **Trust the read-back, not the screen.** An action is done when its result says `ok: true` and the
   part's volume from `massProperties` matches your arithmetic.

## Setup

1. Open the Onshape document in the browser tab you control and switch to the sandbox Part Studio.
   If it does not exist yet (and the user agreed), `await GhostDraft.createPartStudio('Agent sandbox')`.
   A new document can be in inches. Then a sketch stops with "This document is not in millimetres": ask, since everyone in the
   document sees the change, and run `await GhostDraft.setUnits()`. `was` in the result is the unit to put back.
2. Build the script: `npm run bundle` writes `dist/ghostdraft.inject.js`.
3. Run the whole file in the page (for example with a "run JavaScript in the page" browser tool). It sets
   `window.GhostDraft` and returns `"Ghost Draft <version> loaded"`.
4. `GhostDraft.snapshot()` shows the tab, features, parts and whether every row was readable.

Calls that take longer than your tool's time limit keep running in the page. Start long sequences as
`(async () => { window.__run = await ... })()` and read `window.__run` in a later call.

For blocks, cylinders and tubes, see [checked plans](../docs/plans.md). Preview first, then run once after permission. Inspect failures before continuing. This path is unverified live.

## A simple part, end to end

```js
const G = window.GhostDraft;

// 1. Plate 30 x 20 held centred on the Origin by symmetry: two dimensions, and the sketch is fully defined
await G.newSketch('Top');
const r = await G.rectangle({ width: 30, height: 20, center: [0, 0] });
// r.ok, r.state === 'defined', r.corner.read === [-15, -10] (read back from Onshape)
const s1 = await G.closeSketch();                         // s1.made: ['Sketch 1']
const e1 = await G.extrude({ sketch: s1.made[0], depth: 5, operation: 'New' });
const plate = e1.newParts[0];                             // the part it made, such as 'Part 1'

// 2. Ø8 hole 9 mm right of and 4 mm above the Origin, cut 5 mm into the plate only
await G.newSketch('Top');
await G.circle({ diameter: 8, center: [9, 4] });          // c.centre.read === [9, 4]
const s2 = await G.closeSketch();
const cut = await G.extrude({ sketch: s2.made[0], depth: 5, operation: 'Remove', scope: plate });

// 3. Check
const m = await G.massProperties(plate);
// expected: 30*20*5 - π*4²*5 = 2748.673
```

A plate with rounded corners and its holes is one sketch and one extrude:

```js
await G.newSketch('Top');
await G.shapes([
  { rectangle: { width: 60, height: 40, center: [0, 0], cornerRadius: 5 } },
  { circle: { diameter: 6, center: [-22, -12] } },   // typed
  { circle: { diameter: 6, center: [22, -12] } },    // Equal to the first (equal: false keeps its own size)
  { circle: { diameter: 6, center: [-22, 12] } },
  { circle: { diameter: 6, center: [22, 12] } },
]);
const plate = await G.closeSketch();
await G.extrude({ sketch: plate.made[0], depth: 4, operation: 'New' });
```

Holes that sit in mirror image are drawn once and mirrored, the way a CAD user keeps them symmetric:

```js
await G.newSketch('Front');
await G.shapes([
  { rectangle: { width: 100, height: 40, center: [0, 30] } },
  { circle: { diameter: 8, center: [-35, 38] } },
  { circle: { diameter: 8, center: [-35, 22] } },
  { mirror: { of: [1, 2], about: 'u' } },             // copies at [35, 38] and [35, 22]
]);
```

Layout geometry that guides a sketch but is not part of the profile is construction geometry: it
keeps its dimensions, so the sketch stays fully defined, and the extrude ignores it:

```js
await G.newSketch('Top');
await G.shapes([
  { rectangle: { width: 50, height: 34, center: [55, -47] } },                     // the plate
  { rectangle: { width: 30, height: 20, center: [48, -47], construction: true } }, // layout box
  { circle: { diameter: 8, center: [71, -38], construction: true } },              // pitch circle
  { circle: { diameter: 4, center: [71, -56] } },                                  // a hole
]);
```

Only some regions of a sketch are extruded by pressing a point inside each, as a user picks regions
into the dialog. Here the two Ø10 discs become bosses and the plate around them is left out:

```js
await G.newSketch('Top');
await G.shapes([
  { rectangle: { width: 40, height: 24, center: [-40, -50] } },
  { circle: { diameter: 10, center: [-50, -50] } },
  { circle: { diameter: 10, center: [-30, -50] } },
]);
const s = await G.closeSketch();
await G.extrude({ sketch: s.made[0], depth: 3, operation: 'New',
  regions: { view: 'Top', at: [[-50, -50], [-30, -50]] } });   // two discs, each pi*5^2*3
```

Edges of the same radius go into one fillet, each picked at a point on it in a named view:

```js
// The two long top edges of a 40 x 20 x 5 plate centred at [-45, 55] on Top
await G.fillet({ edges: { view: 'Top', at: [[-45, 65], [-45, 45]] }, radius: 1 });
// volume 4000 - 2*40*(1 - pi/4) = 3982.83
await G.chamfer({ edges: { view: 'Top', at: [[-45, -50]] }, distance: 1 });  // a Ø10 disc's top edge
```

Drive sizes from variables so one change resizes the model:

```js
await G.variable({ name: 'plate_t', value: 6 });                       // #plate_t = 6 mm
await G.extrude({ sketch: 'Sketch 24', depth: '#plate_t', operation: 'New' });
await G.setVariable({ name: 'plate_t', value: 8 });                    // the extrude follows: 6 -> 8 mm
```

Dimension between entities with points in the plane's mm. Ghost Draft checks what Onshape measures before
it types, and keeps the label's position so the value can be changed later without a new feature:

```js
await G.dimension({ kind: 'horizontal', from: [10, -35], to: [24, -26], value: 15 });  // corner to circle centre
await G.dimension({ kind: 'vertical', from: [10, -35], to: [25, -26], value: 10 });    // new positions: geometry moved
await G.dimension({ kind: 'diameter', center: [25, -25], size: 4, value: 8 });          // -> { label: [38.1, -25] }
await G.dimension({ kind: 'angle', lines: [[[-70, -30], [-45, -30]], [[-72, -34], [-50, -46]]], value: 30 });
await G.dimension({ kind: 'parallel', lines: [[[-70, -10], [-45, -10]], [[-70, -18], [-45, -18]]], value: 10 });
await G.closeSketch();
await G.editDimension({ sketch: 'Sketch 34', view: 'Top', label: [38.1, -25], value: 10, from: 8 });
```

`rectangle`, `circle`, `profile`, `slot`, `polygon` and each shape in `shapes` return where their own dimensions are, so
those can be changed the same way:

```js
const r = await G.shapes([{ circle: { diameter: 5.5, center: [12, 6] } }]);
const { label, mm } = r.shapes[0].labels.find((d) => d.of === 'diameter');   // also 'u' and 'v', its place
await G.closeSketch();
await G.editDimension({ sketch: 'Sketch 62', view: 'Top', label, from: mm, value: 7 });
```

Geometry that is not fully defined moves when a value is typed: give each later dimension the positions the
shapes have now. `aligned` is the true distance between two points that are neither level nor upright.

Trim overlapping shapes into one outline, then extrude it as one region:

```js
await G.shapes([{ circle: { diameter: 20, center: [-46, -40] } }, { circle: { diameter: 20, center: [-34, -40] } }]);
await G.trim({ at: [[-37.34, -45], [-42.66, -45]] });   // a point on each inner arc, clear of dimension text
await G.closeSketch();
await G.extrude({ sketch: 'Sketch 35', depth: 3, operation: 'New', regions: { view: 'Top', at: [[-54, -40]] } });
```

Pick trim points away from centres and dimension text: a press near a circle's centre takes the centre point.
What is left keeps its dimensions and constraints. A D-shaped bore is a circle, a line across it and one trim, held by the
diameter and one distance to the flat (run live, `'defined'`, exact volume):

```js
await G.newSketch('Top');
await G.zoomTo({ from: [-6, -6], to: [6, 6] });
await G.shapes([{ circle: { diameter: '#shaft_d + #fit', center: [0, 0] } }]);
await G.draw('Line', [[1.6, -4.5], [1.6, 4.5]], { mm: true });         // past the circle at both ends; it reads Vertical by itself
await G.trim({ at: [[1.6, 3.6], [1.6, -3.6], [3.1, 0]] });             // the line's two ends, then the arc beyond the flat
await G.dimension({ kind: 'horizontal', from: [0, 0], to: [1.6, 2.655], value: '#shaft_af - #shaft_d / 2 + #fit / 2' });
```

Offset a circle or lines by a typed distance (a wall around a hole, a ring):

```js
await G.offset({ circle: { center: [-75, -15], diameter: 10 }, side: 'out', distance: 3 });  // Ø16 ring edge
await G.offset({ lines: [[[0, 0], [20, 0]]], side: [5, -9], distance: 4 });                  // toward -v (not run live yet)
```

A slot between two end centres, fully defined (length, place, direction and width all dimensioned):

```js
await G.newSketch('Top');
await G.slot({ from: [60, -55], to: [80, -55], width: 8 });  // 20 mm between centres, 8 wide
await G.closeSketch();
await G.extrude({ sketch: 'Sketch 37', depth: 3, operation: 'New' });  // (20·8 + 16π)·3 = 630.79645 mm³
```

A regular polygon, fully defined, one edge flat at the bottom; `diameter` touches every edge's middle
(across flats for even sides):

```js
await G.polygon({ center: [25, 15], sides: 6, diameter: 12 });  // hexagon 12 across flats
```

Round sketch corners (no new feature; each fillet keeps its own radius dimension):

```js
await G.rectangle({ width: 20, height: 12, center: [-90, 10] });
await G.sketchFillet({ at: [[-100, 4], [-80, 4], [-80, 16], [-100, 16]], radius: 2.5 });
```

Sketch sizes can be variables too, so the sketch follows them and a resize adds no feature:

```js
await G.variable({ name: 'hole_d', value: 10 });
await G.newSketch('Top');
await G.shapes([{ rectangle: { width: '#hole_d', height: 8, center: [-60, 40] } },
  { circle: { diameter: '#hole_d', center: [-40, 40] } }]);           // dimensions read "fx 10"
await G.closeSketch();
await G.extrude({ sketch: 'Sketch 30', depth: 5, operation: 'New' });
await G.setVariable({ name: 'hole_d', value: 14 });                    // both shapes resize, 0 new features
```

Expressions work as sketch sizes and positions too (`'#hole_d * 2'`, `'#w / 2 - 8 mm'`): Ghost Draft works
them out to know where to draw, and types them as they are. A distance that follows from them is typed in its
shortest form: a plate `#w` wide on `'#w / 2 + 5 mm'` gets 5 mm from the plane. Give extrudes an `operation`: without one Onshape reuses the last operation chosen
in the document, and a body that grows into a neighbour with Add merges into it.

Keep the tree small. A simple part should take tens of features, not hundreds: one sketch with all the
shapes on a plane, one extrude for them, one fillet for all edges of a radius, patterns for repeats, and
variables for shared sizes. Set a cap at the start of a build and read what is left as you go:

```js
G.budget(30);          // { ok: true, max: 30, start: 12, used: 0, left: 30 }, what was there before is not counted; past it, feature actions return overBudget: true.
                       // Every row of the feature list counts: variables, planes and sketches too
G.budget();            // { ok: true, max: 30, start: 12, used: 7, left: 23 }
G.budget(null);        // no cap
```

A value given as text is typed as it is, so expressions work: `depth: '#plate_t * 2'`. A variable can only
use variables defined above it in the feature list (Onshape answers "Enter a valid expression" otherwise).

Surfaces: extrude a sketch's curves as an open surface, then thicken surfaces into a part:

```js
await G.surfaceExtrude({ sketch: 'Sketch 23', depth: 10 });     // a Ø20 circle: an open tube, no part
await G.thicken({ surfaces: 'Surface 2', thickness: 2 });       // the newest surface; names come from the Surfaces group
```

A body curved both ways needs three small sketches: an outline, a curve along it and a curve across it.

```js
await G.newSketch('Right');
await G.arcBetween({ from: ['-#case_l / 2 - 10 mm', '#case_h - 16.8 mm'], to: ['#case_l / 2 + 10 mm', '#case_h - 5.9 mm'], radius: '#crown_r' });
await G.closeSketch();                                                                    // the other curve the same way, on Front
await G.sweep({ profiles: 'Cross curve', path: 'Crown curve', surface: true });           // the top, as a surface
await G.extrude({ sketch: 'Outline', end: 'Up to part', upTo: 'Surface 1' });             // the body, up to it
await G.split({ parts: 'Part 1', surface: 'Surface 2', keep: true });                     // cut in two along a curved seam
```

`keep: true` leaves the surface for the next feature. Delete the ones left over at the end with
`feature('Delete part', { 'Entities to delete': [...] }, { parts: 'same' })`, the last row first: the others are renumbered as one is picked.

Onshape keeps only one copy of a surface where an identical one already lies, so extruding the same
curves twice as a surface adds nothing the second time (and `surfaceExtrude` reports it).

Loft between profiles on parallel planes, and sweep a profile along a path. Each makes a new part, or with `operation` and `scope` adds to, cuts or trims one:

```js
// A 20 x 20 square on Top and a 10 x 10 square on a plane 15 mm up: a frustum, 15/3 * (400 + 100 + 200) = 3500
await G.loft({ profiles: ['Sketch 17', 'Sketch 18'] });
// A Ø10 circle on Front at [61, 0] swept round a Ø30 circle on Top centred at [76, 0]: a torus, 750 * pi^2
await G.sweep({ profiles: 'Sketch 20', path: 'Sketch 19' });
await G.sweep({ profiles: 'Sketch 20', path: 'Sketch 19', operation: 'Remove', scope: 'Part 46' });  // cut along the path
```

The profile of a sweep should sit across the start of the path, square to it.

Holes go at sketch points. A circle's centre is one, so sketch a circle where each hole goes, close the
sketch, and press the centres:

```js
await G.newSketch('Top');
await G.shapes([{ circle: { diameter: 10, center: [120, -45] } }]);   // marks the spot; its size does not matter
await G.closeSketch();
await G.hole({ points: { view: 'Top', at: [[120, -45]] }, diameter: 4, scope: 'Part 14' });
// a 10 mm thick block loses pi * 2^2 * 10 = 125.66
```

A hole hides its sketch, so a sketch's points serve one hole feature: put all its holes in one call.
Counterbored and countersunk holes take their sizes the same way:

```js
await G.hole({ points, diameter: 4, counterbore: { diameter: 8, depth: 2 } });   // removes pi*4^2*2 + pi*2^2*(t-2)
await G.hole({ points, diameter: 4, countersink: { diameter: 8, angle: 90 } });
```

Draft side walls about a plane. Side faces are seen edge-on from above, so pick them from Front or Right:

```js
// The front face of a 30 x 20 x 10 block at x 100..130, y -60..-40 on Top: tapers inward going up
await G.draft({ faces: { view: 'Front', at: [[115, 5]] }, neutral: 'Top', angle: 5 });
// volume 6000 - 30 * 10^2 * tan(5 deg) / 2 = 5868.767
```

A point near an edge can land on the face beside it (Onshape picks the face): put each point well inside
its face.

Repeat parts or features with a pattern rather than drawing them again. The direction or axis is an edge
picked at a point on it, as for `fillet`:

```js
// Four discs about the circular edge of a Ø10 disc at [-30, -50]; the original counts as one
await G.circularPattern({ of: 'Part 7', axis: { view: 'Top', at: [-25, -50] }, count: 4 });
// A hole cut (Extrude 10) repeated 12 mm along the plate's long edge: the part count stays the same
await G.linearPattern({ of: 'Extrude 10', type: 'feature', direction: { view: 'Top', at: [-55, 65] },
  distance: 12, count: 2 });
```

A row of equal holes or slots is drawn once and patterned, so one count and one spacing hold them all:

```js
await G.newSketch('Top');
await G.shapes([
  { rectangle: { width: 56, height: 24, center: [44, 42] } },
  { circle: { diameter: 5, center: [24, 42] } },
  { pattern: { of: [1], count: 4, spacing: 12, along: 'u' } }, // holes at u = 24, 36, 48, 60
]);
```

A feature on a face is sketched on that face, not on a default plane and moved. A hole in the top of
a plate seen from above:

```js
await G.sketchOnFace({ view: 'Top', at: [40, 30] });     // offset: the face's Z
await G.circle({ diameter: 8, center: [30, 30] });
const hole = await G.closeSketch();
await G.extrude({ sketch: hole.made[0], depth: 3, operation: 'Remove', scope: 'Part 1' });
```

Use as few features as the part allows: put every hole of the same depth in one sketch and cut them
with one `extrude`, and cut holes `end: 'Through all'` rather than to a guessed depth. A body that is
symmetric about a default plane is one `symmetric: true` extrude, not two.

A sketch above or beside the model goes on a named offset plane:
`await G.offsetPlane({ name: 'Roof line', from: 'Top', offset: 40 })`, then `newSketch('Roof line')`.

A part's outline is one `profile`, not a set of boxes joined later. For a side view on Front:

```js
await G.newSketch('Front');
const body = await G.profile({ points: [
  [20, 15], [90, 15], [90, 25],                 // floor and tail
  { to: [80, 35], arc: 'tangent' },             // rounded rear
  [60, 35],                                     // rear deck
  { to: [40, 45], arc: 'tangent' },             // rising into the roof
  [20, 30],                                     // windscreen down to the nose
] });
// body.ok, body.state === 'defined', body.area === 1488.76 mm²
```

`center: [u, v]` is in mm along the sketch plane's world axes: Top (X, Y), Front (X, Z), Right (Y, Z).
Ghost Draft first measures the view (`sketchFrame`; once per sketch, and again after a person's own input), then draws the shape where it belongs. Typing
the sizes therefore barely moves it. A rectangle centred on an axis (u or v is 0) is held by Symmetric
about that plane, so it stays centred when its size changes. Otherwise the shape is placed with a dimension
from each default plane, or a Coincident constraint when the offset is 0. Each placement is read back from Onshape before
the next one starts. Draw away from existing part edges: a corner that lands on a part's vertex can
snap to it. Verified live on Top, Front and Right (docs/verification.md, 0.18.0).

Positions such as `at: [-250, 150]` are CSS pixels from the viewport centre (x right, y down). They only
need to be roughly right: sizes come from the typed dimensions. Pick an empty part of the view, away from
existing parts, so a press lands on your own sketch.

## When a call fails

Read `reason` first: it says what was left behind. Look before you repeat.

- **Inside a sketch** (`rectangle`, `shapes`, `dimension`, …): what was drawn so far is still there, unless the reason says it
  was undone. `await G.cancelSketch()`, then the sketch from the start. Don't draw the same thing on top of it.
- **`closeSketch()` with `ok: false`**: look at `G.sketchState()` if the sketch is still open (`G.inspectDialog()` is not null).
- **A feature** (`extrude`, `fillet`, …) with `cancelled: true`: nothing was made. With a name in `made`: it is in the list, and
  wrong. Tell the user and ask before you delete it, or edit it.
- **A thrown error** closes the dialog that was open. `G.inspectDialog()` should be null before you go on.
- **After `showOnly`**, call `showAgain()` also when something in between failed: put it in a `finally`.
- The same step failing twice needs another way, not a third try.
- **`viewOnly: true`**: the document can only be looked at. With `signedOut: true` the user has to sign in; without it, they need
  a document they can edit, such as a copy.
- **`signedOut: true`**: only the user can sign in. Ask, open the document again and inject. Look at the parts then: those that were hidden for a
  sketch or by `showOnly` at that moment are still hidden, and so after any reload of the page. Show them again, but not the ones the user had hidden.
- **Don't reload the page with a sketch open.** Onshape may keep it half drawn, as a feature. Cancel it first.

`snapshot()` gives `{ tab, featureCount, complete, features, parts }` for the rows that are in the page now. In a long list
that is only some of them (`complete: false`), so a name missing from it can still be there.

## Shapes in one call

`shapes([...])` draws a list of shapes in the open sketch. ok only when every shape is placed and read back and the
sketch is fully defined. After a call that failed with shapes drawn, `cancelSketch()` and start the sketch again.

**Sizes.** Every width, height, length, diameter, `cornerRadius`, `count`, `spacing` and `by`, and each coordinate of a
`center`, is a number (mm), a variable or an expression: `'#w'`, `'#w / 2 - 8 mm'`. The dimension then follows it. Give a
plain number in a sum its unit. An expression that divides by a length needs brackets, `'#l / (10 mm)'`: Onshape reads
`/ 10 mm` as `/ 10`, times 1 mm. All of them are worked out before anything is drawn.

| Shape | What it draws |
| --- | --- |
| `{ rectangle: { width, height, center, cornerRadius } }` | `cornerRadius` rounds all four corners with one radius dimension; it has to be under half the shorter side. |
| `{ circle: { diameter, center } }` | One inside another shape leaves a hole there when the sketch is extruded. |
| `{ cornerCircles: { width, height, diameter, center } }` | Four equal circles on the corners of a construction rectangle, for screw holes or bosses. `width` and `height` are the spacings between centres. Several sets can share one centre. |
| `{ boltCircle: { count, pitchDiameter, diameter, center, angle } }` | 3 to 36 equal holes evenly round a construction pitch circle, the first at `angle` degrees from u towards v (default 0). `angle` has to put a hole level with or upright from the centre, or two holes level with each other (45 for four holes). For two holes use `mirror`. |
| `{ slot: { center, length, width, along: 'u' \| 'v' } }` | `length` is between the centres of its round ends, so the slot is `length + width` long in all. |
| `{ polygon: { sides, diameter, center } }` | `diameter` is across the circle touching every edge, as in `polygon`. |
| `{ profile: { points, close, open } }` | Lines and arcs, as in `profile`. |
| `{ mirror: { of: [indexes], about: 'u' \| 'v' } }` | Copies of earlier shapes. `'u'` is the line u = 0, so left and right; `'v'` is above and below. The copies stay Symmetric to the originals: change the original and both change. About `'v'` a polygon needs an even number of sides. |
| `{ pattern: { of: [indexes], count, spacing, along: 'u' \| 'v' } }` | A row (Onshape's sketch Linear pattern): `count` in all, originals included, `spacing` mm apart, negative for the other way. |
| `{ pattern: { of: [indexes], count, around } }` | Spread evenly over a full turn (Onshape's sketch Circular pattern) about `[0, 0]`, or about the centre of an earlier circle, bolt circle or polygon, given as `[u, v]` or by its index. It moves with that shape. |

Add `construction: true` to a rectangle, circle or profile to draw it as construction geometry: it has its dimensions, and
makes no region. A mirror or pattern cannot copy a construction shape, another mirror or another pattern, and a pattern
cannot copy a polygon (give each its own `center`). A pattern needs a circle or a straight side among its shapes, and copies
that touch neither each other nor anything drawn; one round a point cannot start with its circle centre or lower left
corner on the Origin. One hole and a pattern take fewer steps than a `boltCircle` when there are many holes:
`[{ circle: { diameter: 4, center: [18, 0] } }, { pattern: { of: [0], count: 12, around: [0, 0] } }]`.

**What is tied to what.** Order matters: a shape is tied to those before it in the list.

- The same `center` as an earlier rectangle around it: measured from that one's left and lower edge, so it moves with it
  (every shape but a profile; labels `u from the left edge of shape 0`).
- The same `center` as an earlier circle: Concentric to it (a polygon Coincident with its centre, a bolt circle Concentric).
- The same `v` as an earlier circle or polygon: Horizontal to it. The same `u`: Vertical. It then has no dimension of its
  own there (`tied` in the result), so edit the first one's.
- The same diameter as an earlier circle, or the same polygon: Equal instead of its own diameter.
- Ties need the coordinate written the same way. `align: false` keeps a shape out of them, and measures from the planes;
  `equal: false` keeps its own diameter.
- A coordinate of a `center` can be a distance from an earlier shape, by index, for a shape that keeps its place when the
  plate changes. `{ of: 0, edge: 'right', by: 8 }` is 8 mm in from that edge of rectangle 0 (`'left'` or `'right'` for u,
  `'bottom'` or `'top'` for v). `{ of: 1, by: -20 }` is 20 mm from the centre of circle or polygon 1, back along the axis.
  For a rectangle the first is the gap between the two edges, for `cornerCircles` the distance to the nearer holes'
  centres, for a `slot` to the centre of its nearer end, or to its centre line.

## Actions

Every modelling action returns `{ ok, made, partsBefore, partsAfter, snapshot, ... }`. `ok` is true only
when exactly one new feature with the expected name appeared, it has no error, the dialog closed, and the
part count changed the way the operation should. An action that added parts names them in `newParts`. Do not look
for them by comparing `parts()` before and after: a long list has only the rows near the visible ones in the page.

Everything else you call returns an object with `ok` too, and a `reason` when that is false, except: `parts()` (names),
`sketchState()` (`'defined'`, `'underdefined'` or `'error: …'`), `cancelSketch()` (true or false), `quantity()` (a number),
`actionInProgress()` (a name or null), and `snapshot()`, `inspectDialog()` and `describeDialog()`, which only read.

| Call | Notes |
| --- | --- |
| `newSketch(plane, { view })` | `'Top'`, `'Front'`, `'Right'` or a named plane. Clears the selection, opens the sketch, sets the named view. `view` is the default plane a named plane is parallel to; planes made by `offsetPlane` in the same page know theirs, and of any other the first measurement finds it out (a few seconds more, once). |
| `offsetPlane({ name, from, offset, flip })` | A named plane `offset` mm from a default plane along its normal (Top +Z, Front −Y, Right +X); `flip: true` goes the other way. Read back from a throwaway sketch: `at` is its world coordinate, and ok needs it to match. |
| `sketchOnFace({ view, at })` | A sketch on the part face seen at `[u, v]` mm from the named view `'Top'`, `'Front'` or `'Right'`, the way a user presses a face. The view is calibrated in a cancelled sketch first; a press that does not land on a face, or a face not parallel to the view, is refused. Returns `offset`: the face's height along the view's normal. Place shapes on it with `center: [u, v]` as on the default plane. |
| `cancelSketch(count)` | Cancel the open sketch with all that is drawn in it, and wait until the feature count is back to `count` (may be left out). |
| `rectangle({ width, height, center: [u, v], cornerRadius })` | Rectangle centred at `[u, v]` mm (`cornerRadius`, when given, rounds all four corners), fully defined by its two sizes and its place: Symmetric about a plane it is centred on (it stays centred at any size), else a dimension from the plane to the nearer edge, written so that the centre holds when a variable size changes. `u` and `v` may be expressions with variables. Two opposite corners are read back from Onshape. |
| `circle({ diameter, center: [u, v] })` | Circle centred at `[u, v]` mm, placed and checked the same way. `diameter`, `u` and `v` may be expressions with variables: `center: ['#w / 2 - 8 mm', 0]` stays 8 mm from the edge of a plate `#w` wide. |
| `rectangle({ width, height, at, size, anchor })` | Older form: corner rectangle at screen px. `anchor: 'origin'` pins the bottom-left corner to the Origin. |
| `sketchText({ text, font, height })` | Onshape text in the open sketch, centred on the Origin, fully defined. `text: '#Team_number'` follows a Text input. Default font 'Allerta Stencil': the inside of a 0 stays on. Extruding a whole sketch of nested outlines takes only the ring: give `regions`. |
| `circle({ diameter, at, radiusPx, anchor })` | Older form: centre-point circle at screen px; leave `diameter` out to size it with a constraint. |
| `profile({ points, close, open })` | Closed profile of lines and tangent arcs (`open: true`: a chain that stays open, from 2 points, for a rib or a sweep's path) at mm points: `[u, v]` is a line to that point, `{ to: [u, v], arc: 'tangent' }` an arc leaving the previous segment smoothly; `close: 'tangent'` closes with an arc. `{ to: [null, v], angle }` is a line that leans `angle` degrees from level (counter-clockwise, 0 to 180, a number or an angle variable), with the coordinate that follows left as `null`; it takes one angle dimension. Drawn as one chain, level and upright lines get Horizontal and Vertical, an arc that runs smoothly into the next line gets Tangent there, a corner rounded between a level and an upright line gets its radius (Equal when an earlier corner has the same), points that mirror each other about a plane are held Symmetric with one dimension of the whole width, and every other freedom is a dimension from a default plane. Coordinates may be variables or expressions, which the dimensions then follow: `['#base_len', '#thk']`, `['-#w / 2', 0]`. Give points that should stay level or upright the same text. ok only when the sketch is fully defined and every corner reads back exactly. Returns the enclosed `area` in mm² (null when open). |
| `shapes([...])` | Several shapes in the open sketch, the view measured once, tied to each other as a person would tie them. See [Shapes in one call](#shapes-in-one-call). |
| `roundedRectangle({ width, height, center, cornerRadius })` | Where the lines and arcs of a rounded rectangle are, as a profile for `planProfile`. To draw one, give `rectangle` or `shapes` a `cornerRadius`: width, height and one radius for all four corners. |
| `planProfile({ points, close })` | The same profile worked out without drawing: arc centres and radii, the area, or the reason it cannot be drawn. |
| `sketchFrame()` | The open sketch's measured view: Origin on screen and px per mm, from a throwaway line read back and undone. |
| `mateConnector({ name, at: [x, y, z], rotate: { axis, deg }, owner })` | Named mate connector at typed offsets from the Origin, for mating by name in an assembly. |
| `line({ from, to, length })`, `arc({ from, to, through, radius })`, `spline({ points })` | |
| `constrain(name, picks, { mm })` | `name` from `SEL.constraints` (Coincident, Concentric, Parallel, Tangent, Horizontal, Vertical, Perpendicular, Equal, Midpoint, Normal, Pierce, Symmetric, Fix, Curvature). `picks`: points on the geometry, or row names such as `'Origin'`. With `{ mm: true }` the points are `[u, v]` in the plane's mm, each is checked to be on something first, and `took` lists what it selected; without it they are viewport px `[dx, dy]`. Returns `{ ok, state }`; an unsolvable result is undone. `draw(tool, points, { mm: true })` takes mm the same way, ends the tool, and returns `{ ok, state }`; a line drawn level or upright usually gets Horizontal or Vertical from Onshape, so look at the state before you add it. |
| `sketchState()` | `'defined'`, `'underdefined'` or `'error: …'` for the open sketch. |
| `closeSketch()` | Confirms the sketch; `made[0]` is its name. Shows the parts again if they were hidden for it (`partsShown`). |
| `hideParts()`, `restoreParts()` | Hide every part and surface in the open sketch (false when two parts, or two surfaces, have the same name and only one of them shows: those are left as they are); show what Ghost Draft hid again. |
| `extrude({ sketch, depth, operation, scope, flip, end, upTo, symmetric, regions })` | `operation`: New, Add, Remove, Intersect. `scope`: part(s) a Remove/Add/Intersect acts on. Without `flip`, New and Add go along the plane's normal (up from Top, towards the front, −Y, from Front, +X from Right), and Remove the other way, into a part that the sketch lies on; a Remove or Intersect that Onshape says misses is turned round by itself (`flipped: true`). From a plane in the middle of a part, Through all cuts one half: use `symmetric: true` for both. The sketch is hidden afterwards. `end`: `'Blind'` (default, needs `depth`), `'Through all'`, `'Up to next'`, `'Up to part'` (`upTo: 'Part 3'`) or `'Up to face'` (`upTo: { view: 'Top', at: [u, v] }`, the face as `sketchOnFace` takes it). `symmetric: true` for Blind (depth is the total) or Through all. `regions: { view, at: [[u, v], ...] }` extrudes only the sketch regions under those points (one point inside each region, in the view's plane mm; the sketch must be shown). |
| `revolve({ sketch, axis, operation, scope })` | A full turn of a half section about a line drawn in the same sketch. `axis: { view, at: [u, v] }`: a point on that line in the sketch's mm, away from its ends and from other lines, and the view that looks straight at the sketch (`'Front'` for a sketch on Front). The other parts are hidden while it is picked, and so is another sketch with a line on the same spot (named in `sketchesHidden`, shown again afterwards unless `sketchesShown` is false). What was picked has to be a line of that sketch. `operation`: New (default), or Add, Remove, Intersect with the part(s) in `scope`: a groove round a shaft is a Remove. The older `axisAt` (viewport px from the centre) only makes a new part. |
| `fillet({ edges, radius })` | `radius` in mm, or text with a variable (`'#r'`, `'#thk / 6'`) that it then follows. `edges: { view: 'Top' \| 'Front' \| 'Right', at: [[u, v], ...] }`: a point on each edge in that view's plane mm; all edges go into one feature and each pick must read "Edge of …". For edges that no single view shows, give a list with each view once: `edges: [{ view: 'Top', at: [...] }, { view: 'Right', at: [...] }]`. `'Back'`, `'Left'` and `'Bottom'` show the far side; their points are the same world mm as in Front, Right and Top (`[20, 5]` in Bottom is X 20, Y 5), so nothing has to be mirrored by hand. The view is turned between picks and checked on the view cube. Where two edges overlap in the view, the one nearest the camera is picked. The older `edgesAt` (viewport px) is unchecked. |
| `chamfer({ edges, distance })` | Equal-distance chamfer; `distance` as `radius`, and `edges` as for `fillet`. One pick runs on along edges that continue smoothly, such as the whole outline of a plate with rounded corners. |
| `variable({ name, value, type })` | `#name = value`. `value` is a number or an expression as text (`'#inner_l + 2 * #wall'`). `type`: 'Length' (default, mm), 'Angle' (deg), 'Number' for a count. Use as `'#name'` in any value. A name that is there already is refused, with its value in the `reason`: choose names that belong to your part, such as `cover_t`. `measure: { view: 'Top', at: [u, v] }` in place of `value`: the length of the sketch line or edge there, which it follows, such as the width of a text. Variables in a closed folder of the tree are not found: put them in a folder last, by hand, or open it first. |
| `configInput({ name, type, value, min, max })` | An input at the top of the tree that anyone can change without opening a feature. `type`: 'Length' (default), 'Angle', 'Integer', 'Real', 'Text'. Use it as `'#name'`. Give a part few: what its user changes, with limits that always rebuild. |
| `showOnly(parts)`, `showAgain()` | Hide every other part that shows now, so that edges and faces of the named part(s) can be picked in a crowded tab, then show exactly those again. Only parts: surfaces, sketches and planes stay as they are. Parts the user hid stay hidden. Not inside a sketch, where parts are hidden anyway. Needed before anything that is picked at a point in the view (`fillet`, `chamfer`, `shell`, `draft`, `sketchOnFace`, `hole`, patterns) when another part stands in front of it or beside the spot; a tab with one part does not need it. About 10 s in a tab with 85 parts. Always call `showAgain()` when done, also after a failure. |
| `assignMaterial({ part, material })` | A material from Onshape's library, by its exact name (any case), such as `'ABS'` or `'Aluminum - 6061'`; a name that only finds others is refused with what was found. Returns `mass` and `centre`. |
| `flexTest({ name, value, parts, centred, volumes })` | Try a variable at another size and put it back (a count too: `value: 12` for a Number), to find a design that reads `defined` but comes apart when resized. ok when nothing errors, something changed, each part's centre of mass stayed put along the `centred` axes (`'x'`, `'y'`, `'z'` or a list, the same for every part in `parts`: test parts that differ in this in separate calls; needs a material on the part), the volumes are the `volumes` you expect (mm³ to within 0.01, one per part in the order of `parts`, optional), and the model came back exactly. Returns `{ ok, reason, before, flexed, after, restored }`. |
| `setVariable({ name, value, type })` | New value for `#name` through Edit; a number gets the unit the variable has (`type` only to say otherwise); ok when its row reads it and nothing fails to regenerate. |
| `offset({ circle: { center, diameter }, side, distance })`, `offset({ lines, side, distance })` | Onshape's Offset in the open sketch: a circle `out` or `in`, or lines (segments `[[u, v], [u, v]]`, offset together) toward `side`, a point on that side of the first line. `distance` in mm or text. ok when a curve reads back where the offset belongs. Lines are not verified live yet. |
| `zoomTo({ from, to })` | In the open sketch, before drawing: show the area between two opposite corners `[u, v]` (mm) as large as it fits, the Origin always kept in view. It zooms in, so that small holes can be picked, and out, for a sketch larger than the model so far. Lasts for this sketch. Returns `{ ok, pxPerMm, before }` (`tries: 2` when the first try did nothing). An area that is not all in view is reached by way of the whole view, and a larger one by zooming out from there (about 37 s the first time, 26 s later). The first zoom on a plane takes about 20 s, later ones about 12 s. |
| `sketchFillet({ at, radius })` | In the open sketch: rounds all the corners `[u, v]` (mm) in `at` in one go, with one `radius` (mm, a variable or other text) that drives the group. ok when each corner had a point, the radius box opened and closed on the value, every corner is read as round (the first one carries the radius label, which can hide it), and the sketch is not in error. When it cannot tell, it is `ok: false` and names the corner: zoom in (`zoomTo`) before rounding. A radius smaller than the last one typed (20 mm in a fresh page) takes longer: it is set on a helper line first, which is undone (`primed`). The corner points stay where dimensions hang on them. |
| `polygon({ center, sides, diameter })` | In the open sketch: a regular polygon of 3 to 99 `sides` centred at `center` (`[u, v]` mm), one edge flat along the bottom, `diameter` mm (or a length variable) across the circle touching every edge's middle (across flats for even sides). Fully defined (3 dimensions and a Horizontal). One in a plate or round a hole is better drawn with `shapes`, which ties it to them. ok when the centre and the bottom-right corner read back exactly and the sketch is defined; a failure after drawing returns `sketchModified: true`. |
| `slot({ from, to, width })` | In the open sketch: a straight slot whose round ends are centred on `from` and `to` (`[u, v]`), `width` wide, fully defined. Each coordinate and the width is a number of mm, a variable or an expression (`from: ['-#w / 2 + 8 mm', 0]`). An end that has the same u or v as the other only at the variables' values now is refused: give both the same text. Ends in mirror image about a plane are held Symmetric about it, so the slot stays centred; otherwise it is placed by plane distances and a Horizontal or Vertical constraint. ok when both ends read back exactly and the sketch is defined; `area` is the region's area when it could be read, else null. A failure after drawing returns `sketchModified: true`: the slot drawn so far stays, so `cancelSketch()` before trying again. A slot in a plate is better drawn with `shapes`, which measures it from the plate. Needs the slot at least 16 px wide on screen; Onshape draws every slot 20 mm wide first, and the view is moved out for that and back again when it has to be. |
| `trim({ at })` | In the open sketch: each `[u, v]` (mm) on a piece of curve to remove; Onshape trims it back to the nearest crossings. Checked before (a curve is there) and after (none is left). What is left keeps its diameter, its dimensions and where it is held. Returns `{ ok, trimmed: [{ at, ok, before, after }], state }`. |
| `dimension({ kind, from, to, lines, center, size, angle, value })` | In the open sketch, mm in the plane: `horizontal` / `vertical` / `aligned` between points `from` and `to`; `parallel` / `angle` between `lines` (two segments `[[u, v], [u, v]]`); `diameter` / `radius` of the circle or arc at `center` with radius `size` now (pressed at `angle` degrees, or each of a list of angles in turn, else the diagonals then the axes). Typed only when Onshape measures what the picks describe (3 %); a mismatch or an over-defined sketch is undone. Returns `{ ok, measured, expected, label, state }`. |
| `editDimension({ sketch, view, label, value, from })` | Change a dimension of an existing sketch with no new feature: `view` is its plane's named view, `label` the text's position in mm (from `dimension()`, or from the `labels` of a shape), `from` the value it must show now. Cancelled, with nothing changed, on any mismatch. |
| `budget(max)` | Cap the features one build may add: `budget(30)`; feature actions past it return `overBudget: true` untouched. `budget()` reads `{ max, start, used, left }`, where `used` counts from the `start` it had at `budget(30)`; `budget(null)` removes it. |
| `surfaceExtrude({ sketch, depth, symmetric })` | Open surface from a sketch's curves, Blind; `surfacesAfter` must be one more. `depth` in mm or text with a variable; `symmetric: true` goes both ways, `depth` in all. |
| `offsetSurface({ surfaces, offset, opposite })` | A copy of each surface `offset` off it (mm or text with a variable), as new surfaces; the first ones stay. |
| `arcBetween({ from, to, radius, side })` | In an open sketch: one arc held by its two ends and its radius, all of them mm or text with a variable. `side`: `'above'` (default) or `'below'` the straight line between the ends. ok only when the sketch reads `defined`. |
| `thicken({ surfaces, thickness, opposite, operation, scope, keep })` | Surfaces (rows of the Surfaces group, used up unless `keep: true`) into a wall, one way by `thickness`; the same way for every operation, `opposite: true` the other way. `operation` and `scope` as for `loft`. |
| `loft({ profiles, operation, scope })` | Solid loft through two or more profile sketches, in order (rows of the feature list). `operation`: New (default), or Add, Remove, Intersect with the part(s) in `scope` (required then). |
| `rib({ sketch, parts, thickness, direction, opposite, extend, merge })` | A rib from an open line (`profile` with `open: true`), the rib's free edge: it fills the space between the line and the part, half the `thickness` (mm or text with a variable) on each side. `direction`: `'parallel'` to the sketch plane (default: a gusset drawn from the side) or `'normal'` to it (a rib down to the floor of a box, drawn from above). A rib that misses the part is undone and tried the other way; `opposite: true` or `false` settles the side. `extend: true` lets the line stop short of the walls. `merge: false` leaves a separate part. |
| `sweep({ profiles, path, operation, scope, surface })` | Solid sweep of profile sketch(es) along the curves of another sketch, closed or open (`profile` with `open: true`). `operation` and `scope` as for `loft`. `surface: true` makes a surface of the profile's open curves instead, along the whole path. |
| `hole({ points, diameter, end, depth, scope, opposite, counterbore, countersink })` | Metric hole, Simple unless `counterbore: { diameter, depth }` or `countersink: { diameter, angle }` is given. `points: { view, at: [[u, v], ...] }`: sketch points or circle centres in a shown sketch, each read back as "Vertex of …". `end`: `'Through all'` (default) or `'Blind'` with `depth`. `diameter`, `depth` and the counterbore and countersink sizes are mm or text with a variable. Merge scope fills itself with the part the hole goes into; `scope` must match it when given, and is picked when it stayed empty. The feature is named after its size ("Ø 4 mm THRU"). |
| `draft({ faces, neutral, angle, opposite })` | Neutral-plane draft. `faces: { view, at: [[u, v], ...] }`: a point inside each face in that view's plane mm, each read back as "Face of …". `neutral`: a plane's name (default `'Top'`). `angle` in degrees, more than 0 and under 90. `opposite: true` flips the pull direction (the press is checked). |
| `linearPattern({ of, type, direction, distance, count, opposite })` | `of`: part or feature name(s); `type`: `'part'` (default) or `'feature'`. `direction: { view, at: [u, v] }`: a point on a straight edge, read back as "Edge of …". `count` includes the original, and like `distance` can be a variable: `'#teeth'`. A part pattern must add `(count − 1)` parts per part; a feature pattern must not change the part count. |
| `circularPattern({ of, type, axis, count, angle })` | As `linearPattern`, about `axis: { view, at }`, an edge whose axis Onshape uses (a circular edge for its centre). `angle` defaults to 360, spread evenly. |
| `shell({ faces, thickness, opposite })`, `shell({ parts, thickness })` | Open shell: `faces: { view, at: [[u, v], ...] }` are the faces to remove, a point inside each in the view's plane mm, or a list with each view once, as for `fillet`. Each must read "Face of …". `thickness` in mm or text with a variable. The wall is inside the part, or outside it with `opposite: true`. With `parts` whole parts are hollowed, closed all round. The older `faceAt` (viewport px) is unchecked. |
| `mirror({ parts, plane, operation, scope })`, `mirror({ features, plane })` | Parts: a new part each, or `operation: 'Add'` to join the copy to its own part (or to `scope`): draw half, mirror the rest. Features: repeats bosses, cuts or fillets on the other side of their part, in one feature. `plane` is a plane's row name. Remove and Intersect need `scope` (unverified). |
| `split({ parts, plane })`, `split({ parts, surface, keep })`, `boolean({ parts, operation, targets, offset, keep })` | A surface is used up unless `keep: true`. Subtract with `offset: 0.2, keep: true` cuts one part out of another with a printing gap that follows both. The pieces keep the part's name, so rename them last. Union and split verified. Subtract and intersect are verified through `feature('Boolean', { operation: 'Subtract' | 'Intersect', Tools, Targets })`. |
| `renameFeature(from, to)` | Gives a feature, a sketch or a part a name that says what it is. Use the new name from then on, and give no two things the same one, a part and a feature included: they are found by name. A name that a feature or part already has is refused. |
| `massProperties(part)` | `{ ok, volume, area, centre }` for that part alone: `volume` and `area` as Onshape shows them (text), `centre` `[x, y, z]` in mm when the part has a material. A few seconds. If list steps get slow (over 10 s), the tab has been open too long: with no sketch or dialog open, reload it and inject again. `quantity('2937.16815 mm³')` gives the number. |

Building blocks for features without an action: `tool(name)`, `revealRow(name)`, `openDialog()`,
`dialogParam(label)`, `pickInto(label, rows)`, `setNumber(label, value)`, `chooseOption(text)`,
`confirmDialog()`, `cancelDialog()`, `notices()`, `pointAt(vp, x, y)`.

## Any other feature or sketch tool

Ghost Draft does not need an action per feature. For anything on the toolbar (Plane, Chamfer, Hole,
Linear pattern, Loft, Sweep, Draft, Boolean subtract, …):

1. Open the tool once and read its fields: `G.press(G.tool('Chamfer'))`, then `G.describeDialog()` returns
   `[{ label, kind, value | options }]`, where `kind` is `selection`, `number`, `checkbox`, `choice` or `list`.
   Close it with `G.cancelDialog()`.
2. Run it with the labels you saw:
   `await G.feature('Plane', { Entities: 'Top', 'Offset distance': 12, 'Flip normal': true }, { parts: 'same' })`.
   - `selection` takes row names (`'Top'`, `'Part 2'`) and/or viewport points `{ at: [dx, dy] }`.
     The per-pick checks below are unverified live.
     Each point must add exactly one nonempty entry and preserve prior picks. When its label
     is known, use `{ at: [dx, dy], expect: 'Edge of Axle' }` with the exact observed label.
     A point-only request clears previous entries in that field. An empty list clears the
     field. Generic feature confirmation checks entry order and names again. A label cannot
     distinguish different edges that share the same text. Verify geometry independently.
   - A `choice` row with no label (for example Boolean's Union / Subtract / Intersect) can be given any
     key; Ghost Draft finds the row by the option text.
   - `options.parts`: `'more'`, `'fewer'` or `'same'` makes `ok` also check the part count.
   - If Onshape keeps the dialog open (bad input), the result is `ok: false` with the dialog's fields, and
     the dialog is cancelled.
3. To change an existing feature: `await G.editFeature('Plane 1')` (returns its fields), `await G.fill(label, value)`
   for each change, then `await G.finishEdit('Plane 1')`.

Inside a sketch, `await G.draw('Line', [[x1, y1], [x2, y2]])` presses any sketch tool at viewport points,
and `await G.dimensionAt([x, y], [px, py], 25)` (one entity) or `dimensionAt([[x1, y1], [x2, y2]], place, 25)`
(between two) adds a typed dimension. Follow with `constrain` and `sketchState()` as usual.

Always check volumes after a feature that changes solids (`massProperties`) against your own arithmetic,
and re-read `parts()`: Onshape renumbers parts when one is consumed.

## Parts hidden while sketching

The first rectangle, circle or profile in a sketch hides every part (the eye on the "Parts (n)" heading)
and every surface, so a press meant for the sketch cannot take an edge that lies under it. `closeSketch()`
and `cancelSketch()` show them again. To pick a part's edge in the sketch (Use, a dimension to it), call
`await G.restoreParts()` first. `await G.hideParts()` hides them by hand. Parts and surfaces the user hid
stay hidden afterwards. It returns false, and leaves the parts (or the surfaces) as they are, when two of
them have the same name and only one of those shows: nobody could tell later which one to show again.

## Avoid interrupting an open sketch

Unverified live (offline tests only).

Before starting another feature, check `G.actionInProgress()` and `G.inspectDialog()`.
A standalone feature, sketch opener, edit opener, rename, tab action or mass measurement
returns `busy: true` if another such action is in flight. It returns `dialogBlocked: true`
if a feature dialog was already open. Neither case queues the request. Inspect current
state before continuing. Never automatically close a user's dialog. Low-level presses
and in-sketch operations remain available for the active workflow. Avoid concurrent use.

## Diagnose a rejected feature

Unverified live (offline tests only).

Call `G.inspectDialog()` while a feature dialog is open. It reads fields, visible choice
groups with their active options, duplicate field labels and visible notices without
clicking. It returns null when no feature dialog is visible. An empty or multi-value
active list is ambiguous. Notices may predate the current action.

For a failed guarded feature or generic feature, inspect `result.diagnostics` or
`G.planReport(runId).last.diagnostics` if available. These are observations before
cleanup. Check `cancelled` and `cleanupError` before continuing. If cleanup failed,
inspect the current dialog and tree. Never repeat the mutation just to see its fields.
Diagnostics can contain private part names. Redact them before sharing.

## Numeric dialog checks

Pass lengths as numbers in mm or explicit strings. Use strings for angles and counts.
For example, use `'30 deg'` for an angle and `'8'` for a pattern count.
Ghost Draft compares mm, cm, m, in and ft as lengths, deg, degrees with the degree sign
and rad as angles, and bare numeric strings as unitless values. It reads the current field
after entry, then checks generic numbers and extrusion depth again before confirmation.
Relative tolerance is one part per billion. Rounded displays can cause a conservative stop.
Expressions must remain textually identical after trimming. They are never evaluated by
Ghost Draft. These checks do not cover sketch canvas dimension boxes. Unverified live.

## Fully defined sketches

Onshape marks an underdefined sketch with an overlay on its row; Ghost Draft reads it as
`state: 'underdefined'`. To finish fully defined:

- tie the geometry to the Origin (`anchor: 'origin'`, or `constrain('Coincident', [[0, 0], 'Origin'], { mm: true })`);
- say how the shape behaves with constraints, on points in mm: `constrain('Horizontal', [a], { mm: true })`,
  `constrain('Equal', [a, b], { mm: true })`, `constrain('Symmetric', [a, b, 'Right'], { mm: true })` to centre two
  points about a plane, …;
- then type only the sizes that are left, the ones a person would put on a drawing (see
  [designing-parts.md](designing-parts.md), section 4);
- check `await G.sketchState()` is `'defined'` before `closeSketch()`.

## Known limits (see docs/verification.md)

- Crowded views: shapes are drawn with Shift held (no snapping to nearby geometry) and every part is hidden
  while the sketch is open, then shown again by `closeSketch` (`partsShown: true`), without those the user hid.
  Only when two parts have the same name and one of them is hidden, none is hidden: a press can then land on a
  part, so if the sketch stays `underdefined`, tell the user instead of guessing.
- A slot under 16 px across on screen, a circle under 18 or a rectangle under 24 is refused with "Too small on screen to
  pick: zoom in" before anything is drawn. Call `zoomTo({ from, to })` on the area right after `newSketch`; `pxPerMm` in
  its result says what fits. Small holes too far apart for one view go in two sketches, each zoomed in.
- Each plane's named view has its own zoom. Use a `pxPerMm` only on the plane it came from.
- In long feature trees only rows near the visible part exist; `revealRow` scrolls to find them.
- Not verified yet: the Pierce constraint (pick the edge in a view where it is not seen end-on), and
  `createPartStudio`/`renameTab` as functions.
- `constrain` returns `ok: true` when the sketch is still solvable and Onshape did not refuse the picks.
  It cannot see whether the constraint icon appeared: if the geometry did not move as expected, the pick
  missed (a spline's through-point instead of the curve, for example).
- Put a dimension's label at least 35 px from the geometry.
- Tools a narrow window cannot fit are turned on with Onshape's own key, or through its "Search tools" box, automatically.
