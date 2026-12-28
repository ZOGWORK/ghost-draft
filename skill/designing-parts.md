# Designing parts like a person
Read this before you model anything in Onshape through Ghost Draft. It assumes no CAD background. [SKILL.md](SKILL.md) tells you what each action does. This guide tells you what to build and why.

The whole guide in one paragraph: **decide what the part must do, plan it on paper, draw the shape, say how the shape behaves with constraints, then type only the few sizes that a person would want to change.** Finish with fillets, and prove the model by changing a size and checking that it still makes sense.

How to read it:
- For a part that people see or hold, read [design-taste.md](design-taste.md) as well: it is about the look.
- Numbers marked **(S1)** to **(S19)** have a source, listed at the end. Numbers marked **(rule of thumb)** do not.
- "Not run live" means each step uses an action that exists, but nobody has run that exact sequence in Onshape. Do it one step at a time and check each result.
- `G` is `window.GhostDraft`. Sizes are mm. Follow the safety rules in SKILL.md: ask before the first change to a document, work in the "Agent sandbox" tab, delete nothing without asking.

## 1. The procedure
Do these in order. Steps 1 to 4 happen before you touch Onshape.
1. **Say what the part does** in one sentence. "Holds a sensor to a wall." If you can't, ask.
2. **List the interfaces**: everything the part touches (screws, shafts, boards, walls, hands). They fix most sizes.
3. **Sort the sizes**: given, derived from an interface, or chosen by you. Write down the ones you chose.
4. **Write the plan**: process, origin, base feature, variables, ordered feature list with a count. Aim for 10 to 20 features, variables included (rule of thumb). If a simple part needs more than 30, plan again.
5. **Set a budget**: `G.budget(30)`. Then create the variables.
6. **Base sketch**: draw near true size, add geometric constraints, add dimensions last, reach `'defined'`.
7. **Base feature**, then check its volume against your arithmetic.
8. **Main features** (adds, then cuts), each tied to the origin planes or variables, not to small details.
9. **Holes**, then **patterns and mirrors**.
10. **Draft and shell**, if the process needs them. Then **fillets and chamfers**, last.
11. **Name** the sketches, the features and the part (`renameFeature` does all three). If a failed attempt is left in the tree, report it and ask before deleting it.
12. **Flex test**: change a driving variable, check errors, volume and symmetry, then change it back (section 8).
13. **Report** what you built, the sizes you assumed, and anything you couldn't check.

## 2. From the need to a plan
### Ask or assume
Ask only when a wrong guess would make the part useless: the size of the thing it mates with, the screw size, a load that could hurt someone, the process. Assume the rest, choose a sensible value, and report it.

| Question | Why it matters | If nobody answers |
| --- | --- | --- |
| What does it mate with? | Fixes hole positions, bores and pockets | Ask. Don't invent a mating size |
| What load, which direction? | Fixes thickness and rib direction | Assume light hand load and say so |
| How is it made? | Fixes walls, corners, draft, hole sizes | Assume FDM 3D printing for a one-off, and say so |
| How big may it be? | Fixes the envelope | Smallest size that clears the interfaces |
| What will change later? | Fixes which sizes become variables | Overall sizes, thickness, hole size |

If it mates with a **standard part** (a motor size, a bearing, a profile), use that standard's published sizes, list them in your report, and ask the user to check them against the part they have. A size you only remember is an assumption.

**Work outward from the interfaces.** Start with what is fixed and build material around it. A bracket isn't "60 by 40 with some holes". It is "two M5 screws, room for their heads, enough edge material, and a thickness that carries the load". The outline is a result.

**Pick numbers like a designer:**
- Use whole millimetres, and prefer 5s and 10s for overall sizes (rule of thumb). Odd numbers should have a reason.
- Use standard screw, drill and stock sizes. Standard drills save special tooling (S4).
- For a load, do a one-line check. A flat arm held at one end has stress `6·F·L / (b·t²)` and tip movement `F·L³ / (3·E·I)` with `I = b·t³/12` (S12). Doubling thickness cuts stress to 1/4 and bending to 1/8.
- That check isn't a safety approval. If failure could hurt someone, say an engineer must review it.

## 3. Origin, planes and the base feature
**Put the origin where the part is measured from.**

| Part | Origin | Reason |
| --- | --- | --- |
| Symmetric plate, box, cover | Centre of the footprint, on the bottom face | Default planes become the symmetry planes |
| Bracket that seats against something | The corner of the two seating faces | Sizes are measured from the faces that locate the part |
| Turned part | On the axis, at the seating face | The axis is free, and lengths start at the shoulder |
| Part fitted to another part | The shared interface | A change on one side doesn't move the interface |

**Stand the part as it is used.** Z up, bottom on the Top plane, unless the part is symmetric top to bottom: then Top is its middle plane, and half of it lies below. Plane axes are Top (X, Y), Front (X, Z), Right (Y, Z).

**Choose the base feature** by asking which single sketch explains most of the shape:
- Same outline all the way through: **extrude** the outline. An L-bracket is one L, not two plates joined.
- Round about an axis, with two or more diameters: **revolve** half the section, as in example 3. Don't stack discs. One plain disc or ring is an extruded circle.
- Hollow box: extrude the solid outline, then **shell** it. Don't draw inner and outer walls.
- Prefer the view that shows the most detail in one profile. That removes later features.

**Use symmetry early.** If the part is symmetric, centre it on the default planes and use `symmetric: true` when you extrude from a middle plane. A hole at the middle then stays at the middle when the width changes. If you extrude one way and dimension the hole from an edge, it doesn't (S1, S2).

**Feature order** (after the Resilient Modeling groups, S3). Each group may depend on groups above it, never below:
1. Variables and reference planes
2. Base feature
3. Main adds and cuts
4. Holes, bosses, ribs
5. Draft, patterns, mirrors
6. Shell. Put it earlier when bosses or ribs must not be hollowed out, as in example 2
7. Fillets and chamfers, larger radii before smaller

Details in the same group shouldn't depend on each other. If hole B is measured from hole A only because A was nearby, deleting A breaks B.

## 4. Sketching: the part that is usually done badly
### The method
1. **Shape first.** Draw all the lines near true size. In Onshape, the first typed dimension rescales the whole sketch, so a true-size drawing barely moves. Type the overall size first: the same small drawing error on a 5 mm size would shift everything far from it.
2. **Tie it to the origin.** One Coincident or a pair of symmetry constraints.
3. **Say what the lines are**: Horizontal, Vertical, Parallel, Perpendicular, Tangent.
4. **Say what matches**: Equal, Concentric, Symmetric, Midpoint.
5. **Dimension what is left.** Now each remaining number should be a size a person would ask for.
6. **Check** `await G.sketchState()` is `'defined'`.

Why this order: a constraint states a rule that stays true at any size. A dimension states a number that is true today. If two holes should always be the same size, two "5.5" dimensions are two chances to be wrong. One Ø and one Equal isn't.

### Count what is free
Every point can move 2 ways. A circle has 3 freedoms (centre and size). Each constraint or dimension removes some:
- **Removes 1:** Horizontal, Vertical, Parallel, Perpendicular, Equal, Tangent, a point on a line, any dimension.
- **Removes 2:** Coincident of two points, Concentric, Midpoint, Symmetric of two points.

A drawn rectangle has 4 left: width, height and two for position. A person spends the position on symmetry and types two numbers. Four typed numbers is the mark of a tool, not a person.

**Test for each dimension you are about to type:** "Would someone put this number on a drawing?" If not, look for a constraint. A half-width, the distance from a plane to an edge of a centred shape, and a second copy of the same size all fail this test.

### Which constraint or dimension
| Situation | Use | Not |
| --- | --- | --- |
| Shape centred on the origin | Symmetric about the planes, or Midpoint of a diagonal on the Origin | Distances from planes to edges |
| Circle at the origin | Coincident with Origin (`circle({center: [0, 0]})` does this) | Two zero dimensions |
| Level or upright line | Horizontal or Vertical | A 0° or 90° angle, or matching end heights |
| Same-size holes, arcs, sides | Equal, with one dimension on the group | The same number typed on each |
| Hole centred on a rounded end, bolt circle round a bore, nut pocket on its screw hole | Concentric, or the same centre point: `shapes` does this for shapes with the same `center` | Two distances |
| Hole in the middle of a plate | Half the plate's sizes from its edges: `shapes` does this for the plate's own `center` | Its distances from the planes |
| Holes in a row or a column | Horizontal or Vertical between the centres: `shapes` does this for circles with the same `v` or `u` | The same distance on each |
| Line running into an arc | Tangent at both ends of the arc: `profile` does this where the points are smooth | Guessed end points |
| Rounded corner in an outline | Its radius, and Equal for the next corner of that size: `profile` does this | Two distances to the ends of the arc |
| Holes or slots in mirror image | `mirror` in `shapes`, or Symmetric | Both positions dimensioned |
| Two holes about a centre line | Symmetric, plus one spacing dimension between them | Each from an edge |
| Hole in the middle of a side | Midpoint, or Horizontal/Vertical to a centre point | Half the length typed |
| Row of equal holes | `pattern` in `shapes` (one spacing, one count) | A dimension for every gap |
| Bolt circle | `boltCircle` in `shapes`: a pitch circle with a Ø, one hole Ø, Equal. More than about six holes, or a count that can change: one hole, then `pattern` with `around` in the same `shapes`. After the part is made: one hole, then `circularPattern` | X and Y of every hole |
| Vents, spokes, slots or teeth round a centre | One of them, then `pattern` with `around` and one count | An angle for each |
| Four corner holes | `cornerCircles` in `shapes`: one Ø, Equal, and two spacings on a construction rectangle | Eight position dimensions |
| Hole that must clear an edge | Dimension from that edge: `center: [{ of: 0, edge: 'right', by: 8 }, …]` in `shapes` | From an unrelated plane |
| Pocket or window in a plate | The gap to the nearest edges: `{ of: 0, edge: 'top', by: 6 }` in its `center`, or the plate's own `center` for one in the middle | The distance from a plane to its centre |
| Hole that must match another part | Spacing between the holes, matching that part: one hole placed, the next `{ of: 1, by: 20 }` from it | Every hole from the part's edge |
| Overall length, width, thickness | Dimension, usually a variable | Fix |
| Slope or bend | Angle dimension: `{ to: [null, 20], angle: 60 }` in `profile`, with `null` for what follows from it | Two offsets that happen to make it |
| Screw or shaft size | Diameter dimension | Radius |
| Functional inner corner | `sketchFillet` with a radius | Arc drawn by hand |
| Size that depends on another | Expression such as `'#outer - 2 * #wall'` | The worked-out number |
| Sketch won't define | Find the free point and state its rule | Fix, or dimensions added until it turns black |

### What to dimension from
Best first: the feature that does the work (hole to hole, or hole to the face that locates the part), then the origin planes, then a stable edge of the base feature. Never a fillet, chamfer or other late cosmetic edge, because those get edited and removed.

### Under and over defined
- **Underdefined** (blue): something can still move. Find which point, then add the rule it lacks.
- **Overdefined** (red): two rules compete. Remove the last one, usually a dimension. `constrain` and `dimension` undo an addition that can't be solved, so read the `reason` and rethink. Don't try a different number.
- **Defined isn't the same as good.** A sketch pinned by eight plane distances is defined and still breaks when one size changes. The flex test finds this. `sketchState()` can't.
- Don't use **Fix** to finish a sketch. It freezes a point where it happened to land and hides the missing rule.

### Construction geometry, and simple against dense sketches
- Construction lines, pitch circles and layout boxes carry rules without becoming edges. Use `construction: true` on a rectangle, circle or profile in `shapes`.
- One sketch should describe one idea. **Holes in the outline's sketch or in their own?** In the outline's sketch when one extrude makes the whole part, such as a flat plate with holes right through: one sketch and one feature. In their own sketch, cut after the adds, when they also go through something that is added later (a hub, a boss), or stop at another depth. All holes of one depth share a sketch.
- Don't split so far that each hole has its own sketch. That is how trees reach 200 features.
- Keep edge rounding out of sketches. Sketch a radius only when it does a job: a load-bearing root, an outer corner that a shell must follow, or a corner that no edge pick can reach.

## 5. Doing this with Ghost Draft
### What the quick actions do for you
| Action | Good for | Watch out for |
| --- | --- | --- |
| `rectangle({width, height, center})` | Centred shapes: with `u` or `v` at 0 it is held by Symmetric about that plane and stays centred at any size | Off an axis, its nearer edge is placed by a plane distance that keeps the centre where you put it. To hold an edge in place while a width `#w` changes, give the centre as `'#w / 2 + 5 mm'`: that edge is dimensioned 5 mm from the plane and the shape grows away from it. `width`, `height` and `center` take numbers, variables or expressions |
| `circle({diameter, center: [0, 0]})` | Bores and discs on the origin | Away from the origin it is placed by two plane distances. In `shapes`, it lines up with earlier circles instead |
| `profile({points})` | Outlines with a corner on the origin, where distances from the planes are the sizes, and outlines centred on a plane, which are held Symmetric with whole widths. Points take variables and expressions | Equal only for rounded corners: give other equal sizes the same variable. Elsewhere it is placed by plane distances |
| `cornerRadius` on a rectangle | Rounded plates: width, height and one radius for all four corners, each a number or a variable | Corners that a person would round last, as edges, belong in a `fillet`. |
| `mirror`, `pattern` in `shapes` | Matching holes, slots and pockets. A mirrored copy is Symmetric to its original about the plane, a patterned one is held by one count and one spacing, which can be variables (`count: '#n'`, `spacing: '#pitch'`): give sizes to the original only, and change them there. `{ pattern: { of: [1], count: '#n', around: [0, 0] } }` goes round the Origin, `around: 0` round the centre of shape 0 (a bore) and moves with it | `of` lists plain shapes only: a copy of a mirror, of a pattern or of a construction shape is refused, and a pattern of a polygon too. |
| `cornerCircles` in `shapes` | Four matching holes or bosses at the corners of a rectangle: two spacings and one Ø, centred with the rectangle. Two sets with their own spacings can share a centre | `width` and `height` are the spacings between centres, not the plate. Draw them after the plate, with the same `center`: off the Origin they are then measured from its edges and move with it. |
| `boltCircle` in `shapes` | Three or more equal holes round a centre: a pitch Ø and a hole Ø, in the same sketch as the flange's outline and bore | Draw it after the outline, with the same `center`: it is then Concentric to it and moves with it. Give the pitch circle its own variable: it matches the other part, not the flange. Two holes: a circle and its `mirror` |
| `slot`, `polygon` | Slots and hexagons. A slot whose ends mirror each other about a plane is held centred on it. `width` and `diameter` take a number, a variable or an expression, and so do a polygon's `center` and a slot's `from` and `to` | Elsewhere they are placed by plane distances. A slot in a plate goes in `shapes` after the plate, as `{ slot: { center, length, width, along } }`: with the plate's `center`, or `{ of: 0, edge: 'top', by: 10 }`, it is measured from the plate's edges and moves with it. So does `{ polygon: { sides, diameter, center } }`; for a nut pocket give it the `center` of its screw hole, after the hole |

If plane distances are the sizes you want, or nothing will ever change, use the quick action. Otherwise draw the shape and constrain it yourself with the recipe below.

### The setup for hand constraints
Give `constrain` and `draw` points in mm with `{ mm: true }`. `constrain` then checks that something is there before it tries, and `took` says what each press selected:
```js
await G.newSketch('Top');
const mm = { mm: true };
const r = await G.constrain('Horizontal', [[30, 7]], mm);   // r.took: ['Length:36.966mm']
```
`shapes` and the other quick actions, `revolve`'s `axis`, and every edge, face or hole pick take mm too. You never need screen points.
### Centring by symmetry
For a rectangle, `rectangle({ width: '#outer_l', height: '#outer_w', center: [0, 0] })` does it all: two sizes, two Symmetric constraints. For anything else, pick two matching points and then the plane between them:
```js
await G.constrain('Symmetric', [[-35, -16.5], [35, -16.5], 'Right'], mm);  // left and right, about u = 0
```
On Top the zero lines are the rows `'Right'` (u = 0) and `'Front'` (v = 0). On Front use `'Right'` and `'Top'`. On Right use `'Front'` and `'Top'`. Verified live on Top.

### Tips that save failed picks
- Press lines about 30% along. The middle can sit on a plane's line, and the wrong thing gets picked.
- `constrain` returning `ok` doesn't prove that it took the right thing. Read `took`: the length or point should be the one you meant. Then the state, then the flex test.
- **When to zoom.** In a tab with other parts, or for a part with details under about 5 mm, call `await G.zoomTo({ from: [0, -20], to: [50, 20] })` right after `newSketch`, with two corners of the area you will draw in and some room for labels (about a quarter more on each side). In an empty tab with a part of one size it isn't needed. Circles under 18 px across are refused, and the reason says to zoom. The Origin always stays in view.
- `draw` snaps to what is near, which often adds the Horizontal, Vertical or Coincident that you want. In a tab with other parts it can also snap to them: call `hideParts()` after `newSketch` (shapes do that by themselves).
- `fillet` and `chamfer` take edges from one view, or from a list of views, in one feature. Put edges of the same size in one feature. Edges seen end-on or hidden can't be picked. If another part is in the way, use `showOnly`: it hides the other parts, not sketches or planes, and needs the part to exist.
- Pick a round edge away from where the planes cross it: at 30° or 45°, `[r * 0.866, r * 0.5]`, not at `[r, 0]`. A side edge seen as a line is picked anywhere along it that isn't on `u = 0` or `v = 0`.
- `hole`, `fillet` and `chamfer` sizes take a number or text with a variable in it, such as `'#hole_d'` or `'#thk / 4'`.
- `hole` goes the way that an extrude from the same sketch goes. When the part is on the other side, give `opposite: true` and `scope`.
- To change a size later, edit the dimension it has instead of adding a feature. Shapes return `labels` (`{ of, value, mm, label }`): give `label`, and `mm` as `from`, to `editDimension`.
- Expressions work in `extrude` depth, `dimension` value, every size of a shape (width, height, diameter, a slot's `length` and `width`, `count`, `spacing`, `cornerRadius`), and positions: the `center` of any shape and the `from` and `to` of a slot. `center: ['#width / 2 - 8 mm', 0]` keeps a hole 8 from the edge at any `#width`, on a plate that is centred; `{ of: 0, edge: 'right', by: 8 }` does it on any plate. Give plain numbers in a sum a unit: `- 8 mm`, not `- 8`.
- A cut from the plane that a part stands on goes into the part by itself: Remove runs against the plane's normal, and is turned round when it misses (`flipped: true` in the result). No `flip` needed.
- Give `operation` and `scope` on every extrude. Without them a growing body can merge with its neighbour.

## 6. Parametric intent
- **Make a variable** for a size that a person would change or that appears twice: overall sizes, wall, screw hole, hole spacing. Four to eight that a person would change is normal (rule of thumb), and a few more that are worked out from them and used more than once. Don't make one for every number.
- **Name by purpose**: `wall`, `hole_d`, `base_len`. Not `d1`, and never a name that contains the value.
- **Derive, don't repeat**: `outer_l = '#inner_l + 2 * #wall'`. Order matters. A variable must come before its use.
- **Refer to things that won't vanish.** Best to worst: origin and planes, variables, base sketch, base faces, detail edges. A reference to a deleted edge fails.
- **Use the end that states the intent.** A hole through the part is `end: 'Through all'`. A blind cut that is just deep enough today fails when the part gets thicker.
- **Predict each change.** Before you build, say aloud what should happen when the main size grows by half. Do the holes follow the edge, keep their spacing, or stay centred? That answer picks the constraint.

## 7. Finishing features and default sizes
### How to use each one
- **Holes**: through where possible. `hole()` for fixed sizes with counterbores and countersinks. Don't model threads unless the part is 3D printed. State the thread and drill size in your report instead.
- **Bosses**: a circle on the same sketch plane as the base, extruded with Add. Let it overlap a wall slightly. Never let it just touch, because a contact of zero thickness isn't valid solid geometry.
- **Ribs**: thinner than the wall, running in the direction of the load. Sketch only its free edge, one open line from wall to floor (`profile({ points, open: true })`), on a plane through the middle of the rib, and use `rib({ sketch, parts, thickness })`. It follows the walls when they move, if the line's ends are tied to the same variables.
- **Draft**: for moulded parts, before fillets. Not needed for machined or printed parts.
- **Shell**: outer corners must be rounded first if you want a uniform wall at the corners.
- **Patterns and mirrors**: model one, repeat the feature. `mirror({ features, plane })` repeats a boss or a cut on the other side, and `mirror({ parts, plane, operation: 'Add' })` turns half a part into a whole one that stays symmetric. Holes in one sketch are simpler with the sketch `mirror`.
- **Fillets**: inner corners for strength, outer edges for hands. Larger first. Group equal radii in one feature.
- **Which view shows an edge**: one where it is seen as a line, not end-on, with nothing in front of it, since the nearest edge is picked. Upright edges show in Front and Right, not in Top. For the far side there are `'Back'`, `'Left'` and `'Bottom'`, with the same `[u, v]` as Front, Right and Top. A block's four upright corners are two from Front and two from Back, in one feature. Don't mirror a fillet by itself: Onshape refuses that.
- **Chamfers**: on edges that lead a screw or shaft in, and on the edges that lie on the print bed. A chamfer on an edge that later cuts will break up (the rim of a knob before its grip grooves) is one pick when it comes first, and one for every piece when it comes after.

### Default sizes
| Item | Value | Source |
| --- | --- | --- |
| Clearance hole, medium fit (use this; for a printed part add the correction below, so M3 is 3.65) | M2 2.4, M2.5 2.9, M3 3.4, M4 4.5, M5 5.5, M6 6.6, M8 9, M10 11, M12 13.5 | S5 |
| Clearance hole, fine / coarse fit | M3 3.2/3.6, M4 4.3/4.8, M5 5.3/5.8, M6 6.4/7, M8 8.4/10 | S5 |
| Tap drill, coarse thread | M3 2.5, M4 3.3, M5 4.2, M6 5.0, M8 6.8, M10 8.5 | S6 |
| Socket head, diameter × height | M2 3.8×2, M2.5 4.5×2.5, M3 5.5×3, M4 7×4, M5 8.5×5, M6 10×6, M8 13×8 | S7 |
| Counterbore | Head diameter + 1, head height + 0.5 | rule of thumb |
| Hole spacing | Centre to edge 2× diameter, never under 1.5×. Centre to centre 4× in loaded joints | S8 |
| CNC wall and tolerance | Wall at least 0.8 metal, 1.5 plastic. Expect about ±0.1 | S4 |
| CNC pocket and hole | Pocket depth up to 4× width, inside corner radius at least 1/3 of depth. Hole depth 4× diameter preferred, 10× is typical | S4 |
| FDM wall | 0.4 nozzle: 0.9 for two lines, 1.35 for three, 1.8 for four. Enclosures 2 or more | S9, S10 |
| FDM moving gap, on each side (twice that on a diameter) | 0.3 or more. 0.5 around parts inside an enclosure | S9, S10 |
| Hole that a turning shaft passes without touching | Shaft + 1, so 0.5 on each side | from the gap above |
| Vent slots | 2 to 4 wide, with at least 2 of material between them and to the next feature. Where a finger must not reach a fan or live parts, ask which standard applies | rule of thumb |
| FDM hole correction | + 0.25 for clearance, − 0.25 for screws that bite plastic | S10 |
| FDM overhang | Up to 45° without support. Bridges under 5 | S11 |
| Wall round a printed screw hole | At least 1× screw diameter | S10 |
| Screw that cuts its own thread in plastic | At least 2× its diameter deep in the plastic. In moulded parts a boss of 2× its diameter or more | S16 |
| Printed knob on a D-shaft | Shaft + 0.15 to 0.25. Print a test piece: it depends on the printer | S17 |
| Opening for a cable's plug | Measure the plastic grip, not the metal tip, + 0.5 all round, or bring the socket flush with the outside. USB-C: the socket's own mouth is 8.34 × 2.56, and every cable's grip is much larger | S18 |
| Snap-fit clearance | 0.5 FDM, 0.3 SLS and SLA | S13 |
| Heat-set insert hole | Insert outside diameter − 0.3, and 1 deeper than the insert. Follow the insert's datasheet | S14 |
| Moulded wall | Uniform. ABS 1.14 to 3.56, PC 1.02 to 3.81, PP 0.89 to 3.81 | S15 |
| Moulded draft and ribs | Draft 2° for most faces, 0.5° at the very least. Ribs 0.5× wall thick, up to 3× wall high | S15 |
| Outer edge break; hand-held corner | 0.5 to 1; radius 3 to 5 | rule of thumb |

If a supplier, a datasheet or the user gives a different number, use theirs.

## 8. Checking
**Does it meet the need?** Go back to the interface list and check each line: hole size, spacing, head room, tool access, envelope, fit with the mating part.

**Does the arithmetic match?** Work out the volume after each main feature and compare it with `G.quantity((await G.massProperties(part)).volume)`. A picture can't show a hole that stopped 1 mm short.

**Does it survive change?** The flex test finds what `'defined'` can't. `flexTest` sets a variable to another size, checks the parts, and always sets it back:
```js
const r = await G.flexTest({ name: 'width', value: 60, parts: 'Part 1', centred: 'y', volumes: 33733.34 });
// r.ok, or r.reason: 'Part 1 did not stay centred: its centre of mass moved from y = 0 to 10 mm'
```
- `centred` names the axes along which the part should stay put (`'x'`, `'y'`, `'z'` or a list). This is the check that volume can't make: a plate that slides off centre has the same volume. It needs a material on the part, because Onshape shows no centre of mass without one: `await G.assignMaterial({ part: 'Part 1', material: 'Aluminum - 6061' })`, with the material that you planned for (`'ABS'` for a printed part whose plastic is not known).
- `volumes` is your own arithmetic for the new size. Leave it out only if you can't work it out.
- If `r.restored` is false, the model is still at the test size. Set it back before you do anything else.

A count is flexed the same way, `flexTest({ name: 'n', value: 12, … })`: the unit is taken from the variable.

Test each main variable up and down, for example by 10% and then 50%. A variable that is worked out from others is refused: test the ones that it is worked out from.

**Is the tree clean?** Names say what things are. No failed, duplicate or unused features. The count is near the plan.

### Self-check list
- [ ] I can say what the part does in one sentence, and I listed every assumed size.
- [ ] The origin is at the symmetry centre or the locating face, and the base feature explains most of the shape.
- [ ] Every sketch reads `'defined'`, and none uses Fix.
- [ ] Centred things are centred by a constraint, not by half-size numbers.
- [ ] Equal things share one dimension, and every dimension is a number that someone would put on a drawing.
- [ ] Through holes use Through all, with a scope.
- [ ] Edge distance, wall and clearance match the table for the process.
- [ ] Fillets and chamfers are last, grouped by size, and no sketch depends on them.
- [ ] Volumes match my arithmetic. The flex test passed, and the variables are restored.
- [ ] A simple part is at or under 30 features, and each feature is named.

## 9. Worked example 1: L-bracket with mounting holes
**Request:** "A bracket to hold a small sensor to a wall. M5 screws." **Reasoning.** Two faces do the work: the back seats on the wall and the bottom carries the sensor. Two M5 screws each way stop it turning. The M5 clearance hole is 5.5 (S5) and the head is Ø8.5 (S7). Edge distance is at least 2 × 5 = 10, and spacing 4 × 5 = 20 (S8), so the width is 10 + 20 + 10 = 40. Each leg is 50 long, so a hole 36 from the corner has 14 to the free end and room for the head. Assume 6 mm aluminium and 50 N at the tip. The lever is 44, so stress is 6 × 50 × 44 / (40 × 36) = 9.2 MPa and the tip moves about 0.03 mm. That is a rough check, and plenty. In a printed plastic with E near 2 GPa (assumed), it moves about 1 mm.

**Origin and base:** outer corner of the L at the origin, where both seating faces meet. One L on Front, extruded symmetric, so the Front plane is the symmetry plane. **Variables:** `thk` 6, `base_len` 50, `wall_len` 50, `width` 40, `hole_d` 5.5.

**Base sketch:** six lines, so 12 freedoms.

| Rule | Why | Removes |
| --- | --- | --- |
| Corner Coincident with Origin | Both seating faces are the datum | 2 |
| Three Horizontal, three Vertical | Legs are square to each other | 6 |
| Dimensions `base_len` and `wall_len` | The sizes that a person would change | 2 |
| Dimension `thk`, once for each leg | One variable, so one thickness for both | 2 |

```js
await G.newSketch('Front');
await G.zoomTo({ from: [0, 0], to: [50, 50] });
await G.profile({ points: [[0, 0], ['#base_len', 0], ['#base_len', '#thk'], ['#thk', '#thk'], ['#thk', '#wall_len'], [0, '#wall_len']] });
await G.sketchFillet({ at: [[6, 6]], radius: 6 });    // the loaded root
const base = await G.closeSketch();
await G.extrude({ sketch: base.made[0], depth: '#width', symmetric: true, operation: 'New' });
```
`profile` adds every rule in the table and reads each corner back. By hand it is `draw`, `constrain` and `dimension`. The root radius is sketched for two reasons: it carries load, and later its 3D edge is hidden behind other edges in every view that `fillet` can use.

**Holes:** each pair is one circle and its mirror, so the pair can't drift off centre.

```js
await G.newSketch('Top');
await G.zoomTo({ from: [0, -20], to: [50, 20] });
await G.shapes([{ circle: { diameter: '#hole_d', center: [36, -10] } }, { mirror: { of: [0], about: 'v' } }]);
const h1 = await G.closeSketch();
await G.extrude({ sketch: h1.made[0], operation: 'Remove', end: 'Through all', scope: 'Part 1' });
```
Do the same on Right with `center: [-10, 36]` and `about: 'u'`. The 36 is measured from the seating corner on purpose: longer legs won't move the holes. Through all from the origin plane must cut only the intended leg, so check the volume. Zoom in on the leg before you draw the holes: on a small screen a Ø5.5 circle is otherwise refused as too small.

**Finish:** round the four outer corners by 6 with one fillet: `edges: [{ view: 'Right', at: [[-20, 3], [20, 3]] }, { view: 'Top', at: [[3, -20], [3, 20]] }]`. Another edge lies behind each of these, and the nearest is the one picked. In a tab with other parts, call `showOnly('Part 1')` first so that nothing stands in front, and `showAgain()` after.

**Tree, 12 features:** 5 variables, base sketch, extrude, base-hole sketch, cut, wall-hole sketch, cut, fillet.

**Checks:** body 22,869.03 mm³, holes remove 570.20, corners remove 185.42, final **22,113.41**. Set `thk` to 8 and expect **28,741.54**. Run live from start to finish: 13 features, 22,113.41 at the end and 28,741.54 with `thk` 8, both as computed. (That run drew the base sketch by hand, with Equal for the second thickness, and used two fillets. The `profile` above was run on its own, with its fillet, and a fillet from several views on another part.) Both thicknesses must change and the back must stay on the wall plane. Change `width` to 60: the holes stay 20 apart and centred.

## 10. Worked example 2: printed enclosure with lid
**Request:** "A box for a 60 × 40 × 20 electronics module, with a lid." **Reasoning.** Assume FDM. Wall 2 (S10). The module needs 0.5 around it (S10), so the inside is 41 wide. The lid needs four M3 screws. Bosses beside the module's ends keep the box narrow, and that makes the inside 78 long. Pilot hole 3 − 0.25 = 2.75 (S10), and at least 3 of plastic round it (S10), so the boss is Ø9. Lid holes: 3.4 + 0.25 = 3.65. Base height is 2 floor + 20 module + 0.5 clearance + 2 lid lip + 0.5 spare = 25.

**Origin and base:** centre of the footprint, bottom on Top. Extrude solid, shell from the top. **Variables:** `inner_l` 78, `inner_w` 41, `wall` 2, `base_h` 25, `outer_l` `'#inner_l + 2 * #wall'`, `outer_w` `'#inner_w + 2 * #wall'`, `boss_dx` `'#inner_l - 8 mm'`, `boss_dy` `'#inner_w - 8 mm'`, `lip_l` `'#boss_dx - 10 mm'`, `lip_w` `'#inner_w - 0.6 mm'`. So the outside is 82 × 45, and the bosses are 70 × 33 apart. Each boss overlaps the walls by 0.5 instead of just touching them, and clears the module by 0.5.

**Outline sketch:** `rectangle({ width: '#outer_l', height: '#outer_w', center: [0, 0], cornerRadius: 5 })`. Four freedoms: two go to symmetry, two to sizes. The radius is in the sketch because the shell must follow it, which gives an inside radius of 3 and an even wall.

**Extrude and shell:**

```js
await G.extrude({ sketch: 'Base outline', depth: '#base_h', operation: 'New' });   // renamed from 'Sketch 1'
await G.shell({ faces: { view: 'Top', at: [[0, 0]] }, thickness: '#wall' });  // opens the top face
```
**Boss sketch on Top:** four circles on the corners of a construction rectangle that has the two spacings.

```js
await G.newSketch('Top');
await G.shapes([{ cornerCircles: { width: '#boss_dx', height: '#boss_dy', diameter: 9, center: [0, 0] } }]);
```
One Ø9 sizes all four, and the spacings follow `inner_l` and `inner_w`, so the bosses stay in the corners when the box grows. Extrude with `operation: 'Add'`, depth `'#base_h'`, scope the base.

**Rim plane:** `offsetPlane({ name: 'Rim', from: 'Top', offset: '#base_h' })`, then `newSketch('Rim')`. The code accepts a variable here, but that hasn't been run live, so check that the returned `at` is 25.

**Pilot holes and lid:**

- Marker sketch on Rim with the same rules as the bosses, then `hole({ diameter: 2.75, end: 'Blind', depth: 12, … })`. If the volume doesn't drop, the hole went upward: use `opposite: true`.
- Lid outline on Rim, same recipe as the base. Extrude 2.5, `operation: 'New'`.
- Lip: `rectangle({ width: '#lip_l', height: '#lip_w', center: [0, 0] })`, 60 × 40.4. That is 0.3 a side (S9) and passes between the bosses. Extrude 2 with `flip: true`, `operation: 'Add'`, and scope the lid only.
- Lid holes: marker sketch, `hole` Ø3.65 Through all, scope the lid.
- Chamfer the bottom outside edge by 0.6 for the print bed (view `'Bottom'` at `[[20, -22.5]]`: from the front it lies on the line of the Top plane), and the lid's top edge.

**Tree, 26 features:** 10 variables, base sketch, extrude, shell, boss sketch, bosses, plane, pilot sketch, pilots, lid sketch, lid, lip sketch, lip, lid-hole sketch, lid holes, 2 chamfers. That is two parts, still under 30.

**Checks** (computed, before chamfers): block 91,713.50, after shell 18,337.19, with bosses 23,891.83, pilots remove 285.10. Lid with lip and holes 13,914.71. Set `inner_l` to 88 and expect base with bosses 25,711.83 and lid 15,847.71. The bosses must stay in the corners and the lip must stay centred. The holes should follow, because they sit on the marker sketches. No ports, vents or module mounts are modelled: ask where they go.

## 11. Worked example 3: turned flanged bushing
**Request:** "A bushing for a 12 mm shaft that bolts to a plate." **Reasoning.** It is round, so revolve one half section. The bore is nominally 12. A running fit needs a tolerance, so ask for the shaft's size and fit, and report 12.00 as nominal. Hub Ø30 gives a 9 mm wall. Four M5 screws on a Ø44 circle: the hole radius is 22, so an Ø8.5 head starts at 17.75 and clears the hub at 15. Flange Ø64 leaves 10 to the edge, which is 2 × 5 (S8). Flange 8 thick, total height 30.

**Origin and base:** axis on Z, seating face of the flange on Top. Half section on Front. **Variables:** `bore_d` 12, `hub_d` 30, `flange_d` 64, `flange_t` 8, `total_h` 30, `pcd` 44, `hole_d` 5.5.

**Section sketch:** the closed half section, six points from the bore outwards, and the axis as a construction line. Half diameters are typed as halves of a variable, because shafts and bores are bought and measured by diameter:
```js
await G.newSketch('Front');
await G.zoomTo({ from: [-5, -5], to: [40, 35] });
await G.shapes([
  { profile: { points: [['#bore_d / 2', 0], ['#flange_d / 2', 0], ['#flange_d / 2', '#flange_t'],
    ['#hub_d / 2', '#flange_t'], ['#hub_d / 2', '#total_h'], ['#bore_d / 2', '#total_h']] } },
  { profile: { points: [[0, 0], [0, '#total_h']], open: true, construction: true } },     // the axis
]);
await G.sketchFillet({ at: [[15, 8]], radius: 2 });     // the loaded inner corner
const s = await G.closeSketch();
await G.revolve({ sketch: s.made[0], axis: { view: 'Front', at: [0, 20] }, operation: 'New' });
```
`profile` gives these rules, and by hand they would be the same:

| Rule | Why | Removes |
| --- | --- | --- |
| Three Horizontal, three Vertical | Faces square to the axis | 6 |
| Bottom edge on the Top plane | This is the seating face | 1 |
| Three half diameters, flange thickness, height | The real sizes | 5 |

The axis point `[0, 20]` is on the line and away from its ends. A solid shaft needs no extra line: its half section closes along `u = 0`, and that side is the axis. For a groove, draw its section and an axis line in a new sketch, and revolve it with `operation: 'Remove'` and `scope`.

**Bolt holes:** one sketch on Top, `shapes([{ boltCircle: { count: 4, pitchDiameter: '#pcd', diameter: '#hole_d', center: [0, 0] } }])`, then Remove, Through all. Where the count itself will change, repeat one hole round the Origin in that sketch instead, still one sketch and one cut:
```js
await G.shapes([{ circle: { diameter: '#hole_d', center: ['#pcd / 2', 0] } },
  { pattern: { of: [0], count: '#n', around: [0, 0] } }]);
```
**Finish:** one 1 mm chamfer on three edges from Top: hub `[10.607, -10.607]`, bore `[4.243, -4.243]`, flange `[22.627, -22.627]`. All are at 45°, clear of the planes and the holes.

**Tree, 12 features:** 7 variables, section sketch, revolve, hole sketch, cut, chamfer.

**Checks** (computed): revolve 37,977.20, holes remove 760.27, chamfers remove 165.46, final **37,051.48**. Set `flange_d` to 70 and expect **42,093.74**. The bolt circle must stay at 44, because it matches the plate and not the flange.

## 12. Worked example 4: GT2 belt pulley
Built live 2026-12-28. **Request:** "A 20 tooth GT2 pulley for a 6 mm belt on a 5 mm shaft." **Reasoning.** The belt fixes the teeth, so nothing about them is a choice. Pitch 2, and the pitch line lies 0.254 outside the pulley (S19), so the outside diameter is `n * 2 / PI - 0.508`: 12.224 for 20 teeth. Never round it, and never scale a pulley to another tooth count.

A groove is 0.75 deep with a round bottom of radius 0.555 and straight sides (S19). That is a slot pointing at the axis, 1.11 wide, its inner centre 0.195 inside the outside diameter. It runs out past the edge so that the cut is open. Real pulleys also round the lip of each groove slightly, which this leaves out, so print or cut a test piece with the real belt.

**Variables:** `gt_n` 20 (Number), `gt_belt_w` 7 (belt + 1), `gt_bore_d` 5, `gt_hub_h` 7, `gt_od` `'#gt_n * 2 mm / PI - 0.508 mm'`, `gt_flange_d` `'#gt_od + 3.8 mm'`. One revolve makes the hub, the belt seat and the flange:
```js
await G.newSketch('Front');
await G.zoomTo({ from: [-3, -3], to: [14, 18] });
await G.shapes([
  { profile: { points: [['#gt_bore_d / 2', 0], ['#gt_flange_d / 2', 0], ['#gt_flange_d / 2', '#gt_hub_h'], ['#gt_od / 2', '#gt_hub_h'],
    ['#gt_od / 2', '#gt_hub_h + #gt_belt_w'], ['#gt_flange_d / 2', '#gt_hub_h + #gt_belt_w'],
    ['#gt_flange_d / 2', '#gt_hub_h + #gt_belt_w + 1 mm'], ['#gt_bore_d / 2', '#gt_hub_h + #gt_belt_w + 1 mm']] } },
  { profile: { points: [[0, 0], [0, '#gt_hub_h + #gt_belt_w + 1 mm']], open: true, construction: true } },
]);
const s = await G.closeSketch();
const body = await G.revolve({ sketch: s.made[0], axis: { view: 'Front', at: [0, 4] }, operation: 'New' });
```
The teeth are one slot and one count, cut only through the belt seat:
```js
await G.offsetPlane({ name: 'Tooth start', from: 'Top', offset: '#gt_hub_h' });
await G.newSketch('Tooth start');
await G.zoomTo({ from: [-8, -8], to: [8, 8] });
await G.shapes([
  { slot: { center: [0, '#gt_od / 2 + 0.2025 mm'], length: 0.795, width: 1.11, along: 'v' } },
  { pattern: { of: [0], count: '#gt_n', around: [0, 0] } },
]);
const t = await G.closeSketch();
await G.extrude({ sketch: t.made[0], depth: '#gt_belt_w', operation: 'Remove', scope: body.newParts[0], flip: true });
```
`flip: true` matters: a Remove goes down from its plane by itself, here into the hub. That is a valid part with no error, and only the volume (1,881.43) shows it.

**Checks**, computed and read live: before the teeth 2,140.45, the 20 grooves remove 96.73, final **2,043.71**. `gt_n` at 24 gives **2,955.55**. Then add the set screws, and a small chamfer inside the flange to lead the belt in. This one has a flange on one side only.

**Other belts:** the method is the same, the groove isn't. Take pitch, pitch line offset and groove shape from the belt maker's drawing or the user, and don't use the belt's own tooth as the groove. HTD 5M is not here because no source for its groove could be read, and two that give parts of it disagree.

## 13. Common mistakes
| Mistake | What goes wrong | Do this |
| --- | --- | --- |
| Dimensioning everything until it turns black | One change breaks symmetry and matching sizes, and centred shapes slide | Constraints first, then few dimensions |
| Starting to draw at once | Wrong base feature, long tree | Write the plan and the count first |
| Building from joined boxes, or one sketch and cut for every hole | Tree of 100 or more, with seams | One profile and one extrude. One sketch per hole depth, or a pattern |
| Same number treated as the same purpose | Changing the screw hole also changes a vent. Ghost Draft adds Equal to circles of equal diameter in one `shapes` call | `equal: false` on the vent, or a variable of its own. `align: false` when it is level with them only by chance |
| Fillets early or in the base sketch | Later features lose their edges | Fillets last |
| Using Fix, or accepting an underdefined sketch | Hidden freedom, surprises later | Find the free point |
| Trusting a screenshot or one `ok` | Holes that miss or stop short | Check the volume after each main feature |
| Retrying a failed step again and again | Leftover features and wrong references | Read the reason, check the tree, change the plan |

## Sources for the numbers
The clearance holes come from an Indian standard that is identical to ISO 273:1979.

- **Modelling method:** S1 [Onshape, Mastering 3D Modeling](https://www.onshape.com/cdn-files/5ebb93c661cf3bc483239fe9f3208eeb771ba130.pdf); S2 [MIT 2.972, solid modelling](https://web.mit.edu/2.972/www/solid_modeling.html); S3 [Resilient Modeling review](https://blogs.sw.siemens.com/solidedge/review-of-resilient-modeling/).
- **Machining, holes and loads:** S4 [Hubs, CNC design](https://www.hubs.com/knowledge-base/how-design-parts-cnc-machining/); S5 [ISO 273 values, from the identical IS 1821](https://law.resource.org/pub/in/bis/S01/is.1821.1987.pdf); S6 [Tap drill sizes](https://en.wikipedia.org/wiki/List_of_drill_and_tap_sizes); S7 [MISUMI, socket head sizes](https://us.misumi-ec.com/blog/metric-socket-head-cap-screws-dimensions/), [ISO 4762 table](https://fasten.it/norms/norm/din_en_iso_4762); S8 [NASA Fastener Design Manual](https://ntrs.nasa.gov/api/citations/19900009424/downloads/19900009424.pdf); S12 [Cantilever formulas](https://www.engineeringtoolbox.com/cantilever-beams-d_1848.html).
- **Printing:** S9 [Prusa, modelling for printing](https://help.prusa3d.com/article/modeling-with-3d-printing-in-mind_164135); S10 [Hubs, printed enclosures](https://www.hubs.com/knowledge-base/enclosure-design-3d-printing-step-step-guide/); S11 [Hubs, FDM design](https://www.hubs.com/knowledge-base/how-design-parts-fdm-3d-printing/); S13 [Hubs, snap-fits](https://www.hubs.com/knowledge-base/how-design-snap-fit-joints-3d-printing/); S14 [UW-Madison, heat-set inserts](https://medesignlab.me.wisc.edu/?p=162), [CNC Kitchen](https://www.cnckitchen.com/blog/tipps-amp-tricks-fr-gewindeeinstze-im-3d-druck-3awey).
- **Fits and openings:** S16 [TR Fastenings, thread engagement](https://www.trfastenings.com/Knowledge-Base/Fasteners-for-Plastic/Plas-Fix-45-installation), [and boss size](https://trfastenings.com/knowledge-base/fasteners-for-plastic/plas-tech-30-20-technical-information); S17 [Qidi, printed knobs](https://qidi3d.com/blogs/print-lab/3d-printed-knob-fit-problems-solutions); S18 [USB-C](https://en.wikipedia.org/wiki/USB-C).
- **Belt pulley:** S19 [NopSCADlib, belts](https://github.com/nophead/NopSCADlib/blob/master/vitamins/belts.scad) [and pulleys](https://github.com/nophead/NopSCADlib/blob/master/vitamins/pulley.scad), an open-source model of the groove, not the belt maker's drawing.
- **Moulding:** S15 [Protolabs, moulding](https://www.protolabs.com/services/injection-molding/plastic-injection-molding/design-guidelines/), [Hubs, moulding](https://www.hubs.com/guides/injection-molding/).
