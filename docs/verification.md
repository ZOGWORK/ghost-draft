# Live verification

An action is **verified** only after it ran in a real Onshape Part Studio and Ghost Draft's own read-back
matched what was asked (AGENTS.md rule 6). Unit tests do not count.

## Offline bundle integration

The cylinder test in test/bundle.test.js runs the built script in jsdom. The event
handlers in test/fixtures/cylinder-page.js simulate a sketch, dimension, constraint,
two renames, extrusion and mass panel on top of the sanitized Part Studio fixture.
The success case checks viewport offsets, typed values, selected rows and the final
report. Failure cases inspect which dialogs were committed if anchoring failed, depth
reset or volume disagreed. A duplicate run ID must not commit a second edit.

The test supplies synthetic geometry responses and an accelerated clock. It cannot
verify Onshape rendering, timing, constraint solving, actual volume or live selectors.
No action changes verification status based on this test.

## A third design by a fresh model, and revolve in mm (0.90.0)

Live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows, 315 features and 86 parts before it. A new Opus 5.6 agent had only
`skill/SKILL.md` and `skill/designing-parts.md`, and wrote the plan and the script for a vented motor cover: Ø60 × 3 plate, Ø16 hub 10 high,
Ø6 bore, eight 4 mm slots as a pattern round the Origin with `#vc_slot_n` as its count, four M3 holes on a Ø50 bolt circle. Volumes in mm³.

| Step | Result |
| --- | --- |
| eight variables, plate | 8482.30016, computed 8482.300 |
| hub | 9889.73367, computed 9889.734 |
| openings: bore, slot, pattern, bolt circle in one sketch | `defined`, 204 s, and the cut leaves 8620.44701, computed 8620.447 |
| edge break, material, ten flex tests | not run: Onshape signed out during the edge break |

The script did not run through in one go. What stopped it:

- `#m3Clear` is not in that Part Studio. The mistake was in the task given to the agent, not in its script. The hole got a variable of its own,
  `vc_screw_d`. The unknown name was reported after 44 s, now read through the filter box.
- "Could not read the calibration line" once, zoomed out from the slot. It did not come up again in two further runs, so the new way through it
  (the length of the line itself) is only tested on a made-up page.
- The label of the slot's distance covered a corner of one copy. All copies were read twice, about 80 s each time, and a pattern that was right was
  undone. With one copy read in full and a point of each other, the same sketch passed at the first try.
- The page was reloaded to stop that run. Onshape kept the half drawn sketch as a feature, and the parts hidden for it stayed hidden.

The rest was run live 2026-12-27 in the same Part Studio, 332 features and 87 parts before it. The bushing is the revolve example of the design guide, with
`bu_` before its variable names. Volumes in mm³.

| Step | Result |
| --- | --- |
| `variable` with a name that is there (`vc_slot_n`) | refused with its value, 8; still 332 features |
| `flexTest` on that count, 8 to 10, without `type` | 8620.44701 to 8401.04878, computed 8401.049; back to 8620.44701; 23 s |
| section sketch: profile, axis, sketch fillet | `defined` |
| `revolve`, `axis: { view: 'Front', at: [0, 20] }`, New, before the change below | refused: the press took `Edge of Sketch 5`. Nothing was made |
| the same after it | `Revolve 1`, 37977.20306, computed 37977.20; `sketchesHidden: ['Sketch 5']`, shown again; 21 s |
| `revolve`, Remove, scope the bushing: a groove 3 wide, Ø30 to Ø26 | `Revolve 2`, 37449.41541, computed 37449.415; 23 s |

Sketch 5 is an old sketch on Right that shows. In the Front view it is edge-on along the axis, and its line was taken first. It is now hidden for the
pick, through its row's menu: the eye of a sketch's row only comes with a real pointer.

Not run live: `revolve` with Add or Intersect, the bolt holes, chamfer and `flange_d` change of the bushing example, and the sign-out message in a real
sign-out.

## Inputs, sketch text and printing gaps (0.94.0)

Live 2026-12-31 and 2027-01-01, Edge on macOS, in a new document made for it: a team number plate of two parts, 42 features, none failing.

| Call | Result |
| --- | --- |
| `configInput` Text, Integer (4 to 8) and three Length inputs | all listed in the panel; a changed value rebuilds the plate |
| `sketchText({ text: '#Team_number', height: '#number_height' })` | `defined`; centred; the digits follow the input |
| `variable({ name: 'number_width', measure })` on the text box | 241.35 mm for 33950; follows the number |
| `boolean` Subtract, `offset: '#print_gap'`, `keep: true` | both parts stay, 0.2 mm between them |
| `linearPattern` with `distance: '#magnet_spacing'` | 2 to 4 magnets a side |
| `variable` with `#magnets_per_side > 2 ? … : …` | refused before, though set; reads back now |

The inputs changed, and the volumes read each time (mm³, backplate and team plate), no failing feature:

| Number | Magnets | Corner | Backplate | Team plate |
| --- | --- | --- | --- | --- |
| 33950 | 4 × Ø10 × 2 | 3 | 86102.95864 | 42811.68121 |
| 7 | 8 × Ø10 × 2 | 8 | 43806.96306 | 33830.32174 |
| 20486 | 8 × Ø6 × 2 | 1 | 87516.57497 | 41420.41166 |
| 17 | 4 × Ø20 × 3 | 1 | 58947.06584 | 40230.02839 |

Not run live: `configInput` Angle and Real, `sketchText` off the Top plane. The plate was not printed. With the variables in a closed folder, `lengthNow('#wall')` says that
there is no such variable: the rows are not in the page then.

## View only documents, and units (0.93.0)

Live 2026-12-30, Edge on macOS (page 1389 × 688), signed out of Onshape, in a document shared by a link, 11 features. Nothing was changed in it.

| Call | 0.92.0 | 0.93.0 |
| --- | --- | --- |
| `newSketch('Top')` | threw `No toolbar tool named "Create new sketch" is showing` after 0.7 s | `viewOnly: true, signedOut: true` in 2 ms |
| `massProperties` of a part | threw `press: nothing to press` | the same refusal |
| `setUnits()` | | the same refusal |

Signed in, the same browser, in the mouse case's document (64 features, in mm):

| Step | Result |
| --- | --- |
| `setUnits()` in a document in mm | `was: 'Millimeter', changed: false` in 0.4 s, dialog closed |
| `setUnits('Inch')` | `was: 'Millimeter', changed: true` in 1.6 s; the base reads 8.284641 in³ |
| `newSketch('Top')`, `rectangle` | refused: "This document is not in millimetres: cancelSketch(), then setUnits()"; sketch cancelled |
| `setUnits()` | `was: 'Inch', changed: true` in 1.5 s; the base reads 135760.93619 mm³, as before |
| `newSketch('Top')`, `rectangle` 60 × 40 | `defined`; sketch cancelled |
| at the end | 64 features as before, none failing, the same part hidden |

Signed in, 2027-01-01, in a public document of someone else's: `newSketch('Top')` is refused with `viewOnly: true, signedOut: false`.
`massProperties` still threw `press: nothing to press` there, as that page has another mass tool, and is refused since.

An 18 tooth #25 chain sprocket, 2027-01-01, in a new document that `setUnits()` turned to mm. Volumes in mm³; computed ones by numeric integration.

| Step | Read | Computed |
| --- | --- | --- |
| half section revolved, mirrored | 3997.78 | 3997.8 |
| hex bore, 5.3 across flats | 3632.88 | 3632.9 |
| `circularPattern` of one tooth gap, `count: '#teeth'` | refused before the fix; now `Instance count: #teeth` in 15.8 s, 3167.82 | 3168.0 |

19 rows, none failing.

## A mouse case from surfaces (0.92.0)

Run live 2026-12-28 in a new document, Edge on a Mac, in many short runs with fixes in between. Volumes in mm³; computed ones by numeric integration.

| Step | Read | Computed |
| --- | --- | --- |
| `split` by offset surfaces: the band of the seam | 5810.07 | 5790 |
| its outer strip, inner strip | 2936.06, 2874.01 | 2925, 2863 |
| Lip clearance 0.2 | −414.4 | −414 |
| Shadow gap 0.8 | −469.8 | −468 |
| Snap groove, each side | −37.53 | −37.5 |
| Snap bead, each side | +30.79 | +30.8 |
| Thumb scoop | −343.1 | −339 |
| `Delete part` with three helper surfaces, last row first | both volumes unchanged | |
| mouse 135 x 95 x 56, then back | no failing row; both volumes as before | |

Hollow, first version: Base 59502.27, Lid 61299.31, 52 rows, `:errors` shows 0, Check interference on both parts says "No interferences".

Then the bed for the mouse, from three outlines taken from the maker's photos. Computed on a 0.4 mm grid.

| Step | Read | Computed |
| --- | --- | --- |
| mouse: three outlines, `extrude` New, Intersect, Intersect | 300727 | 300617 |
| shell removed | no failing row; Base 349149, Lid 355582 | |
| `boolean` Subtract from both, Base | −203162 | −203114 |
| the same, Lid | −97566 | −97502 |
| cut up from the widest height, Base | −10140 | −10094 |

At the end: Base 135760.94, Lid 258247.86, 62 rows, `:errors` shows 0, "No interferences". The sizes were not varied again after this.

- A ring to print and try, from the same outline: `surfaceExtrude` 4, `thicken` 3. The first went inward (4245, computed 4244), with
  `opposite: true` outward: 4471, computed 4470. Before the fix `surfaceExtrude` refused here, as the studio had parts and no surfaces left.
- `profile` with 8 slanted corners took 246 s, 7 and 9 corners 166 and 173 s.
- The tab froze once while a sketch was drawn. The half-drawn sketch was kept and had to be deleted.
- `fillet` with `view: 'Bottom'` could not read its calibration line under the lid. The two edges were pressed by hand.
- Seen and changed: "Active tab changed" at the first change, a sweep over half the path, a folded Surfaces group, tools kept by `boolean`.
- A sketch is hidden once a feature uses it. A second pick by `regions` failed until `setSketchShown(name, true)`.
- `extrude` Remove with only the inner of two circles took 17.3 instead of 37.5: with `regions`, a ring and its middle are two regions.
- Not run: the guide's calls in one go, the new message about inches, a print, and the real mouse in it.

## A GT2 pulley, and small shapes in a pattern (0.91.0)

Run live 2026-12-28 in the same Part Studio, 341 features and 88 parts before it: the GT2 pulley of the design guide, 20 teeth. Volumes in mm³.

| Step | Result |
| --- | --- |
| `gt_od` as `#gt_n * 2 mm / PI - 0.508 mm` | 12.224 mm |
| section sketch, `revolve` New | 2140.44632, computed 2140.4463; `Sketch 5` hidden for the pick |
| groove and `pattern` with `count: '#gt_n'`, before the change | refused after two tries: each copy had two of the four edges, seen in a screenshot |
| the same after the change | 20 whole grooves at the first try, `defined`; 173 s with drawing the groove |
| `extrude` Remove without `flip` | ok, but 1881.42685: down into the hub. The guide's call now has `flip: true` |
| that cut turned round by hand in its dialog | 2043.71194, computed 2043.7119 |
| `flexTest`, `gt_n` 20 to 24 | 2955.5523, computed 2955.5523; back to 2043.71194 |

- Not run: the guide's calls in one go with `flip: true`, and a real belt on a printed pulley.
- Onshape lost its connection for a moment during one run. It stopped with "Active tab changed", and left a sketch that fails to regenerate.
- A reload with a sketch open keeps the sketch, as before, and leaves the parts hidden.

## Patterns round a point in a sketch (0.89.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows, 315 features and 86 parts, each in a new sketch on Top that
was cancelled afterwards.

| Request | Result |
| --- | --- |
| Ø4 at [18, 0], `pattern` of it, count 12, around [0, 0] | `ok`, `defined`, every copy's centre and diameter read, 90 s; three sizes in all: 18, Ø4, 12x |
| Ø8 at [6, −4], a slot 6 × 3 at [18, −4], `pattern` of the slot, count `'#pcb_l / (10 mm)'` (5), around shape 0 | `ok`, `defined`, every corner and side of the four copies read, 174 s; the count shows as `fx 5x` |
| the same before two fixes, count `'#pcb_l / 10 mm'` | the box turned red and the pattern was cancelled: Onshape reads that as `/ 10`, times 1 mm |
| the same before the last fix | the preview was not committed: the press for that was on the view cube, where Ghost Draft presses nothing. Such a spot is no longer chosen |
| construction Ø40 at the Origin, Ø4 at [20, 0] | `ok`, `defined`, 32 s; before, the Ø4 circle read 40 and failed |
| Ø4 at [−12, −10], `pattern` count 3, spacing 11, along v (this code was rearranged) | `ok`, `defined`, 54 s |
| `zoomTo` with only one end of the calibration line readable | failed twice with "The calibration line was not undone" after 7 to 9 s. No failure in the five runs after the fix; whether those had the same case is not known |

What the runs showed about Onshape's sketch Circular pattern:

- It comes up as a full turn of 3 about the Origin, whatever is selected, hung on the same point as a linear pattern: the leftmost, then the
  lowest, circle centre or line end. The count label is 1.4 times as far from the Origin as that point, on the same line out. Read with a
  hole at [20, 0], one at [16, 6] and a rectangle.
- Committed as it comes up, its centre is held by nothing and the sketch reads underdefined, even with the centre on the Origin. Dragged
  onto a point it is Coincident to it. For the Origin it is dragged 40 px away and back.
- The label stays where it is when the centre is dragged.

Not run live: a pattern round a bolt circle or a polygon, more than one shape in a pattern, Front and Right, a drag that is lost, and a
feature made from such a sketch.

## Equal circles in one go (0.88.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows, 315 features and 86 parts, each in a new sketch on Top that
was cancelled afterwards. One run each, so the times are rough.

| Request | Result |
| --- | --- |
| `cornerCircles` 44 × 24, Ø4 | `ok`, `defined`, four diameters read, 86 s; tied one by one 106 s and 108 s |
| of that, the four circles | 45 s, it was 57 s: drawing 24 s, the diameter 9 s, Equal for all 7 s, reading 2 s |
| `boltCircle` with 12 holes Ø4 on 40 | `ok`, `defined`, twelve diameters read, 159 s, of which Equal for all 11 s |
| `cornerCircles` 44 × 24, Ø4 and 24 × 40, Ø3 in one sketch | `ok`, `defined`, 163 s |
| `boltCircle` with 3 holes Ø5 on 30, with the build as merged | `ok`, `defined`, 83 s |
| `zoomTo` on Top, four times | `ok`, 17 to 29 s; it had failed twice with "The calibration line was not undone" |

No circle had to be tied by itself. Most of the time left is Onshape's own: the page stands still for 3 to 7 s after each circle.
Afterwards the same 30 parts were hidden and nothing was left in the feature list.

Not run live: a press on a rim that is lost, a set that cannot be solved with Equal, and a line that stays for longer than 8 s. The first
and the last have unit tests.

## Rows found with the filter box (0.87.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows, 315 features and 86 parts. One run each, so the times are
rough.

| Check | Before | After |
| --- | --- | --- |
| volume of "PCB box lid", "Part 60" (out of view) | 3.2 s, 2.5 s | 1.0 s, 1.2 s; the same volumes |
| `editFeature('Extrude 12')`, cancelled | 12.6 s | 5.6 s |
| `newSketch` on the plane "PCB box rim", cancelled | 12.2 s | 9.9 s |
| `massProperties('No such part')` | refused after 69.5 s | refused after 4.3 s |
| finding the variable `#pcb_l` | 7.9 s | 0.4 s |
| `flexTest` of `#pcb_l` to 48, one part | 41 s | 33 s, `ok`, set back to 50 |
| `renameFeature('PCB box lip', 'PCB box lid')`, the part out of view | renamed | refused, 0.4 s |
| a part out of view renamed and back | not timed | 4.6 s and 4.7 s |
| two parts picked into Tools right after the Boolean dialog opened, cancelled | not run | both landed, 10.5 s; with the 3 s limit "did not land" |
| sketch out of view pressed, then Extrude, cancelled | not run | the dialog had "Faces of Sketch 40" |
| `assignMaterial` of ABS to a part that is ABS | "The material was not taken" | `ok`, 2.8 s |

A selection stays when the filter is cleared, and an open dialog's field keeps its focus. While the filter is on the title reads
"Features (2 of 315)" and the feature count is unknown (`null`). Afterwards the box was empty, the count 315 and the same 30 parts hidden.

Not run live: a text of the user's in the filter box, names with signs such as brackets, a mirror about a plane out of view, and a
variable defined twice.

## Two more models, small circles and turned views (0.86.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633), with up to 86 parts in it. Two models with
only `skill/SKILL.md` and `skill/designing-parts.md` as they were in 0.85.0 each wrote a plan and a script, without being able to run it.
Both scripts were stopped by limits of Ghost Draft and went on from there after a fix, so neither ran in one go.

| Request | Result |
| --- | --- |
| a printed knob for a potentiometer with a D-shaft (Sonnet) | 19 features of 30: 7 variables, 12 others. Every sketch `defined`. Final volume 6754.00401, computed 6754.009. Stopped once, at the pointer's 6 × 2 slot: seen at 46 px/mm neither its first 20 mm width nor its label fitted on screen. With the fix `defined`, 104 s. `flexTest` of the diameter to 33, 27 and 45, the height and the shaft's flat: all `ok`, centred on y |
| a printed box with a screwed lid for a 50 × 30 circuit board (Opus) | 29 features of 30, two parts. Base 17934.64735, computed 17934.6473; lid 9634.56974, computed 9634.5697; every volume on the way as computed. Stopped at the pilot holes, Ø2.25 at the corners of 44 × 24 (18.6 px, 24 were needed), and at the lid's holes, Ø3.15 (17.9 px, 18 are needed), where the script's zoom was set tighter by hand. The script's own check for 24 px was lowered to 16. `flexTest` of the board's length to 55 and 48, its width to 36 and 28, the hole spacing, the height and the wall: all `ok`, volumes as computed |

| Check | Before | After |
| --- | --- | --- |
| two `cornerCircles` of Ø2.25, 18.6 px across | refused; with presses 11 px from the centre in every direction the third circle did not read its diameter | both `defined`, 146 s |
| sketch on a named plane after a reload, last view Bottom | sx −2.93, sy +2.95: upside down | upright; opening and zooming 37 s, against 17 s when the view is known |
| the same on another plane, last view Top | seen from below (sx −2.93, sy −2.95) | upright, 29 s for opening and measuring |
| the same, last view isometric | not turned to the plane, refused | upright, 27 s for opening and measuring |
| `showOnly`, 85 parts of which 30 hidden by hand | 20 to 30 s | 10 to 11 s; the same 30 hidden afterwards |
| volume of a renamed part, 309 features | 14.7 s | 4.4 s |
| cut into a renamed part | 26 s | 13 to 16 s |

`chamfer` from `'Bottom'` worked, two edges in one feature, and one `chamfer` took an edge of each of two parts. A cut from a sketch on
the box's rim went down into the box by itself (`flipped: false`). Mechanical judgement was the models' own; nothing was printed.

A name that was taken by a part out of sight in the list was not refused by `renameFeature` (a feature was renamed to it, and back): it
checks the rows in the page only. With both rows in view it was refused.

Not run live: a renamed plane keeping its view, and faces picked from behind.

## Two models design from the skill alone, and views from behind (0.85.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633), with 81 parts in it. Two models that had
seen neither Ghost Draft nor its code got `skill/SKILL.md`, `skill/designing-parts.md` and one sentence each. They wrote a plan and a
script without being able to run it. The scripts then ran as written, but for one line: the new part's name comes from `newParts`.

| Request | Result |
| --- | --- |
| "a bracket to mount a NEMA 17 stepper motor on a flat wall …" (Opus) | ran to the end in one go, about 11 min. 15 features of 30: 8 variables, 3 sketches (all `defined`), 3 extrudes, 1 fillet. Part 82: 28338.80408, computed 28338.8041. `flexTest` of the thickness to 8 and 5, the height, the motor's axis and the leg: all `ok`, centred on z, volumes as computed |
| "a saddle clamp that holds a 12 mm hose down on a flat board …" (Sonnet) | sketches `defined` (a 12-point outline with two tangent arcs, dimensioned by whole widths; one hole and its mirror), volumes as computed up to the front corners' fillet, 2891.92884. Then it stopped: Onshape refuses a `mirror` of a fillet alone ("Could not create all instances as entered"), which was undone |
| the clamp's back corners instead with one `fillet` from `'Back'` and `'Left'` | 2880.34034, computed 2880.3403. 13 features. `flexTest` of the hose to 16 and 10, the wall, the spacing and the width: all `ok`, centred on x and y, volumes as computed |

`newParts` named Part 82 and Part 83 when neither was among the rows of `parts()`. `renameFeature` renamed the clamp ("Hose clamp 12 mm").
A distance on the negative side was typed as `-(-#axis_off)` in the first run; the plain text since then is in the unit tests only.
Mechanical judgement (stiffness, fit, printing) was the models' own and has not been checked by a print.

Not run live: `'Bottom'`, faces picked from behind, and `newParts` of a pattern, a mirror, a loft, a sweep, a revolve or a thicken.

## Lost constraints and shorter waits (0.84.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633), on Top. All sketches cancelled.

| Check | Before | After |
| --- | --- | --- |
| plate 60 × 40 with corners of 5, two holes Ø 6 mirrored, slot 16 × 8, after `zoomTo` | `defined`, 137 s | `defined`, 126 s; slot area read as 178.265, computed 178.2655 |
| time lost on presses that select nothing, in that sketch | 13.5 s in 11 presses | 4.6 s in 9 |
| slowest answer to a press | 0.24 s (41 answers) | 0.21 s (39 answers) |
| upright slot from [20, -10] to [20, 14], 8 wide, no zoom | twice `underdefined`: ends and sizes exact, no Vertical among its constraints | twice `defined`, 59 and 58 s |
| sloping slot from [10, 5] to [30, 20], 5 wide, after `zoomTo` | not run | `defined`, 53 s; area 144.635, computed 144.6350 |
| level slot from [-12, 8] to [10, 8], 8 wide, no zoom | not run | `defined`, 66 s with opening the sketch; 157 s, and still `defined`, while the unit tests ran on the same PC |

"Before" for the upright slot is this version without the fix, not 0.83.0: the press that was lost is the same in both. In an unzoomed
view an 8 mm slot is too narrow to press inside, so its area is not read (`null`) and the ends and the state decide.

## Presses leave what they pressed (0.83.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows, 80 parts. One round is `showOnly('Part 60')` and
`showAgain()`, which press 48 eyes each. Each run began on a reloaded page with Ghost Draft loaded once. "Scroll" is the time the page
was blocked (tasks over 50 ms) during eight scrolls of the parts list.

| Round | Before: scroll | After: scroll | After: `showOnly` / `showAgain` |
| --- | --- | --- | --- |
| fresh | 0 and 179 ms | 0 and 0 ms | |
| 1 | 647 ms | 2110 ms, 2135 of it in the 2 s of rest before | 5.2 / 3.4 s |
| 2 | 1127 ms | 0 ms | 7.2 / 3.6 s |
| 3 | 1828 ms | 0 ms | 6.5 / 5.1 s |
| 4 | 2336 ms | 0 ms | 7.0 / 4.8 s |
| 6 | not run | 0 ms | 6.8 / 5.5 s |

In another run before the change `showOnly` went from 5.1 to 10.7 s and `showAgain` from 3.4 to 9.2 s in six rounds, with a fixed
calculation as fast at the end as at the start. The cause: 98 `scroll` listeners stayed on the window after each round, one tooltip's
for each eye pressed. After six presses of one eye, `mouseout` with `pointerout` closed the tooltip; `mouseleave` or `pointerleave` alone
did not. `showAgain` still gets somewhat slower with use; why is not known.

That the other presses still work: a plate 60 × 40 with corners of 5, two holes Ø 6 mirrored and a slot 16 × 8 is `defined` (132 s),
extruded 4 mm: Sketch 92, Extrude 89, Part 81: 8348.70799, computed 8348.7080. Then `massProperties`, `renameFeature` (now "Plate, press
check") and `assignMaterial` (ABS): `ok`. No tooltip was open afterwards, and the same 30 parts were hidden as before.

Not run live with this change: the other features' dialogs, and the menus of `createPartStudio` and `renameTab`.

## Patterns driven by variables, and faster (0.82.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633), on Top. `#gd_n` is 3, `#gd_s` 10 mm. Volumes
in mm³ after a 4 mm extrude.

| Check | Result |
| --- | --- |
| plate 90 × 30 on [50, 20], hole Ø 6 on [20, 20], `pattern` count `#gd_n`, spacing `#gd_s + 8 mm`, along 'u' | `defined`, 130 s for all three. Sketch 91, Extrude 88, Part 80: 10460.70799, computed 10460.7080 |
| `#gd_n` set to 4 | 10347.61066, computed 10347.6107: a fourth hole |
| then `#gd_s` set to 14 | 10347.61066, the fourth hole at 86 mm on screen, which is 20 + 3 × 22. Read as "Part 79" then: the older Part 29 joins its neighbour at 14, and Onshape numbers its default names anew |
| both set back | 80 parts, Part 80 at 10460.70799 again |
| hole Ø 6 on [40, 10], count `#gd_n`, spacing `-#gd_s`, along 'v' | `defined`, 97 s; both values carry Onshape's fx mark; cancelled |
| the same from [40, 45] | refused before the tool was used: the vCount label would be off screen; cancelled |
| the corner holes of 0.81.0 below, 14 × 12 with Ø 6, count 2, spacing 25 | `defined`, 149 s, where it took 252 s; cancelled |

Not run live: a count or spacing from a variable for a slot, corner holes or a bolt circle, and a pattern that fails after it was
committed (its undo is checked with the shorter wait).

## Mirror and pattern of slots, holes and polygons (0.81.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633), default planes hidden. Volumes in mm³ after
a 4 mm extrude.

| Check | Result |
| --- | --- |
| Top: plate 130 × 60 on [0, 35]; upright slot 20 × 8 on [50, 35], hexagon of 12 on [25, 35], hole Ø 6 on [25, 15]; `mirror` of the three about 'u' | `defined`, 240 s, no line drawn for the mirror. Sketch 89, Extrude 86, Part 78: 28294.0202, computed 28294.0202 |
| the original slot made 24 long with `editDimension` | 28038.0202, 256 less: the copy follows |
| Top: plate 110 × 50 on [0, 40]; upright slot 20 × 8 on [-40, 40]; `pattern` count 4, spacing 20, along 'u' | `defined`, 227 s. Sketch 90, Extrude 87, Part 79: 18635.75228, computed 18635.7523 |
| Front: bolt circle 4 × Ø 6 on Ø 18 at 45° on [28, 15], `cornerCircles` 20 × 12 with Ø 6 on [-28, 15]; `mirror` of both about 'v' | `defined`, 250 s, no stray lines; cancelled |
| Front: plate 100 × 60, a pocket 20 × 12 and that bolt circle, mirrored about 'v', with the holes pressed at their lowest point | the pocket copied; two hole diameters did not read, because construction lines had been copied too. The holes are pressed on their outer side since |
| Top: hole Ø 6 on [40, 10], `pattern` count 3, spacing 15, along 'v' | first refused after two tries, each undone, though the three holes were drawn: the first copy's lowest point lies under Onshape's own line to the original. Read off that line: `defined`, 167 s; cancelled |
| Top: `cornerCircles` 14 × 12 with Ø 6 on [15, 15], `pattern` count 2, spacing 25, along 'u' | first refused, "uCount label opened no value box": the labels hung from the lower-left hole, not from the first one. With the rule below: `defined`, 252 s; cancelled |
| Top: bolt circle 4 × Ø 6 on Ø 18 at 45° on [30, 8], `pattern` count 2, spacing 28, along 'v' | `defined`, 275 s; cancelled |

Where the preview's labels hang was read by hand, the tool left with Escape each time: four holes, from the lower-left one; three without
that one, the upper left, though the lower right is lower; a hole and a line that starts further left, the line's end; a triangle, its
left corner. So it is the leftmost, then the lowest, of the circle centres and line ends.

The first version of the mirror pressed a polygon's edges; its construction circle took the presses, so a polygon is drawn again. The
first version of the slot pattern read "40 mm" where the count label should be: the labels are 100 canvas pixels off, not 50 page pixels.

Not run live: `pattern` of an outline with only slanted sides and of a hole with an outline (only their previews were read), a mirrored rounded rectangle or profile with the plane as the mirror line, a mirror on a face
or an offset plane, a mirrored polygon with an odd number of sides, and one large enough to be held Equal.

## Dimensions from variables in a person's words (0.80.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633), on Top. `#gd_w` is 80 mm. Volumes in mm³
after a 4 mm extrude.

| Check | Result |
| --- | --- |
| `rectangle` `#gd_w` × 50 on `['#gd_w / 2 + 5 mm', 30]`, and one of `#gd_w - 20 mm` × 20 on the same center | `defined`, 80 s. Typed: `#gd_w`, 50 mm, 5 mm and 5 mm from the planes, `#gd_w - 20 mm`, 20 mm, 10 mm and 15 mm from the plate's edges. Before, the first 5 mm was `#gd_w / 2 + 5 mm - #gd_w / 2` and the 10 mm `(#gd_w - (#gd_w - 20 mm)) / 2` |
| Sketch 88, Extrude 85, Part 77 | 11200, computed 11200 |
| `#gd_w` set to 100, then back to 80 | 13600, computed 13600; then 11200 again |
| a slot on `['#gd_w / 2 + 5 mm', 30]`, `#gd_w - 20 mm` long and 10 wide, no plate | `defined`, 73 s; its left end typed as 15 mm; cancelled |

Not run live: a shortened expression in `profile` (a whole width from half of one), in a polygon, in a bolt circle, and as a negative
distance.

## Surfaces hidden while sketching (0.79.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633), 229 features, 76 parts (30 hidden by hand)
and 2 surfaces. What shows was read from the eyes in the list.

| Check | Result |
| --- | --- |
| both surfaces shown, their group open: `newSketch('Right')`, `hideParts()` | true; both hidden |
| `cancelSketch()` | both shown, the group still open, 9.7 s |
| Surface 1 hidden by hand, the group closed: `newSketch('Right')`, `hideParts()` | true in 10.3 s; both hidden, only Surface 2 noted as hidden by Ghost Draft |
| `cancelSketch()` | Surface 2 shown, the group closed again, 8.3 s |
| the same start, in Sketch 87 opened with `editFeature`: `hideParts()`, then `closeSketch()` with nothing changed | hidden in 13.0 s; closed as `defined` in 23.3 s, with `partsShown: true`, Surface 2 shown and the group closed again |
| after both, the group opened by hand | Surface 1 still hidden |

The first version walked the parts list from the top for each step and took 19.5 s to hide everything.

Not run live: a Surfaces group longer than the list's window, two surfaces of one name, and a Part Studio with surfaces and no parts.

## Sketches larger than the model, and `shapes` on Front and Right (0.78.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633), 229 features and 76 parts, default planes
hidden, all sketches cancelled. px/mm as `zoomTo` returned them.

| Check | Result |
| --- | --- |
| Right, `zoomTo` [0, 0] to [84, 58], 0.77.0 | refused after 36 s: "The area or the Origin is off screen after the zoom". The view the sketch opens on, 5.25 px/mm, ends below 58 mm |
| Z pressed by script in that view | 5.25, then 3.00, then 1.71 px/mm, about the middle of the canvas |
| the same `zoomTo`, first time on the plane, then in the next sketch | 6.28 px/mm in 36.5 s, then in 25.8 s |
| Right, [10, 5] to [50, 30], in the sketch after those | 12.13 px/mm in 13.3 s, as before |
| Right: 70 × 50 plate on [45, 30], hole Ø 8 and hexagon of 20 on its center, an upright slot 10 from its left edge, a square 12 from its right edge | `defined`, 193 s, everything measured from the plate or held on the hole |
| Front, [0, 0] to [125, -85]: 100 × 70 plate on [60, -45], hole Ø 12 and 4 holes Ø 7 on Ø 40 on its center | 4.28 px/mm; `defined`; the bolt circle Concentric to the hole |
| the same with a hexagon, a 40 × 8 slot 12 from the lower edge, and the 4 holes on Ø 50 | plate, hole, hexagon and slot as asked; the bolt circle was refused, "The circle does not read its diameter": its lower holes lie across the slot, which was a mistake in the test |
| Top, [-205, -125] to [205, 125]: 400 × 240 plate on the Origin, `cornerCircles` 360 × 200 with Ø 20 | zoomed out from 2.93 to 1.67 px/mm in 25 s; `defined`, 115 s |

Seen, not changed: surfaces stay visible in a sketch, where parts are hidden (changed in 0.79.0).

Not run live: a zoom out in an empty Part Studio, and a slot in a sketch as large as the plate above (its width label needs the view
further out still).

## Polygons in `shapes`, and round shapes tied to their plate (0.77.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633), on Top, default planes hidden. Volumes in
mm³ after a 4 mm extrude. `#gd_w` is 80 mm, `#gd_s` 10.

| Check | Result |
| --- | --- |
| `rectangle` `#gd_w` × 50 on `['#gd_w / 2 + 5 mm', 30]`; `circle` Ø 8 and a hexagon of 20 on the same center; a hexagon of 20 on `[{ of: 0, edge: 'right', by: 14 }, 30]`; a square of 14 on [18, 18] | `defined`, 148 s. The hole is `#gd_w / 2` and 25 from the plate's edges, the second hexagon Equal to the first and Horizontal to the hole. Sketch 86, Extrude 83, Part 75: 12444.71871, computed 12444.7187. The first hexagon was held with Concentric here, which 0.77.0 no longer uses |
| 70 × 50 plate on [45, 30]; hexagon of `#gd_s * 2`, hole Ø 8 and 4 holes Ø 5 on Ø 40 on the same center | `defined`, 174 s; the hole is held on the hexagon's centre. Sketch 87, Extrude 84, Part 76: 12300.20009, computed 12300.2001 |
| the plate's 5 mm from the plane changed to 25 with `editDimension` | 12300.20009 again: everything moved with the plate (left behind, two holes and the hexagon would cut its edge) |
| 70 × 50 plate, hexagon of 24, hole Ø 10 and 4 holes Ø 5 on Ø 44 on one center; a hexagon of 7 on `[{ of: 2, by: 28 }, 30]` | `defined`, 188 s; 35 and 25 are given once, the bolt circle is Concentric to the hole, the small hexagon Horizontal to it with its size typed as 3.5 up from its lower edge; cancelled |
| no plate: hole Ø 10 on [45, 30], hexagon of 24 on the same center, a second one on `[{ of: 0, by: -32 }, 30]` | `defined`, 78 s; held on the hole's centre, then Equal and Horizontal; cancelled |

What was wrong before it worked: the Ø 8 hole in the hexagon got no diameter, because its label lay on the hexagon's edge on every side.
Then Concentric between the hole and the hexagon's circle, pressed 10 px from a corner, took the corner. It was refused both times. The
hole is now drawn on the hexagon's centre with Onshape's snapping on, and what is held there is not dimensioned again.

Not run live: `align: false` and `equal: false` on a polygon, a polygon upright from a circle, a circle measured from a polygon, a bolt
circle on a polygon without a hole, and planes other than Top.

## Slots in `shapes`, tied to their plate (0.76.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633), on Top, default planes hidden. Volumes in
mm³ after a 4 mm extrude. `#gd_w` is 80 mm, `#gd_s` 10.

| Check | Result |
| --- | --- |
| `rectangle` `#gd_w` × 50 on `['#gd_w / 2 + 5 mm', 30]`; `slot` `#gd_w / 2` × 8 on `['#gd_w / 2 + 5 mm', { of: 0, edge: 'top', by: 10 }]`; `slot` 30 × 10 on the plate's center | 20 and 10 from the plate's left and top edge, 25 and 25 from its left and lower edge; `defined`. Sketch 84, Extrude 81, Part 73: 13004.7788, computed 13004.779. The run itself ended in a refusal, see below |
| the plate's 5 mm from the plane changed to 12 with `editDimension` | 13004.7788 again: both slots moved with it |
| `#gd_w` 100 | 16684.7788, computed 16684.779. Set back to 80 |
| `rectangle` 70 × 44 on [42, 27]; `slot` 16 × 6 `along: 'v'` on `[{ of: 0, edge: 'right', by: 10 }, 27]`; `circle` Ø 6 on [20, 27] | `defined`, 124 s; 10 from the right edge, 14 from the lower edge, and the circle after the slot is where it was asked. Sketch 85, Extrude 82, Part 74: 11709.80533, computed 11709.805 |
| 60 × 40 plate and `slot` `#gd_w / 4` × `#gd_s` both on the Origin, then `circle` Ø 6 on [22, 0] | `defined`, 151 s; the slot has only its length and width as dimensions, Symmetric holds it. The circle's first pick measured 0.006 mm to the slot's centre line, was undone and made again from the plane: 22. Cancelled |

The refusal: the second slot of the first run was exact, but its far end read [30, 30], the near end's place. The near end was still
selected when the far end was pressed. Repeated by hand with `pointAt`: with [60, 30] selected, a press on [30, 30] read [60, 30] 66 ms
later, while the readout changes 230 to 270 ms after a press and empties 130 to 165 ms after Space (six reads). With 0.76.0 the
selection is let go before each press.

Not run live: `align: false` on a slot, a slot in a rounded plate, and planes other than Top.

## Corner holes and windows tied to their plate (0.75.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633), on Top, default planes hidden. Volumes in
mm³ after a 4 mm extrude (Sketch 83, Extrude 80, Part 72). `#gd_w` is 80 mm.

| Check | Result |
| --- | --- |
| `rectangle` `#gd_w` × 50, `cornerCircles` `#gd_w - 20 mm` × 30 with Ø 6, and a 30 × 16 `rectangle`, all on `['#gd_w / 2 + 5 mm', 30]` | `defined`, 130 s; 10 and 10 from the plate's left and lower edge for the holes, 25 and 17 for the window; 13627.61066, computed 13627.611. With 0.74.0 the holes were 15 and 15 from the planes, 143 s |
| the plate's 5 mm from the plane changed to 12 with `editDimension` | the same volume: holes and window moved with it |
| `#gd_w` 100 | 17627.61066, computed 17627.611; on screen the holes are as far from the left edge as from the right, and the window is in the middle. Back at 80: 13627.61066 |
| 70 × 40 plate on [42, 27], `cornerCircles` 20 × 22 with Ø 6, `center: [{ of: 0, edge: 'right', by: 8 }, { of: 0, edge: 'top', by: 8 }]` | `defined`, 99 s; cancelled |

Not run live: `align: false` on a rectangle or `cornerCircles`, a rounded plate or a rounded window, and planes other than Top.

## The measured view kept between actions (0.74.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633), all sketches cancelled.

| Check | Result |
| --- | --- |
| `circle` Ø 20 on the Origin after `zoomTo`, twice with the view kept and twice with it forgotten, in turn | 18.5 and 18.9 s against 27.0 and 27.6 s; `defined` each time |
| the outline [-20, 0], [20, 0], [10, 15], [-20, 15] after `zoomTo` | 61 s, 66 s in 0.71.0; same constraints and dimensions |
| `zoomTo`, then the Z key pressed for real (the view zooms out), then `circle` Ø 30 | measured again, 6.92 px/mm where the zoom had given 12.11; `defined`, Ø 30 read back |
| `sketchOnFace` on Part 71's top face, then `circle` Ø 20 on [45, 25] | `defined` with the view that `sketchOnFace` measured |

Not run live: the wheel and the view cube as what moves the view, and `rectangle` with the view kept.

## Bolt circles tied to their flange (0.73.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633), on Top, default planes hidden.

| `shapes` | Result |
| --- | --- |
| Ø 60 and Ø 16 on [35, 25], then 4 holes Ø 7 on Ø 40 on the same centre | `defined`, 105 s; both later shapes `Concentric`, and 35 and 25 are the only distances. Extruded 4 mm (Sketch 82, Extrude 79, Part 71): 9889.73367 mm³, computed 9889.73367 |
| the same, the flange's 35 changed to 45 with `editDimension` | `defined`, 9889.73367 mm³ again: the holes moved with the flange (left behind, one would cut its edge) |
| 80 × 50 plate on [45, 30], Ø 10 on [20, 30], then 3 holes Ø 6 on Ø 30, `center: [{ of: 0, edge: 'right', by: 25 }, 30]` | `defined`, 111 s; 25 from the plate's edge and `Horizontal` to the Ø 10; cancelled |
| Ø 14 on `['-#gd_w / 2', 22]`, then 3 holes Ø 6 on Ø 36 on the same centre, one of them at 0 degrees | `defined`, 89 s; `Concentric`, kept from turning by Vertical between the two left holes; cancelled |

Not run live: a pitch circle too close to its polygon or to the earlier circle for Concentric (it gets its distances as before),
`align: false` on a bolt circle, and planes other than Top.

## Faster zoomTo (0.72.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633), 217 features and 70 parts, all sketches
cancelled. `before` and `pxPerMm` are what `zoomTo` returned.

| Zoom | Time | before | pxPerMm |
| --- | --- | --- | --- |
| Top, [-20, 0] to [20, 15], 0.71.0 | 22.4 s | 2.9307 | 16.699098839368233 |
| the same, first time on the plane | 19.6 s | 2.9307 | 16.699098839368233 |
| the same, second sketch | 11.5 s | 2.9307 | 16.699098839368233 |
| Front, [10, 5] to [50, 30], first, then second sketch | 20.6 s, 11.4 s | 3.6112 | 12.118094374868262 both times |
| Top, zoomed out by hand (Z) after the sketch opened, so the aim was wrong | 22.9 s | 2.9307 | 16.6824; a 40 × 15 `profile` drawn after it ended `defined` |
| Top, zoomed in by hand (Shift+Z four times) | 35.2 s | 2.9307 | 16.6991; the next sketch took 11.7 s |

Where the 22.4 s went, from a log of every press and readout: each of the two measurements took about 3 s to draw the line, 1.5 s to
read it, 2.5 s to undo it and 3 s to see that it was gone.

Not run live: a model that grew between two sketches (unit test only), Right, and a plane parallel to a default one.

## A line through the Origin (0.71.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633), on Top, with the default planes hidden.

| Outline | Before | Now |
| --- | --- | --- |
| [-20, 0], [20, 0], [10, 15], [-20, 15]: the bottom line runs through the Origin | `underdefined`, "No placement pick measured 10 mm from Right" | `defined`, 40, 10, 15 and a Symmetric; 66 s. Extruded 4 mm (Sketch 81, Extrude 78, Part 70) 2100 mm³, 2100 computed |
| [0, -15], [30, -15], [30, 5], [15, 15], [0, 15]: the left line does | not run | `defined`, 30, 15, 30, 5 and a Symmetric; 76 s. 825 mm², 825 computed. Cancelled |

What was wrong, read from a log of every press: the press on the Origin took the line through it. Picking the plane's row instead
failed too at first, with 18.06 mm where 10 was drawn: Onshape marks the row 0.6 s after the press, and the label was pressed 0.02 s
later. `pickRow` waits for the mark and 0.5 s more. The note in the code that rows do not count as picks for the Dimension tool was wrong.

Not run live: such an outline with a variable as the size, and on Front or Right.

## Sloped lines held by their angle (0.70.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633), all on Top, all `defined`.

| Outline | Dimensions | Check |
| --- | --- | --- |
| Trapezium [5, 5], [65, 5], `{ to: [null, 25], angle: '#gd_a' }`, [5, 25], `#gd_a` 120 deg | 65, 5, 5, 25 and `180 deg - #gd_a`; 57 s | extruded 4 mm (Sketch 79, Extrude 76, Part 68) 4338.11978 mm³, 4338.120 computed |
| the same, `#gd_a` changed to 135 deg | | 4000 mm³, 4000 computed |
| Dovetail centred on the Origin, 40 wide at the bottom, 10 high, sides leaning out by 60 | 40, 10, 120 deg, 2 Symmetric; 57 s | extruded 4 mm (Sketch 80, Extrude 77, Part 69) 1830.94011 mm³, 1830.940 computed |
| the same, its one angle changed to 135 with `editDimension` | | 2000 mm³, 2000 computed: both sides followed |
| Gusset [5, 5], [45, 5], `{ to: [5, null], angle: 150 }` | 45, 5, 5, 30 deg; 49 s | 461.880 mm², 461.880 computed; the height follows. Cancelled |

Found on the way:

- The dovetail ended underdefined at first: its left corner was dimensioned by itself before the angle was in. A mirror twin waits with its
  corner now.
- That dimension also failed. Its reference was the Origin, which lay in the middle of the dovetail's bottom line, with the default planes
  hidden. Fixed in 0.71.0 (see above); Symmetric makes it unneeded here.

Not run live: a leaning line between two arcs or with an upright line as the only one to measure from, and an angle in `shapes`. The
texts for an upright line are in the unit tests.

## Less waiting in a sketch (0.69.0)

Run live 2026-12-26 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633), 208 features and 66 parts. Each time is one
`profile` call; both outlines ended `defined` with the same constraints and dimensions every time.

| Step | Bracket from variables, Front | Slot, Top |
| --- | --- | --- |
| 0.68.0 | 88 s | 66 s |
| tools by key instead of the tool search | 85 s | 68 s |
| no fixed wait in reading presses, no look for older dimensions | 76 s | 57 s |
| corners read once | 73 s | 56 s |

Keys pressed in an open sketch, and how long until the toolbar showed the tool as active: i Coincident, h Horizontal, v Vertical, b Parallel,
t Tangent, e Equal, Shift+L Perpendicular, Shift+M Midpoint, each 40 to 48 ms. Shift+C and Shift+Y brought up nothing.

`shapes` with the same faster reads: a plate `#gd_w` (80) × 40 with corners of 5 and two holes of 6, one 10 mm from the right edge and one 30 mm
from the first: `defined` in 85 s, extruded 4 mm (Sketch 78, Extrude 75, Part 67) 12487.96459 mm³, 12487.965 computed.

Found on the way:

- The tool search was thought to cost 3.5 s per constraint. It does not: using keys saved 3 s of 88 on the bracket and nothing on the slot.
  Logging every wait with the function it belongs to showed what did: 40 % was the fixed 370 ms around each press on the canvas.
- What is left is mostly Onshape: about 1 s before a dimension's value box opens, 1 s after a value is typed, 0.25 s for each readout.

Not run live: a key the user gave to another tool (in the unit tests), and the Redo after an Undo that hit an older dimension (not in the unit
tests either).

## Arcs constrained as a person would (0.68.0)

Run live 2026-12-25 and 26 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633). `profile` on Top unless said otherwise;
every sketch below ended `defined` with every corner read back exactly.

| Check | 0.67.0 | 0.68.0 |
| --- | --- | --- |
| Slot [10, 5] to [50, 25], both ends round | 6 dimensions, 64 s | 4 dimensions and 2 Tangent, 66 s |
| Plate 45 × 35 with one corner of radius 10 | 5, 40, 50, 5, 15, 40; 73 s | 5, 50, 5, 40, R10 and 1 Tangent; 70 s |
| Plate `#gd_w` (80) × 40 centred on the Origin, four corners of 5 | not run | 80, 40, R5, 2 Symmetric, 4 Tangent, 1 Equal; 101 s |
| Trapezium with a round top, sloped lines | not run | 6 dimensions and 1 Tangent, 70 s |
| The car body outline of the skill, on Front, 1488.76 mm² | not run | 90 and the other sizes, R10 at the tail and 1 Tangent; 104 s |
| Bracket outline from variables, on Front | 82 s | 88 s, on the Origin first, then the three variables; 564 mm² |

The centred plate was extruded 4 mm (Sketch 77, Extrude 74, Part 66):

| Change | Volume, mm³ | Computed |
| --- | --- | --- |
| as drawn | 12714.15927 | 12714.159 |
| the one R5 to 8 with `editDimension` | 12580.24772 | 12580.248: all four corners followed |
| `#gd_w` to 100 | 15780.24772 | 15780.248 |
| `#gd_w` back to 80 | 12580.24772 | 12580.248 |

Found on the way:

- Onshape's tangent arc tool ties an arc to the segment before it only. Nothing is inferred for the line after it.
- Tangent on a sketch that is already defined that way is refused ("Sketch could not be solved."), so it goes in before the dimensions.
- The sloped outline failed at first: 5 mm was typed first, and Onshape scaled the whole sketch by the small drawing error on it.
  The corner 75 mm away moved about 6 px, and the presses for it missed. The largest size goes first now.
- `zoomTo` for a whole plate, called in a view already zoomed in on a quarter of it, said `ok` after 6 ms and did nothing. It takes
  28 s now, by way of the named view.

The two plates ran before the largest size went first, the sloped outline and the car body before points on a plane did; the slot and the
bracket ran on the final code.

Run a day later: a corner radius given by a variable is typed as `#gd_s` alone, though the points say `50 mm - #gd_s` and
`5 mm + #gd_s`; an outline that is round only at today's value of `#gd_s` gets no Tangent, says so in `relations`, and ends `defined` by
its dimensions.

## Variables read once, and parts hidden in one press (0.67.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1302 × 633), 206 features and 65 parts of which 30 are
hidden by hand. All sketches were cancelled after.

| Check | 0.66.0 | 0.67.0 |
| --- | --- | --- |
| `hideParts()` in a new sketch, tab open for hours | 21 s | 7.5 s; all 65 parts hidden, read by walking the whole list |
| the sketch cancelled | 8 s | 8 s; the same 30 parts hidden as before |
| L-bracket outline on Front from `#base_len`, `#wall_len` and `#thk` twice, 7.27 px/mm, one version after the other in a tab just reloaded | 102 s | 82 s; both `defined`, 564 mm² |

Found on the way:

- A first version hid nothing and said `true`: it looked at the rows in the page, which were hidden by hand, and pressed nothing for the
  35 parts below them. The count of hidden parts inside the sketch showed it. The heading's title decides now.
- Six points with variables went through the feature list again and again: 45 scrolls, 21 s before the first line was drawn.
- A new sketch gets its own dialog element, also under the same name as a cancelled one. The variables read are kept by it.
- After hours in one tab, `newSketch` was refused once: Onshape hung on "Preparing sketch…" and had made its tab bar anew. A reload put
  it right. In the first sketch after that, `zoomTo` could not read its calibration line, once; it worked the next two times.

Not run live: a variable changed between two sketches (in the unit tests).

## Pockets placed from an edge, and quicker edits (0.66.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1044 × 505), Top plane, 64 parts of which some are
hidden by hand.

| Check | Result |
| --- | --- |
| Plate 70 × 44, R6, on the Origin; pocket 20 × 14, R3, 7 from the right edge and 6 from the top; Ø 6, 9 from the left and 9 from the bottom (`Sketch 76`) | defined, 132 s |
| `Extrude 73`, 4 mm (Part 65) | 10994.19467 mm³, computed 10994.19467 |
| `editDimension`: width 70 to 80, R6 to R5, R3 to R2, each at its label | 50, 51 and 55 s; 12774.79645 mm³, computed 12774.79645 |
| with the press before the hiding: gap 7 to 9, R2 to R3 | 19 and 15 s; 12791.96459 mm³, computed 12791.96459 |
| the sketch opened again, parts hidden, 7.07 px/mm | pocket corners at [31, 16] and [11, 2], hole at [-31, -13], plate corners at [40, 22] and [-40, -22]: all as computed |
| `editDimension` at a place with another dimension (20 mm where `from` said 2) | refused after the second try, 46 s, nothing changed |

The radius's text is on the centre of the first corner's arc, not where its value box opens. The label is worked out from that.

At the 2.2 px/mm that the sketch opens with, only one of those five points could be read: the text of a dimension lay on each of the
others and took the press. Zoom in before reading points of a sketch that is dimensioned.

Not run live: a pocket whose size or gap is a variable.

## Circles placed from an edge or another circle (0.65.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1044 × 505).

| Check | Result |
| --- | --- |
| Top, plate 60 × 40 on the Origin; Ø 6 at `{ of: 0, edge: 'right', by: 8 }`, `{ of: 0, edge: 'top', by: 9 }`; Ø 6 at `{ of: 1, by: -22 }` and the same v (`Sketch 75`) | defined, 88 s: dimensions 8, 9 and 22, one Ø, the second hole Equal and Horizontal |
| `Extrude 72`, 5 mm (Part 64) | 11717.25666 mm³, computed 11717.25666 |
| the plate's width changed from 60 to 80 mm with `editDimension` | 15717.25666 mm³, computed 15717.25666; the holes read at [32, 11] and [10, 11], so still 8 from the edge and 22 apart, and two corners at [40, 20] and [-40, -20] |
| Front, plate 50 × 36 with R6 corners, centre [12, 20]; Ø 7 `#thk + 3 mm` from the left and 10 from the top; Ø 5 the same from the left and `-3 * #thk` from the first; Ø 7 11 from the right and 10 from the bottom | defined, 137 s, the Ø 5 held Vertical under the first; cancelled |

Not run live: a construction rectangle or circle as the shape measured from, and a mirror or pattern of circles placed this way.

## Faster read-backs, and the fillet's helper line (0.64.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1044 × 505). All sketches were cancelled after.

| Check | Before | After |
| --- | --- | --- |
| `zoomTo` on Front, [0, 0] to [50, 50], 4.93 px/mm | 33 s | 21 s |
| L-bracket outline on Front from `#base_len`, `#wall_len` and `#thk` twice | 181 s | 120, 122 and 126 s; `ok: true`, `defined`, area 564 mm² each time (computed 564) |
| `slot` from [-4, 7] to [3, 7], width 4, on Top | 81 s | 73 s; `defined`, area 40.566 |
| Ø 60 outline with a bolt circle of 4 holes | 96 s | 78 s; `defined` |
| `sketchFillet` 6 mm in the bracket's inner corner, radius known from before | 14 s | 10 s; `defined` |
| the same in a page where no radius was typed yet | 23 s, helper line left | 37 s; four steps undone, `defined` |

Found on the way, and changed:

- The first faster version read nothing at the bracket's corner [50, 6], five times out of five, right after [50, 0]. A press shows
  the constraint icons of that corner about 40 px from it, there on the next corner, 30 px away. A press 1.2 s after the last one still
  met the icon and one after 1.3 s did not, wherever the pointer was. With the wait all six corners read, four rounds out of four.
- `sketchFillet` returned `ok: true` with `primed.undone: 0` and `underdefined`: its helper line was still there. The spot where it
  looked for the line had a point of another sketch, twice out of two. The same code was in earlier versions.

Not run live: a helper line for which no empty spot is found, and one that cannot be read once drawn (the second is in the unit
tests).

## Bolt circles, and variables defined twice (0.63.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows, Top plane at 3.86 px/mm. Onshape's Circumscribed polygon
takes a press for the centre and one for a corner; its construction circle runs through the corners.

| `boltCircle` | Result |
| --- | --- |
| 6 holes Ø 8 on Ø 40, centre [0, 0] | defined, 91 s: Ø 40, Ø 8 and Onshape's "6x"; cancelled |
| 4 holes `#thk + 1 mm` (7) on `#gd_w / 2` (40) at 45 degrees, with a Ø 60 outline and a Ø 16 bore in the same sketch (`Sketch 74`) | defined, 126 s; extruded 4 mm (`Extrude 71`, Part 63): 9889.73367 mm³, computed 9889.73367 |
| the same, pitch diameter then changed to 46 with `editDimension` | all four holes moved out; the same volume, as it should be |
| 10 holes Ø 7 on Ø 56, centre [0, 0] | defined; the polygon's sides are too close to the pitch circle, so 28 mm from the centre to a hole was typed; cancelled |
| 3 holes Ø 7 on Ø 24 at 90 degrees, centre [-14, -5], and 4 on `#base_len / 2 - 1 mm` (24), centre [14, 6], in one sketch | defined, 154 s for both; cancelled |
| 4 holes Ø 7 on Ø 40 at 45 degrees in a Ø 60 outline, once more with the final code | defined, 96 s; cancelled. A first try, with the computer busy, stopped before drawing: "The calibration line was not undone" |

Found on the way, and changed:

- `#gd_w` is defined twice in this tab, 12 mm and further down 80 mm. The first one was read, so the pitch circle came out at 6 mm and
  was refused. The last one counts now.
- The label of the pitch circle landed on the outline, which Onshape takes as a second pick. The label now goes where nothing is drawn.
- With the centre off the planes, Vertical was given after the centre's distances, whose line runs through the hole above the
  centre: the press took that line, and the ring could still turn. The constraint comes first now, and the holes are pressed beside
  such lines.

Not run live: planes other than Top, `setVariable` on a variable defined twice, more than ten holes.

## Rows found faster, and one part measured alone (0.62.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio (200 features, 62 parts), Chrome on Windows.

The fault: with Part 40 selected and scrolled out of the parts list, no row in the page is selected and the selection readout is
empty, so `clearSelection` found nothing to clear. `massProperties('Part 61')` then returned 5777.48083 mm³, which is Part 61
(5080) plus Part 40 (697.48083). The panel's own list named both. When the part left selected was the requested one, the press
deselected it and the reading stopped. Older versions have the same fault. Space cleared the selection out of the page as well.

The same sequence after the fix, each reading right after the list was scrolled somewhere else: Part 61 (four times) 5080,
Part 5 2844, Part 1 18994.69035, Part 62 473.85224, Part 40 697.48083, Part 59 1542.00003, Part 60 3293.69472. All ten right;
before, three of eight stopped and one was wrong.

| Step | 0.61.0 | 0.62.0, tab open for hours | 0.62.0, tab just reloaded |
| --- | --- | --- | --- |
| `massProperties`, five parts | 32 to 38 s | 2.0 to 8.8 s | 2.7 to 4.1 s |
| `revealRow('Sketch 73')`, near the end | 10.4 s | not scrolled | not scrolled |
| `revealRow('Sketch 33')`, in the middle | not timed | 7.1 s | 6.0 s |
| `showOnly('Part 59')`, 31 parts hidden | 7.5 s (24 hidden) | 25 s | 6.5 s |
| `showAgain()` | 12 s | 18 s | 4.1 s |

- A tab that has been open for hours is slow by itself: each time the parts list scrolled, Onshape was busy for 0.7 to 1 s, and
  twice that with the second scroll event sent until now. A reload brought it back, and the user stayed signed in.
- `showAgain` showed the same parts as before `showOnly`.

Not run live: the scroll event sent for a tab that is not being painted; a selection the panel refuses (unit test only).

## Ribs and open profiles (0.61.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows. Volumes in mm³.

| Step | Volume | Computed |
| --- | --- | --- |
| an L, 30 by 30 and 4 thick, drawn on Front, 20 wide (`Extrude 70`, Part 61) | 4480 | 4480 |
| `profile({ points: [[24, 4], [4, 24]], open: true })` on Front, `rib` 3 thick (`Rib 1`) | 5080 | 5080 |
| open path with a line, an arc of radius 10 and a line, a Ø 4 circle swept along it (`Sweep 5`, Part 62) | 473.85224 | 473.85224 |
| line 20 long, 5 above the floor of an open box 30 wide (Part 59), `rib` with `direction: 'normal'`, `extend: true`, `thickness: '#thk / 6'` (`Rib 2`) | 1542.00003 | 1392.00003 + 150 |

- `Rib 1` first went away from the part: "None of the ribs intersected a part". The Rib dialog says nothing of it before OK. The
  feature was undone and made the other way, 39 s in all.
- The sweep first stopped, and was cancelled: Onshape had turned New into Add, since the path starts beside other parts. With New
  chosen once more it made a part of its own. `loft` and `thicken` share that code; it did not come up for them.

Not run live: `merge: false`, `opposite`, several lines in one rib, an open profile with variables or inside `shapes`.

## Circles lined up by constraints (0.60.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows, Top plane at about 8 px/mm. One `shapes` call
(`Sketch 68`, 204 s): a rectangle `#width` (40) by 30 on the Origin, and five circles.

| Circle | Tied by | Dimensions of its own |
| --- | --- | --- |
| Ø 5 at [12, 9] | | diameter, 12, 9 |
| Ø 5 at [-6, 9] | Equal, Horizontal | 6 |
| Ø 4 at [12, -7] | Vertical | diameter, 7 |
| Ø 8 at [-9, -7] | Horizontal | diameter, 9 |
| Ø 11 at [12, 9], construction | Concentric | diameter |

The sketch read fully defined. Extruded 3 mm (`Extrude 69`, Part 60): 3293.69472 mm³, computed 3293.69472. Then one
`editDimension` with the first circle's `v` label, 9 to 8: the volume stays 3293.69472 and the centre of mass reads
[0.1674, 0.11446], computed [0.1674, 0.11446] with both Ø 5 holes moved (it would be 0.09657 had only one moved).

Not run live: `align: false`, coordinates with variables, a constraint that does not take, and planes other than Top.

## Mirror features and halves, shell by mm (0.59.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows. Volumes in mm³.

| Step | Volume | Computed |
| --- | --- | --- |
| half a box, 20 × 16 × 10 from the Right plane (`Extrude 66`, Part 57) | 3200 | 3200 |
| `mirror({ parts: 'Part 57', plane: 'Right', operation: 'Add' })` (`Mirror 1`), still one part | 6400 | 6400 |
| a Ø 6 boss, 14 high, added at [12, 40] | 6513.09734 | 6513.09734 |
| `mirror({ features: 'Extrude 67', plane: 'Right' })` (`Mirror 2`) | 6626.19467 | 6626.19467 |
| `shell({ faces: { view: 'Front', at: [[0, 5]] }, thickness: 1 })` (`Shell 1`), bosses hollowed too | 1965.66371 | 1965.66371 |
| a block 30 × 20 × 10 (Part 58) | 6000.00018 | 6000 |
| `mirror({ parts: 'Part 58', plane: 'Right' })` (`Mirror 3`), a new Part 59 | 6000.00018 | 6000 |
| `shell` of Part 59 from Top and Front, `thickness: '#thk / 6'` (1 mm), `opposite: true` (`Shell 2`) | 1392.00003 | 1392 |

The other parts were hidden with `showOnly` for both shells. The block is off by about a millionth of a mm in one side: its
sketch read fully defined, so this is probably the solver's tolerance (not looked into).

Not run live: mirror with Remove or Intersect, with a `scope` other than the part itself, or of several features at once.

## Sketching with some parts hidden, and faster (0.58.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1044 × 505), Top plane, 56 parts of which 30
were hidden by hand, and the default planes Top, Front and Right hidden too.

| Check | Result |
| --- | --- |
| `showOnly('Part 56')`, then `showAgain()` | the 25 parts that showed are hidden, then shown |
| `newSketch('Top')`, `zoomTo`, `slot` from [-4, 7] to [3, 7], width 4 (`Sketch 64`) | all parts hidden while drawing, area 40.566, fully defined |
| `closeSketch()` | `partsShown: true` |
| `Extrude 65`, 3 mm Remove through Part 56 | 2569.90835 mm³, computed 2569.90835 (2691.60746 before) |
| the parts that show after closing that sketch, and after cancelling three others | the same 25 |

Times, from a recording of every press during the same slot:

| Step | Before | After |
| --- | --- | --- |
| `showOnly`, 25 parts to hide | 60 s (0.57.0, 24 parts) | 7.5 s |
| `showAgain` | not timed | 12 s |
| hiding the parts for a sketch | 31 s (first version of this change; 0.57.0 hid none here) | 12.5 s |
| the slot without that | 90 s | 81 s |

Escape never dropped a selection in this browser: every read waited a second for it and then pressed again.

Not run live: a placement with the default planes showing (its order is as before), and two parts of one name.

## Labels of every size, and equal: false (0.57.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1044 × 505), Top plane, 7.7 to 8.8 px/mm
after `zoomTo`, other parts in view (some parts of this tab are hidden by hand, so Ghost Draft hides none while it draws).

One sketch with `shapes`: a rectangle `#width` by 24, a Ø 5.5 circle at [12, 6], one at [-12, -6] with `equal: false`, and one at
[12, -6] (`Sketch 62`), extruded 3 mm as Part 56 (`Extrude 63`). Then `editDimension` with the `label` and `mm` that came back:

| Step | Volume | Computed |
| --- | --- | --- |
| as drawn; only the third circle is Equal to the first | 2666.17535 | 2666.17535 |
| `diameter` of the first circle 5.5 to 7: two holes change, the `equal: false` one stays | 2577.81806 | 2577.81806 |
| `u` of the first circle 12 to 15 | 2577.81806, centre [-0.87747, 0.1659] | the same |
| `height` 24 to 30, then `u` again from the same label, 15 to 10 | 3297.81806, centre [-0.51085, 0.12968] | the same |

With `from: 99` on a dimension of 15 mm nothing was changed. A second sketch (`Sketch 63`, cut through Part 56 by `Extrude 64`)
with a `profile` 8 by 7, a `slot` 12 long and 4 wide and a hexagon 6 across: 2854.5882, computed 2854.58821. After editing
the profile to 10, the slot to 14 by 5 and the hexagon to 7: 2691.60746, computed 2691.60746.

Found on the way and fixed:

- `slot` gave up with "The centre line could not be drawn" because the profile's "8" lay over the middle of the line.
- The label of a slot's width was reported where Onshape first shows it, and nothing was there afterwards: the text moves in
  with the width, from 40 mm out at 20 mm to 8 mm out at 4 mm. After the fix [6, -3] came back, where the text is.
- `zoomTo` called twice with the same area said that the view did not zoom.

One failure without a known cause: of four slots drawn like this one, one stopped with "The slot's place was not set" and was
cancelled. The default planes are hidden in that tab (found with 0.58.0), so all four were placed from the Origin, the last
thing tried. The reason now says what was measured.

Not run live: the labels of `cornerCircles` and of a sloping slot, and planes other than Top.

Feature tree after: `… Fillet 5, Sketch 62, Extrude 63, Sketch 63, Extrude 64` (175 features). Nothing was deleted.

## Edges from several views in one feature (0.56.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1044 × 505), with `showOnly('Part 55')`: the
4 mm thick T of 0.55.0, 2128 mm³.

| Run | Result |
| --- | --- |
| `fillet` R1, `Front` [20, 2] and [-20, 2], `Right` [-46, 2], `Top` [3, -34] (`Fillet 5`) | `ok: true`, four edges, 71 s; 2123.06416 mm³, computed 2123.06416 (three edges of 4 mm and one of 11 mm) |
| the same with the `Top` point off the part, [3, -12] | `ok: false`, "nothing was picked", cancelled |
| `chamfer` from `Front` and `Top` with the view keys blocked while the dialog was open | `ok: false`, "The view did not turn to Front", cancelled, volume unchanged |

What the check rests on, read live: the front of the view cube is the same picture to the pixel (difference 0) each time a
view comes back, also between a sketch and a dialog, and 16 or more apart between Top, Front and Right. A turn takes about
0.4 s. A named view also fits the model to the window again, so an earlier `zoomTo` does not last through it.

Not run live: a `chamfer` from several views that succeeds, and the guide's bracket with its one fillet.

Feature tree after: `… Extrude 62, Fillet 5` (171 features). Nothing was deleted.

## Profiles from variables, held symmetric (0.55.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1044 × 505), other parts in view.
`#width` = 40, `#hole_d` = 5.5, `#thk` = 6, `#base_len` = `#wall_len` = 50. "Exact" means that every corner read back
where it was asked for.

| Run | Result |
| --- | --- |
| T outline on Top, `±#width / 2` and `±#hole_d` across (`Sketch 61`), extruded 4 mm as Part 55 (`Extrude 62`) | `ok: true`, `defined`, exact; volumes below. One dimension short, see failure 3 |
| the same T with the final drawing code, 4.4 px/mm | `ok: true`, `defined`, exact; 2 Symmetric and 5 dimensions (`#width`, `2 * (#hole_d)`, 56, `-(-56 mm + #width / 4)`, 34), none skipped; 251 s with the zoom; cancelled |
| stadium on Top: two lines, a tangent arc whose height follows `#width`, `close: 'tangent'` | `ok: true`, `defined`, exact, 6 dimensions, 155 s; cancelled |
| L-bracket outline on Top, `#base_len`, `#wall_len`, `#thk` twice, 4.93 px/mm, then `sketchFillet` `#thk` in the inner corner | `ok: true`, `defined`, exact, about 170 s; the fillet too, 21 s; cancelled |
| the same on Front, fillet R6 (the base sketch of the design guide's bracket) | `ok: true`, `defined`, exact, 181 s; the fillet too, 14 s; cancelled |

`flexTest` on `#width` with Part 55, `centred: 'x'`, put back after. The centre of mass stayed at x = 0:

| `#width` | Volume | Computed |
| --- | --- | --- |
| 40 | 2128 | 2128 |
| 60 | 3908 | 3908 |
| 30 | 1538 | 1538 |

Failures on the way, each fixed and the outline run again:

1. Two corners read nothing under constraint icons (`ok: false`, sketch right). They are read once more at the end.
2. The view reset in the middle of a sketch: a placing press had landed on the view cube.
3. `ok: true` with the 34 mm height missing: the top edge had snapped to a point of an older sketch. Profiles are now drawn
   unsnapped. `Sketch 61` is from before this fix, and its top edge is still tied to that point.
4. The stadium's height was not placed, its label being on another part. Labels now start close to the outline on each side.
5. On Front, Horizontal on the bottom edge took a point of a sketch on Top, 95 mm behind (`Point: 14.141 95.178 0.000`):
   `ok: false`, `underdefined`. A line is now constrained only where a press reads that line's length.

Not run live: the Right plane, a pair mirrored about v = 0, a profile with variables inside `shapes`, and the bracket
extruded from this outline.

Feature tree after: `… Extrude 61, Sketch 61, Extrude 62` (170 features). Nothing was deleted.

## Four corner holes (0.54.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1044 × 505), Top plane, other parts in
view, 6.8 px/mm after `zoomTo`. `#base_len` = 50, `#thk` = 6, `#width` = 40, `#hole_d` = 5.5.

| Run | Result |
| --- | --- |
| `cornerCircles` `#base_len - 12 mm` by `#thk * 4`, diameter `#hole_d`, centre [0, 0] | `ok: true`, `defined`, first try, 100 s; a dash-dotted rectangle, one Ø and two spacings on screen; cancelled |
| the same with diameter `#hole_d - 1.5 mm` (`Sketch 60`), cut through Part 52 (`Extrude 61`) | `ok: true`, `defined`; volumes below |
| in one sketch: `rectangle` `#width` by 30, `cornerCircles` `#width - 12 mm` by 18 with Ø 4, and a Ø 8 circle, all centred on `['#width / 2', 0]` | `ok: true`, `defined`, 201 s; cancelled |

`flexTest` on `#base_len`, put back both times. At 40 the plate ends at ±20, so holes left at ±19 would run off it and
take away less:

| `#base_len` | Volume | Computed | Centre of mass y | Computed |
| --- | --- | --- | --- | --- |
| 50 | 3688.31581 | 3688.31581 | 0.33608 | 0.33608 |
| 70 | 5248.31581 | 5248.31581 | 0.60201 | 0.60201 |
| 40 | 2908.31581 | 2908.31581 | 0.09613 | 0.09613 |

(The y moves because the plate has a slot on one side that grows with `#base_len`. `flexTest` was told `centred: 'y'`,
which was wrong for this plate, and said `ok: false` for that reason only.)

Known limit, in `rectangle` and not new: `width: 40` with the centre at `'#width / 2'` has an edge on the plane only while
`#width` is 40. Its placing dimension did not land (`ok: false`, "No placement pick measured 40 mm from Right"), and a
grey dimension was left in the sketch, which was cancelled. With `width: '#width'` it works.

Not run live: a construction rectangle that fails half way, and planes other than Top.

Feature tree after: `… Extrude 60, Sketch 60, Extrude 61` (168 features). Nothing was deleted.

## Small rounded corners (0.53.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1044 × 505), Top plane, other parts in
view. The first two runs were at 6.84 px/mm after `zoomTo` and started from a freshly loaded page, where Onshape previews R20.

| Run | Result |
| --- | --- |
| `rectangle` 7.5 by `#thk`, centre `['#width / 10', 5]`, `cornerRadius: '#thk / 4'` (`Sketch 59`), cut through Part 52 (`Extrude 60`) | `ok: true`, `defined`, four round corners seen on screen; 3839.11226 mm³, computed 3839.11226 (3968.31801 less 129.20575) |
| `sketchFillet` with `radius: 1.5` on the four corners of a sharp 7.5 by 6 rectangle | `ok: true`, `defined`, three corners checked round, the first not checked (under its label), all four round on screen; cancelled |
| a radius typed that Ghost Draft does not know of: R30 on 80 by 70, its record of it removed, then `rectangle` 50 by 44 with `cornerRadius: 5` | `ok: false`, "No radius box opened …"; cancelled, and the same call in a new sketch `ok: true`, `defined`, four round corners on screen; cancelled |

Before the fix the same rectangle came back as `ok: true` with three of four corners round: the preview's drag handle lay
over the fourth and took the press. The same was seen with `sketchFillet`, which said `checked: false` there and still `ok`.

Once, `zoomTo` right after the first `newSketch` in a fresh page did not zoom, and said so. The same call again did. It
now tries again by itself. **Not run live**: that second try, since the next fresh page zoomed at the first one.

It is slow: 150 s for the rounded rectangle, 144 s for the four corners alone.

Feature tree after: `… Extrude 59, Sketch 59, Extrude 60` (166 features). Nothing was deleted.

## Rectangles and slots placed by variables (0.52.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1044 × 505), Top plane, other parts in
view. `#width` = 40, `#thk` = 6, `#hole_d` = 5.5, `#base_len` = 50.

| Run | Result |
| --- | --- |
| `rectangle` `#width` by `#thk` at `[20, '#thk + 8 mm']`: its near edge is at 0 only while `#width` is 40 | `ok: true`, `defined`, placed by its far edge (`20 mm + #width / 2`) and `#thk + 8 mm - #thk / 2`; corners read [0, 11] and [40, 17]; cancelled |
| sloping `slot` from `['#thk', -18]` to `['#width - 8 mm', '-#thk']`, `width: '#thk'` | with that rectangle in the sketch it failed (below); alone `ok: true`, `defined`, run typed as `#width - 8 mm - #thk`, ends read [6, −18] and [32, −6]; cancelled |
| `slot` from `['-#width / 2 + 8 mm', 0]` to `['#width / 2 - 8 mm', 0]`, 6 wide | `ok: true`, `defined`, Symmetric about Right and Coincident with Front, ends read [±12, 0], 3 tries; one slot in the sketch, seen on screen; cancelled |
| upright `slot` from `['#base_len / 2', '#thk']` to `['#base_len / 2', '#thk + 14 mm']`, 5 wide | first run: its label was off the top of the screen, and the place was not set (it said so); after the fix `ok: true`, `defined`, ends read [25, 6] and [25, 20], 1 try; cancelled |
| `rectangle` `#width - 12 mm` by `#thk * 4` at `['#width / 4', '#thk']`, `cornerRadius: 3` | failed at first (below); after a 70 by 56 rectangle with the same radius in the sketch `ok: true`, `defined`, corners were read at [−4, −6] and [24, 18] before rounding; cancelled |
| in one sketch (`Sketch 58`), `rectangle` `#hole_d` by 4 at `['-#base_len / 2 + 12 mm', 8]` and `slot` from `['-#base_len / 2 + 8 mm', -8]` to `['#base_len / 2 - 20 mm', -8]`, 4 wide | `ok: true`, `defined`, the slot in 2 tries |

Both cut through the plate (Part 52, `Extrude 59`), then `flexTest` on `#base_len`, put back both times:

| `#base_len` | Volume | Computed | Centre of mass x | Computed |
| --- | --- | --- | --- | --- |
| 50 | 3968.31801 | 3968.31801 | 0.36704 | 0.36704 |
| 70 | 5528.31801 | 5528.31801 | 0.5144 | 0.51440 |
| 40 | 3188.31801 | 3188.31801 | 0.23928 | 0.23928 |

Three runs failed before that, all with a rectangle and a slot in one sketch. Twice the press that places the slot
landed on a dimension of the rectangle and selected it, so no slot was drawn. (The 3 tries above were probably the same with the
edge of a part underneath, 3 mm from the line like the press.) In the third the slot was exact, but its
ends were read from too far off (2.4 px/mm) and a corner was taken for the centre. Both are fixed as in the changelog.
No unit test replays the slot's presses: the test page has no canvas geometry for them.

The first `rectangle` with `cornerRadius` after a slot stopped with "No tool named "Sketch fillet"": the toolbar showed
Slot for the group, and the search lists the tool as "Fillet". A test replays the search.

Rounding then failed twice more, with "No radius box opened", on 7.5 by 6 and on 28 by 24 mm. Onshape previews the corners
at the last radius typed, R20 here, and opens no box while that does not fit; on the second it left two corners at R20. With
R3 typed once on a rectangle that has room for R20, the same 28 by 24 came out right. Fixed in 0.53.0.

Not run live: the report of a slot placed twice.

Feature tree after: `… Extrude 58, Sketch 58, Extrude 59` (164 features). Nothing was deleted.

## Positions and expressions (0.51.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows, Top plane, on the rounded plate of 0.48.0
(Part 52, `#base_len` = 50 by 30 by 3, 4407.29201 mm³), other parts in view.

| Run | Result | Volume and centre of mass |
| --- | --- | --- |
| `circle({ diameter: '#hole_d', center: ['#base_len / 2 - 8 mm', 0] })` (`Sketch 57`), cut through Part 52 | `ok: true`, `defined`, placed by `#base_len / 2 - 8 mm`, centre read [17, 0] | 4336.01712, x = −0.27944 |
| `flexTest` `base_len` 70 | first run: right measurements, but the variable was **not set back** (`restored: false`, and it said so); set back by hand | 6136.01712, x = −0.31363 as computed for a hole that follows (−0.19747 had it stayed) |
| the same after the fix, then `base_len` 40 | `ok: true`, put back both times | 6136.01712, −0.31363; 3436.01712, −0.24892 |
| `circle({ diameter: '#hole_d - 1.5 mm', center: ['-#width / 4', '#thk'] })` | `ok: true`, `defined`, typed as `-(-#width / 4)`, centre read [−10, 6], Ø 4; cancelled | |
| `shapes` with Ø 7 circles at `['-#width / 2', '-#width / 4']` and `['-#width / 2', '#width / 4']`, then `mirror` of both about `u` (the pattern of the guide's boss sketch) | `ok: true`, `defined`, 4 circles, the second Equal to the first, 244 s with the zoom; cancelled | |

The variable's dialog had opened after the 5 s wait for it, and stood open at 70 mm. A test replays that.

Not run live: a polygon's centre from a variable, expressions in rectangle, slot and `sketchFillet` sizes, and the
guide's enclosure itself.

Feature tree after: `… Chamfer 2, Sketch 57, Extrude 58` (162 features). Nothing was deleted.

## Hole, fillet and chamfer sizes from variables (0.50.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows, on the hexagon (Part 54, 40 across flats,
3 thick, 4156.92194 mm³) with the 23 other visible parts hidden by `showOnly`. `#hole_d` = 5.5, `#thk` = 6.

| Run | Result | Volume | Computed |
| --- | --- | --- | --- |
| Ø6 circle at [10, 0] (`Sketch 56`); `hole({ points: { view: 'Top', at: [[10, 0]] }, diameter: '#hole_d', end: 'Through all', scope: 'Part 54' })` | `ok: true`, `Ø 5.5 mm THRU`, `Diameter: #hole_d` | 4085.64705 | 4085.647 |
| `fillet({ edges: { view: 'Top', at: [[0, −20]] }, radius: '#thk / 6' })` | `ok: true`, `Fillet 4`, `Radius: #thk / 6` | 4080.62755 | 4080.636 |
| `chamfer({ edges: { view: 'Top', at: [[0, 20]] }, distance: '#thk / 4' })` | `ok: true`, `Chamfer 2`, `Distance: #thk / 4` | 4053.99727 (26.63028 less) | 26.63028 less |
| `flexTest` `hole_d` 8; `thk` 9; `thk` 12 | all `ok: true`, put back | 3974.4757; 4013.64839; 3956.24556 | 3974.484; 4013.660; 3956.261 |

Every difference is the fillet's: it takes 0.008, 0.012 and 0.015 mm³ more than computed at radius 1, 1.5 and 2,
0.16 to 0.08 % of what it removes. Not explained; its ends run into faces at 120°, where earlier fillets, exact to
five decimals, ended square.

The same hole with `opposite: true` first stopped at an empty Merge scope, then, with the scope picked, ended in "None
of the holes intersected a part. (undone)": a hole from a Top sketch goes up, as an extrude does, and it had been
turned away from the part.

Not run live: a hole that needs `opposite`, and a Blind depth, counterbore or countersink from a variable.

## Constrain and draw in mm (0.49.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1044 × 505), Top plane, other parts
in view. One sketch, `zoomTo({ from: [0, 0], to: [44, 34] })` (7.25 px/mm), then cancelled:

- `draw('Line', …, { mm: true })` through the seven corners of a 44 × 34 L, 7 thick: `ok: true`.
- `constrain('Horizontal', [[30, 25]], { mm: true })`, on empty canvas: `ok: false`, "Nothing to constrain at [30,25]".
- `Coincident` [0, 0] with `Origin` (took `Point:0.000mm0.000mm0.000mm`), two `Horizontal`, two `Vertical` (took
  `Length:36.966mm`, `6.959`, `27.035`, `6.984`), `Equal` on the two ends: all `ok: true`.
- Three dimensions, 44, 34 and 7: `defined` after the third. 75 s from the first line to there.

The bottom and left lines were made level and upright by Onshape's own snapping while drawing. Not run live: mm
picks on Front and Right, and a press that selects a face.

## Rounded rectangles, slots and polygons that keep their design (0.48.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1044 × 505), Top plane, among
50 other parts, some hidden before, so none are hidden while sketching.

By hand first: with Sketch fillet on, three corners pressed and then Enter rounded all three, with one `R6`
dimension on the first; typing `4 mm` changed all three.

| Run | Result | Volume at 3 mm, and after `flexTest` |
| --- | --- | --- |
| `rectangle({ width: '#base_len', height: 30, center: [0, 0], cornerRadius: '#thk' })` (50 × 30, R6) | `ok: true`, `defined`; three dimensions, `fx 50`, `30`, `fx R6` | Part 52 4407.29201; `base_len` 70: 6207.29201, centre [0, 0, 1.5] both times |
| `slot({ from: [−16, 0], to: [16, 0], width: '#thk' })` | held Symmetric about `Right`, but the width label was off the zoomed screen: `ok: false`. The width was then set with `editDimension` | Part 53 660.823; `thk` 8: 918.79645, centred |
| `slot({ from: [−15, 2], to: [15, 2], width: '#thk' })` after the fixes | `ok: true`, `defined`, label `20 mm` → `#thk`, ends exact; cancelled | |
| `polygon({ center: [0, 0], sides: 6, diameter: '#width' })` | `ok: true`, `defined`; the circle's diameter `#width`, centre Coincident with both planes | Part 54 4156.92194; `width` 50: 6495.19053, centred |

All volumes are as computed: (50·30 − (4 − π)·36)·3, (32·6 + 9π)·3, 6·20²·tan 30°·3.

Found on the way, each fixed here:

- After `zoomTo`, an 80 mm rectangle's corner lay on the view cube. The press turned the view back to Top, the
  zoom was lost and nothing was drawn. That corner of the canvas now counts as off screen.
- The slot's width was worked out as 47.5 mm from the area of a part under it. With parts in view, 20 mm is
  assumed now, and the label has to read it before anything is typed.
- `Z` zooms out by uneven steps (four presses: 9.7 to about 0.65 px/mm), so the named view is used to go back.
- A calibration line was reported as not undone because a part's corner lay where it had ended.
- Twice a cancelled sketch stayed in the tree. Onshape then offers "Sketch 55 has been canceled. Restore". Not
  explained: it did not happen again in ten more cancels. `cancelSketch` now returns false when it does. Both
  sketches were used for the runs above.

Not run live: the check that a corner stayed sharp, a polygon whose circle is too close to its edges, a rounded
rectangle off the axes, and mirrors and patterns of the new rounded rectangle.

Feature tree after: `… Fillet 3, Sketch 53, Extrude 55, Sketch 54, Extrude 56, Sketch 55, Extrude 57`
(156 features), parts `Part 1 … Part 54`. Nothing was deleted.

## showOnly, assignMaterial, undone errors, and the bracket finished (0.47.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1044 × 505), on the bracket
(Part 51) of 0.45.0, among 50 other parts, 30 of them hidden before.

Read by hand first: Onshape's Isolate makes the other parts transparent and not pickable, but closes when another
tool opens: a fillet with it on still picked an edge of another part. Each part row's own eye hides and shows that
part and selects nothing.

| Run | Result |
| --- | --- |
| `assignMaterial({ part: 'Part 49', material: 'abs' })` | `ok: true`, `ABS`, 0.71387 g = 678.584 mm³ · 1.052 g/cm³ |
| the same with `6061` | refused: `No material is named exactly "6061". The library has: Aluminum - 6061` |
| `showOnly('Part 51')` | `ok: true`, 20 parts hidden, 39 s |
| `fillet({ edges: { view: 'Right', at: [[−20, 3], [20, 3]] }, radius: 70 })` (too large) | `ok: false`, "The new feature has an error: End boundary intersects unfilleted edge. (undone)", feature count as before |
| the same with `radius: 6` | `ok: true`, `Fillet 2`, 22206.11958 mm³ |
| `fillet({ edges: { view: 'Top', at: [[3, −20], [3, 20]] }, radius: 6 })` | `ok: true`, `Fillet 3`, 22113.41159 mm³; the guide says 22,113.41 |
| `showAgain()` | `ok: true`, the same 20 parts shown, 37 s |
| `showOnly('Part 1')`, hidden before | refused, nothing changed |
| `flexTest` `thk` 6 → 8, `volumes: 28741.54` | `ok: true`, 28741.53991 |
| `flexTest` `width` 40 → 60, `centred: 'y'` | `ok: true`, 33547.92491 = 33733.3409 − 185.41598 |

`showOnly` leaves surfaces and sketches as they are. Feature tree after: `… Extrude 54, Fillet 2, Fillet 3`
(150 features). The failed fillet from trying Isolate was taken back with Undo.

## flexTest and the centre of mass (0.46.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows, on the bracket (Part 51) and the
centred plate (Part 50) made for 0.44.0 and 0.45.0. Read by hand first: the mass panel's `Center of mass x
coordinate` rows stay blank for a part without a material. Aluminum 6061 was assigned by hand to Parts 50 and 51.

| `flexTest` | Result | Volume and centre at the new size |
| --- | --- | --- |
| `width` 40 → 60, `centred: 'y'`, `volumes: 33733.34` | `ok: true` | 33733.3409 mm³, [14.51987, 0, 14.51987] |
| `wall_len` 50 → 60, `centred: 'z'` (it should not stay) | `ok: false`, "Part 51 did not stay centred: its centre of mass moved from z = 14.47742 to 18.41502 mm" | 24698.82758, [13.36215, 0, 18.41502] |
| `gd_w` 80 → 100 on Part 50, `centred: ['x', 'y']`, `volumes: 12000` | `ok: true` | 12000, [0, 0, 1.5] |
| Part 49 (no material), `centred: 'y'` | refused before anything was changed | |

Every run that changed a variable put it back (`restored: true`), and volume and centre read as before. The
bracket's volumes and centres agree with a separate calculation to three decimals. About 13 s a run.

With the full test suite running on the same computer: a run stopped before the change ("Requested part is not the
sole selected row"), and another stopped at the change ("Field \"Value\" did not retain 30 mm") and put the variable
back. After the longer waits, under the same load: `width` 40 → 30 gave 16581.57092 mm³ and 40 → 60 gave
33733.3409, both centred and `ok: true`.

A variable that does not exist: `ok: false`, "No row named …", nothing changed, after 48 s (the whole feature and
parts lists, 148 features in a small window, are searched twice).

Not run live: a variable that causes an error, a restore that fails, a variable worked out from others.

## The design guide's L-bracket, zoomTo and mirrored circles (0.45.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1044 × 505), among 50 other
parts. Example 1 of `skill/designing-parts.md`, followed as written:

| Step | Result | Volume of Part 51 |
| --- | --- | --- |
| Five variables; on Front, `draw('Line', …)`, one Coincident, three Horizontal, three Vertical, one Equal, three dimensions typed as `#base_len`, `#wall_len`, `#thk`, `sketchFillet` 6 (`Sketch 50`) | every call `ok: true`; `defined` after the third dimension | |
| `extrude({ …, depth: '#width', symmetric: true })` | `ok: true` | 22869.02664 mm³ = (300 + 264 + (1 − π/4)·36)·40 |
| Base holes on Top, first try | refused: Ø5.5 at 2.38 px/mm is 13 px | |
| `zoomTo({ from: [0, −20], to: [50, 20] })`, then the holes with `mirror` about v (still by a line) | 2.38 → 6.14 px/mm; `ok: true`, 171 s in all | 22583.92711 after the cut: 285.0995 = 2·π·2.75²·6 less |
| Wall holes on Right, `mirror` about u by a line | `ok: false` after 6 minutes: "Mirror line not placed on the axis"; cancelled | |
| The same with the circles tied by Equal and Symmetric | `ok: true`, 79 s | 22298.82758 after the cut |
| `#thk` 6 → 8 → 6 | no errors | 28988.76122, as computed, then 22298.82758 |
| `#width` 40 → 60 → 40 | no errors | 33733.3409, as computed, then 22298.82758 |

Corner fillets: the first one picked an edge of another part standing in front of the bracket in the Right
view, and ended in error. It was taken back with Undo (features 149 → 148, both parts unchanged). They need a
tab without other parts and are not run live.

Zoom, read by hand first: scrolling the wheel zooms (down is in), but Onshape ignores a synthetic wheel event.
`Shift+Z` zooms about the middle of the canvas. `W` then a drag zooms to the dragged window, and both the key
and the drag work when synthetic.

Not run live: mirroring several circles in one call.

## Rectangles centred by symmetry (0.44.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1044 × 505), Top plane.

- By hand first: a rectangle drawn from [−32, −17] to [28, 23], then Symmetric on its bottom corners and
  `Right`, and on its left corners and `Front`. It moved to be centred on the Origin.
- `#gd_w = 60 mm`; `rectangle({ width: '#gd_w', height: 40, center: [0, 0] })` (`Sketch 49`): `ok: true`,
  `defined`, two dimensions and two Symmetric constraints, corners read [−30, −20] and [30, 20]. Extruded
  3 mm: Part 50 7200 mm³.
- `setVariable({ name: 'gd_w', value: 80 })`: Part 50 9600 mm³. In the reopened sketch one corner read
  [−40, −20] and the opposite corner 89.443 mm from it (√(80² + 40²)), so [40, 20]: still centred.
- `shapes([{ rectangle: { width: 50, height: 30, center: [0, 20] } }, { circle: { diameter: 16, center: [0, 20] } }])`:
  `ok: true`, `defined` (symmetric across, dimensioned up). Cancelled.
- Off both axes as before: `rectangle({ width: 40, height: 30, center: [35, −20] })` placed by 15 and 5 mm,
  corners read [15, −35] and [55, −5]. Cancelled.

`skill/designing-parts.md`: its three worked examples are computed, not run live; the guide says so.
Feature tree after: `… Thicken 7, #gd_w = 80 mm, Sketch 49, Extrude 51`; parts `Part 1 … Part 50`. Nothing was deleted.

## Loft, sweep and thicken with Add, Remove, Intersect (0.43.0)

Run live 2026-12-25 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1044 × 505). Each row works
on the part the row before it left. The part count stayed the same in every Add, Remove and Intersect.

| Run | Result | Volume |
| --- | --- | --- |
| `extrude({ sketch: 'Sketch 17', depth: 15, operation: 'New' })` (20 × 20 box) | `ok: true` | Part 45 6000 mm³ |
| `loft({ profiles: ['Sketch 17', 'Sketch 18'], operation: 'Remove', scope: 'Part 45' })` | `ok: true`, `Loft 2` | 2500 = 6000 − 3500 (the frustum) |
| the same, `Add` | `ok: true`, `Loft 3` | 6000 |
| the same, `Intersect` | `ok: true`, `Loft 4` | 3500 |
| `extrude({ sketch: 'Sketch 19', depth: 20, symmetric: true, operation: 'New' })` (Ø30 disc) | `ok: true` | Part 46 14137.16694 = 4500π |
| `sweep({ profiles: 'Sketch 20', path: 'Sketch 19', operation: 'Remove', scope: 'Part 46' })` | `ok: true`, `Sweep 2` | 10959.66407 = 4500π − 3177.50287 (the inner half of the ring, by Pappus) |
| the same, `Add` | `ok: true`, `Sweep 3` | 18361.86737 = 4500π + 750π² − 3177.50287 |
| the same, `Intersect` | `ok: true`, `Sweep 4` | 7402.2033 = 750π² |
| Ø20 circle at [−120, 65] (`Sketch 48`), extruded 6 mm; `surfaceExtrude` of it 8 mm; `thicken({ surfaces: 'Surface 3', thickness: 2, operation: 'Add', scope: 'Part 49' })` | `ok: true`, `Thicken 5` | Part 49 2990.79621 = 952π |
| `surfaceExtrude` 3 mm; `thicken` 1 mm, `Remove` | `ok: true`, `Thicken 6`, arrow set back | 2792.87587 = 889π, outward |
| `surfaceExtrude` 8 mm; `thicken` 2 mm, `Intersect`, `opposite: true` | `ok: true`, `Thicken 7` | 678.58401 = 216π, inward |

Found on the way, each fixed here:

- A first thicken series on Part 48 gave 895π for Remove and 159π for Intersect: exact for a wall growing
  inward, where Add had grown outward. Read in the open dialog: choosing Remove or Intersect turns the arrow,
  choosing New or Add turns it back. The runs on Part 49 are after the fix.
- `Thickness 1` and `Depth` once each kept their default (5 and 25 mm) and the feature was cancelled. For
  `Depth` the page was in the background at the time. With the browser's focus and blur blocked by hand,
  the fixed version typed a 7 mm depth and it was kept.

An 8 mm surface on `Sketch 23`, where a 10 mm one already stands, added nothing: Onshape kept two surfaces,
and `surfaceExtrude` reported it as a failure. `Extrude 42` is left in place.

Not run live: a scope of several parts, a Remove that splits a part, a cut that misses its part.

Feature tree after: `… Extrude 39, Loft 2 … Loft 4, Extrude 40, Sweep 2 … Sweep 4, Extrude 41, Extrude 42,
Sketch 48, … Thicken 7`; parts `Part 1 … Part 49`. Nothing was deleted.

## Sketch fillet (0.42.0)

Run live 2026-12-24 in the "Ghost Draft 2" Part Studio, same setup as the polygon runs below.

First checked by hand on a 20 × 12 rectangle:
- With Sketch fillet on, a press on a corner selects its point and shows a preview at the last radius
  used (R20 at first, red because it did not fit), with an `R…` label wherever it lands.
- Typed digits and Tab do nothing. A double press on the label opens the canvas box at `20 mm`; typing
  `3 mm` made an R3 fillet with its own R3 dimension.
- On the next corner, Enter opened the same box (`3 mm`, with ✓ and ✗). Typing `4 mm` made an R4.
- The corner's point stays after the fillet, where the rectangle's dimensions hang on it.

| Run | Result | Volume |
| --- | --- | --- |
| `rectangle({ width: 20, height: 12, center: [−90, 10] })`, then `sketchFillet({ at: [[−100, 4], [−80, 4], [−80, 16], [−100, 16]], radius: 3 })` with the first check (no point after) | all four R3 fillets made; the check wrongly said the corners were still there; the sketch was cancelled | |
| The same with `radius: 2.5` (last radius 3, so the typed value had to take), the final code | `ok: true`, all four corners, sketch `defined` | Part 44 703.90486 mm³ = (240 − (4 − π)·2.5²)·3 |

`extrude({ sketch: 'Sketch 47', depth: 3, operation: 'New' })`. Nothing was deleted.

## Polygon (0.41.0)

Run live 2026-12-24 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1571 × 795), Onshape build
1.225.1002124, on the Top plane (3.85 px/mm), while another program kept the machine busy.

First checked by hand:
- Inscribed polygon (`Inscribed polygon` on the toolbar) takes a press for the centre and a press that
  marks the middle of an edge.
- `◀ 6 ▶` then shows by the pointer; typed digits set the number of sides (`5`, `12`), and Enter makes
  the polygon.
- The construction circle sits inside, touching each edge's middle, with a point there. There is a centre
  point and a sides count (`5x`), but no dimension. The tool stays on until Escape.
- On a pentagon, read point by point: a corner 12.16 mm from the centre, edges 14.293 mm, and the centre
  9.836 mm from the edge middles (= 12.16·cos 36°).
- Earlier tries went wrong in three ways. A Horizontal pressed at an edge's middle took the circle. A model
  with the corners on the circle measured R where a half-height was expected. Pressing above the centre
  put a corner at the bottom of a pentagon. The dimension guard refused each wrong measurement before
  typing.

| Run | Result | Volume |
| --- | --- | --- |
| `polygon({ center: [55, 40], sides: 6, diameter: 20 })` (an earlier build, same drawing) | `ok: true`, `defined`, corner [60.774, 30] | Part 38 1039.23048 mm³ = 6·10²·tan 30°·3 |
| `polygon({ center: [−60, 50], sides: 12, diameter: 16 })` (an earlier build) | `ok: true`, `defined`, corner [−57.856, 42] | Part 39 617.35494 mm³ = 12·8²·tan 15°·3 |
| `polygon({ center: [−20, 55], sides: 5, diameter: 16 })` | `ok: true`, `defined`, corner [−14.188, 47] | Part 40 697.48083 mm³ = 5·8²·tan 36°·3 |
| `polygon({ center: [90, 30], sides: 3, diameter: 16 })` | `ok: true`, `defined`, corner [103.856, 22] | Part 41 997.66127 mm³ = 3·8²·tan 60°·3 |
| `polygon({ center: [25, 15], sides: 6, diameter: 12 })` | `ok: true`, `defined`, corner [28.464, 9] | Part 42 374.12297 mm³ = 6·6²·tan 30°·3 |
| `polygon({ center: [−60, 20], sides: 12, diameter: 14 })` | `ok: true`, `defined`, corner [−58.124, 13] | Part 43 472.66238 mm³ = 12·7²·tan 15°·3 |

Each was extruded with `extrude({ sketch, depth: 3, operation: 'New' })`. The last four ran on the final
code. Probe sketches were cancelled. Nothing was deleted.

## Over-defined dimension undone (0.40.1)

Run live 2026-12-24 in the "Ghost Draft 2" Part Studio, same setup as the slot runs below.

- In `Sketch 40`, `slot({ from: [−95, −60], to: [−75, −60], width: 8 })` returned `ok: true` and `defined`.
  `dimension({ kind: 'radius', center: [−75, −60], size: 4, angle: [45, −45, 0], value: 3 })` then
  over-defined the sketch. With the 0.40.0 code (one undo) an `R4` stayed at its measured value. A press on
  it shows no readout and opens no box, so it cannot be found and checked from the page. One more undo by
  hand removed it, and the slot's `Ø8` and `20` stayed.
- With the fix, the same call returned `ok: false` "… undone". No R label was left, the `Ø8` and `20` were
  still there, and `sketchState()` read `defined`. `extrude({ sketch: 'Sketch 40', depth: 3, operation: 'New' })`
  gave Part 37 630.79645 mm³, the same slot as Parts 34–36.

Feature tree after: `… Sketch 39, Extrude 30, Sketch 40, Extrude 31` (Features 95); parts `Part 1 … Part 37`.
Nothing was deleted.

## Slot (0.40.0)

Run live 2026-12-24 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1571 × 795), Onshape build
1.225.1002124, on the Top plane (3.75 px/mm), while another program kept the machine busy.

First checked by hand: Slot (opened through tool search) takes a press on a line, then a press to place it.
It comes out 20 mm wide whatever the pointer's distance, whether the pointer moves out in steps or not,
and whether or not other geometry is near. No value box opens. The slot comes with its own width dimension:
a diameter label straight up (+v) from the `to` end, 40 mm out for 20 mm. That is why a radius dimension on
an end over-defined the sketch every time. A double press on the label opens its box at `20 mm`. Typed there,
the width changes; with the centre line free, the line moves as well (about 6 mm for 20 → 8).

| Run | Result | Volume |
| --- | --- | --- |
| `Sketch 37`: `slot({ from: [60, −55], to: [80, −55], width: 8 })` | `ok: true`, `placedWidth` 20.0002, length, place (60, 55 mm) and Horizontal set, width `20 mm` → `8 mm`; ends read [60, −55] and [80, −55]; sketch `defined` | Part 34 630.79645 mm³ = (20·8 + 16π)·3 |
| `Sketch 38`: `slot({ from: [62, −25], to: [78, −37], width: 8 })` (sloping) | length (aligned), place (62, 25 mm), `to` placed (37 mm), width `20 mm` → `8 mm`; ends exact; `defined`. The area could not be read: the length's label covered every spot tried | Part 35 630.79645 mm³ |
| `Sketch 39`: `slot({ from: [100, −15], to: [100, −35], width: 8 })` (vertical, the final code) | `ok: true`, Vertical set, `area` 210.265 (= 20·8 + 16π); ends exact; `defined` | Part 36 630.79645 mm³ |

Each extrude was `extrude({ sketch, depth: 3, operation: 'New' })`. Not run live: a width given as text.
Probe sketches were cancelled.

Found here and fixed in 0.40.1 (below): `dimension()` undid only once when its value over-defined the sketch.

Feature tree after: `… Sketch 37, Extrude 28, Sketch 38, Extrude 29, Sketch 39, Extrude 30` (Features 93);
parts `Part 1 … Part 36`. Nothing was deleted.

## Offset (0.39.0)

Run live 2026-12-24 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1571 × 795), Onshape build
1.225.1002124, on the Top plane (3.84 px/mm), while another program kept the machine busy.

Read live first, by hand: with Offset on, a press on a curve selects it, and the pointer on one side shows a
preview 5 mm out, with a distance label half way out on the pointer's ray and a flip arrow beyond. A press on
empty canvas, on the label or on the arrow does not make the offset. A press on the preview curve elsewhere
opens a canvas box reading `5 mm` (flip, OK, cancel). Typing the distance makes the offset (a 30 mm edge
offset 4 mm). A synthetic press on the preview opened the box only after several seconds, or after Enter.

| Run | Result | Volume |
| --- | --- | --- |
| `Sketch 36`: Ø10 circle at [−75, −15] (`shapes`), `offset({ circle: { center: [−75, −15], diameter: 10 }, side: 'out', distance: 3 })` | `ok: true`, the check at 135 degrees read `Diameter:16.000mm`; sketch `defined` | |
| `extrude({ depth: 4, operation: 'New', regions: { view: 'Top', at: [[−75, −21.5]] } })` (a point in the ring) | `ok: true`, `Extrude 27`, parts 32 → 33 | Part 33 490.08845 mm³ = π(8² − 5²)·4 = 156π |

Not run live: `lines`, `side: 'in'`, a distance given as text. The probe sketches were cancelled.

Feature tree after: `… Sketch 35, Extrude 26, Sketch 36, Extrude 27` (Features 87); parts `Part 1 … Part 33`.
Nothing was deleted.

## Trim (0.38.0)

Run live 2026-12-24 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1571 × 795), Onshape build
1.225.1002124, on the Top plane (3.84 px/mm).

Read live first: the sketch toolbar has `Trim (m)`, `Offset (o)`, `Sketch fillet (shift+f)` and `Inscribed
polygon`. A Ghost Draft press with the Trim tool on trimmed nothing, on circles and on two crossing lines. A
real hover then a click trimmed; so did synthetic moves that rested on the curve followed by the button alone.
The press used to send its over and move events with the button down, which Trim takes as a drag.

| Run | Result | Volume |
| --- | --- | --- |
| `Sketch 35`: `shapes` with Ø20 circles at [−46, −40] and [−34, −40]; `trim({ at: [[−37.34, −45], [−42.66, −45]] })` | `ok: true`; before each `Diameter:20.000mm`, after `Area:314.159mm2` then `Area:538.859mm2` (the union, 2π·100 − 89.45904 = 538.85949); sketch `defined` | |
| `extrude({ depth: 3, operation: 'New', regions: { view: 'Top', at: [[−54, −40]] } })` (one point, in the outer part of the left circle) | `ok: true`, `Extrude 26`, parts 31 → 32 | Part 32 1616.57846 mm³ = 3 · 538.85949 |

Untrimmed, the region under [−54, −40] would have been the left crescent only; the volume shows it was the
whole outline. Found on the way: a trim point 2 mm from a circle's centre took the centre point, and one under
a diameter's leader took the dimension; the guide now says to keep points clear of both. The test sketches
were cancelled.

Feature tree after: `… Sketch 34, Extrude 25, Sketch 35, Extrude 26` (Features 85); parts `Part 1 … Part 32`.
Nothing was deleted.

## Dimensions between entities and editing them (0.37.0)

Run live 2026-12-24 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1571 × 795), Onshape build
1.225.1002124, on the Top plane (3.6 to 3.9 px/mm as the Top view refitted to new parts).

Read by hand first (throwaway `Sketch 33`, kept, under-defined): two lines picked with the Dimension tool give
an angle (31.14 deg measured for lines drawn at 30.96 deg), two points with the label below give the
horizontal distance, two parallel lines give their distance; reopening a sketch through its named view gives
the same camera while the model is unchanged, and a double press on a dimension's text opens its value box.

| Run | Result | Volume of Part 31 |
| --- | --- | --- |
| `Sketch 34`: 40 × 20 rectangle at [30, −25] (`shapes`), a loose Ø8 circle, `dimension({ kind: 'horizontal', from: [10, −35], to: [24, −26], value: 15 })`, `vertical` (to [25, −26], 10), `diameter` (center [25, −25], size 4, 8) | each `ok: true`, measured 13.90 mm, 9.12 mm, 8.31 mm against 14, 9 and 8.3; the diameter's label landed at 0 degrees after the diagonals sat on the rectangle's edges; sketch `defined` | |
| `extrude` 4 mm New (`Extrude 25`) | `ok: true`, parts 30 → 31 | 2998.93844 mm³ (expected 3200 − 64π = 2998.93807) |
| `editDimension({ sketch: 'Sketch 34', view: 'Top', label: [38.11, −25], value: 10, from: 8 })` | `ok: true`, old `8 mm`, Features 83 before and after | 2885.84111 mm³ (3200 − 100π = 2885.84073); the change, 113.09733, is 36π = 113.09734 |
| `editDimension` on `Sketch 33`'s angle with `from: 40` | refused: "The dimension there reads 35 deg, not 40: nothing was changed", edit cancelled | |
| the same with `from: '35 deg'`, value 45 | `ok: true`, `35 deg` → `45 deg` | |
| throwaway sketches (cancelled): `parallel` 8 → 10, `angle` 28.61 → 30 deg, `aligned` 18.03 → 20 mm | `ok: true`, measured 7.79 mm, 28.71 deg, 18.01 mm | |

Both volumes of Part 31 sit 0.0004 mm³ (1.2 × 10⁻⁷) above the formula while their difference is exact, so the
offset belongs to the plate, not to the dimensions tested; it was not traced further.

Found on the way and fixed before the runs above: on the 24 × 14 rectangle tried first, the constraint icons
covered the corners and no value box opened (icons are now hidden); a label placed below the box of an
`aligned` pair made Onshape measure across (15.06 mm for 18.03 mm; caught by the check and undone; the label
now stays inside the box); one view measurement failed with a calibration end on a drawn line (now retried
at the next spot); and the camera zoomed once between drawing test lines and dimensioning them, so those
picks missed; that throwaway sketch was cancelled.

Feature tree after: `… Sketch 32, Extrude 24, Sketch 33, Sketch 34, Extrude 25` (Features 83); parts `Part 1
… Part 31`. Nothing was deleted.

## Failure reasons for feature actions (0.36.1)

Run live 2026-12-24 in the "Ghost Draft 2" Part Studio, same page and build as 0.36.0. The 0.36.0 run that
reported `ok: false` for `Extrude 22` was repeated in its shape: a sketch closed with its parts shown again,
then an extrude straight after. `Sketch 32` (Ø`#gd_s` at [−5, 40] on Top) and `extrude({ depth: 4,
operation: 'New' })` gave `ok: true`, `Extrude 24`, parts 29 → 30, Part 30 314.15927 mm³ (π·5²·4). The false
failure did not come back, so its cause is still not known; a repeat now reports which check failed.

Just after re-injecting, the first `newSketch('Top')` returned `ok: false` once and the next call opened the
sketch; nothing was left in the tree (Features 78 after cancelling).

Feature tree after: `… Sketch 31, Extrude 23, Sketch 32, Extrude 24` (Features 80); parts `Part 1 … Part 30`.
Nothing was deleted.

## Sketch sizes from variables and the feature budget (0.36.0)

Run live 2026-12-23 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1571 × 795), Onshape build
1.225.1002124, on the Top plane among the parts of earlier runs (about 3.85 px/mm).

Probe first with 0.35.0: a rectangle with `width: '#gd_w'` typed the variable and Onshape showed the
dimension as "fx 12", but the height then missed, because the rectangle had been drawn without knowing
the variable's value. That sketch was cancelled (Features 73 before and after).

With 0.36.0:

| Run | Result | Volumes |
| --- | --- | --- |
| `budget(3)`, then `variable({ name: 'gd_s', value: 10 })` | `ok: true`, `#gd_s = 10 mm`; budget `{ max: 3, start: 73 }` | |
| `Sketch 30`: `shapes([{ rectangle: { width: '#gd_s', height: 8, center: [-60, 40] } }])`, then `shapes([{ circle: { diameter: '#gd_s', center: [-40, 40] } }])`, `closeSketch()` | both `ok: true`, sketch `defined`, `partsShown: true` | |
| `extrude({ sketch: 'Sketch 30', depth: 5 })` | `Extrude 22`, parts 26 → 28, no error; reported `ok: false` with no reason (see below) | Part 27 400 mm³ (10·8·5), Part 28 392.69908 mm³ (π·5²·5) |
| A fourth feature, `newSketch('Top')`, with the budget used (3 of 3) | refused before touching the page: `overBudget: true`, "Feature budget reached: 3 of 3 features added …" | |
| `budget(null)`; `Sketch 31`: Ø`#gd_s` at [−20, 40]; `extrude` 5 mm | `ok: true`, `Extrude 23`, parts 28 → 29 | Part 29 392.69908 mm³ |
| `setVariable({ name: 'gd_s', value: 14 })` | `#gd_s = 14 mm`, Features 78 before and after | Part 27 560 mm³ (14·8·5), Part 28 769.6902 mm³ (π·7²·5); Part 29 gone (below) |
| `setVariable({ name: 'gd_s', value: 10 })` | `ok: true`, Features 78 | 400, 392.69908, 392.69908 mm³ again |

Three shapes and a resize took five features (a variable, two sketches and two extrudes: Features 73 to
78); the resize itself added none.

Open from this run: `Extrude 22` reported `ok: false` although it made two parts without an error, and the
same call on `Sketch 31` reported `ok: true`; the cause was not isolated. At 14 mm Part 29 left the parts
list and came back at 10 mm: the extrudes were made without an `operation`, so Onshape used the operation
last chosen in this document, and the larger circle merged into a neighbouring part. The guide now tells
agents to give extrudes an operation.

Feature tree after: `… Sketch 29, Extrude 21, #gd_s = 10 mm, Sketch 30, Extrude 22, Sketch 31, Extrude 23`
(Features 78); parts `Part 1 … Part 29`. Nothing was deleted.

## Sketches in crowded views (0.35.0)

Run live 2026-12-22 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1389 × 635), Onshape build
1.225.1002124, all on the Right plane among the parts of earlier runs (about 5.3 px/mm).

Before the change (0.34.0), in one throwaway sketch, cancelled afterwards:

| Shape | Result |
| --- | --- |
| 20 × 12 rectangle at [15, 10] | `ok: true`, fully defined |
| Ø6 circle at [−10, −30], on a part's face | `ok: true` |
| 10 × 8 rectangle at [−38, 6], over two parts | `ok: false`: the 8 mm dimension opened no value box (its side lay on a part's edge); left underdefined |
| Ø5 circle at [40, 2] | placed exactly, but `ok: false` because the sketch was left underdefined by the rectangle |
| 10 × 8 rectangle at [−22, 3], parts hidden by hand | `ok: false`: drawn, the side 1 mm from the Top plane's line snapped onto it (8 mm became 7.03 mm) |

After drawing with Shift held: the rectangle at [−22, 3] came out `ok: true`, fully defined, corners read
back as [−27, −1] and [−17, 7]. At [−38, 6] it still failed until the parts were also hidden; then
`ok: true`, corners [−43, 2] and [−33, 10]. Read live: the Parts heading's eye is titled "Hide all parts" and
then "Show all parts"; hidden rows carry `ns-list-item-hidden`. Parts hidden in a sketch came back when it
was cancelled, but stayed hidden after it was closed.

With 0.35.0:

| Run | Result | Volumes |
| --- | --- | --- |
| `Sketch 28`: `shapes([10 × 8 rectangle at [−38, 6], Ø6 at [−10, −30], Ø5 at [40, 2]])`, extruded 5 mm New (`Extrude 20`, Parts 21–23) | all three `ok: true`, sketch `defined`, 17 part rows hidden while drawing | 400 mm³ (10·8·5), 141.37167 mm³ (π·3²·5), 98.17477 mm³ (π·2.5²·5) |
| `Sketch 29`: 8 × 6 rectangle at [−28, 14]; then reopened with `editFeature` and given Ø6 at [25, −25] and Ø7 at [−30, −38]; extruded 4 mm New (`Extrude 21`, Parts 24–26) | `ok: true`, `defined`; `closeSketch` reported `partsShown: true` and 0 rows left hidden | 192 mm³ (8·6·4), 113.09734 mm³ (π·3²·4), 153.93804 mm³ (π·3.5²·4) |
| `Sketch 29` reopened again, `hideParts()`, then `cancelSketch()` | `true`, 17 rows hidden, all shown after the cancel | unchanged |
| `Sketch 29` reopened, `hideParts()`, Part 1 shown again by its own eye (16 of 17 hidden, heading eye reads "Hide all parts"), `restoreParts()`, then `cancelSketch()` | `true`: the eye pressed twice, every part shown, nothing left selected | unchanged |

In `Sketch 29` a Ø4 circle at [25, −25] was refused before drawing ("Too small on screen to pick: zoom in",
10.6 px radius); the Ø6 replaced it. The reopened sketch first did not hide the parts, because the sketch
had been tried under the same name before; the name is now forgotten when a sketch closes.

Before this run, the errored hole `Ø 5 mm THRU | ⌴Ø 8 mm ↧ 66.675 mm` left by the 0.34.0 hand probe was
deleted with the user's OK. Feature tree after: `… Sketch 26, Ø 4 mm THRU | ⌴Ø 8 mm ↧ 2 mm, Sketch 27,
Ø 4 mm THRU | ⌵Ø 8 mm X 90°, Sketch 28, Extrude 20, Sketch 29, Extrude 21` (Features 73); parts `Part 1 …
Part 26`. Six shapes took four features.

## Counterbore and countersink holes (0.34.0)

Run live 2026-12-21 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1389 × 592 to 635), Onshape
build 1.225.1002124 (read from Help › About the same session).

| Run | Result | Volume of Part 20 |
| --- | --- | --- |
| Test plate: Top, 30 × 16 rectangle at [−117, −5] (`Sketch 25`), extruded 5 mm New (`Extrude 19`, `Part 20`) | `ok: true` | 2400 mm³ |
| Top: Ø10 circle at [−125, −5] (`Sketch 26`); `hole({ …[−125, −5]…, diameter: 4, scope: 'Part 20', counterbore: { diameter: 8, depth: 2 } })` | first run `ok: false`, "Field \"Counterbore diameter\" did not retain 8 mm (saw … 101.6 mm)", cancelled; after the retyping fix `ok: true`, `Ø 4 mm THRU \| ⌴Ø 8 mm ↧ 2 mm` | 2261.76992 mm³ = 2400 − (π·4²·2 + π·2²·3) = 2400 − 44π |
| Top: Ø10 circle at [−111, −5] (`Sketch 27`); `hole({ …, diameter: 4, countersink: { diameter: 8, angle: 90 } })` | `ok: true`, `Ø 4 mm THRU \| ⌵Ø 8 mm X 90°`, angle read back `90 deg` | 2165.42775 mm³ = 2261.76992 − (π·2/3·(4² + 4·2 + 2²) + π·2²·3) = − 92π/3 |

Read live first by hand: Counterbore adds `Counterbore diameter` (101.6 mm by default) and `Counterbore
depth`; Countersink adds `Countersink diameter` (in inches by default) and `Countersink angle`, shown as
"82 degree". With a 2.5 s wait after choosing Counterbore, a typed diameter stayed; typed after the hole's
own diameter and end, it was replaced.

Left from the hand probe: pressing Enter in the Counterbore diameter box confirmed the dialog and made
`Ø 5 mm THRU | ⌴Ø 8 mm ↧ 66.675 mm`, a hole with no points, which shows an error in the tree. It is left in
place until the user says it may be deleted. A circle at [−109, −5] could not be placed (the x dimension
from Right read 107, the known placement limit on this page) and its sketch was cancelled.

Feature tree after: `… #gd_n = 3, Sketch 25, Extrude 19, Sketch 26, Ø 5 mm THRU | ⌴Ø 8 … (error),
Ø 4 mm THRU | ⌴Ø 8 mm ↧ 2 mm, Sketch 27, Ø 4 mm THRU | ⌵Ø 8 mm X 90°`; parts `Part 1 … Part 20`. Nothing was
deleted.

## Variables (0.33.0)

Run live 2026-12-21 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1389 × 592), Onshape
build 1.225.1002124 (read from Help › About the same session).

| Run | Result | Volume |
| --- | --- | --- |
| By hand first: Variable, Name `gd_t`, Value 6 | row `#gd_t = 6 mm`, type `assign-variable` | |
| Top: Ø20 circle at [−120, 60] (`Sketch 24`); `extrude({ sketch: 'Sketch 24', depth: '#gd_t', operation: 'New' })` | `Extrude 18`, depth read back `Depth: #gd_t`; reported `ok: false` only because `partsBefore` read null (fixed: counts are read with the parts list at its top) | `Part 19`: 1884.95559 mm³ = π·10²·6 |
| `variable({ name: 'gd_w', value: 12 })`; `variable({ name: 'gd_n', value: 3, type: 'Number' })` | `ok: true`, rows `#gd_w = 12 mm` and `#gd_n = 3`, parts stayed 19 | |
| `setVariable({ name: 'gd_t', value: 8 })` | `ok: true`, row `#gd_t = 8 mm`, no feature errors before or after | `Part 19`: 2513.27412 mm³ = π·10²·8: the extrude followed |
| After the Loopy review: `setVariable({ name: 'gd_t', value: '#gd_w / 2' })` | `ok: false`, "Field \"Value\" did not retain #gd_w / 2 (saw Enter a valid expression.)", dialog cancelled: `#gd_w` comes after `#gd_t` in the tree, and a variable can only use those above it | unchanged, 2513.27412 mm³ |
| `setVariable({ name: 'gd_t', value: '3 mm + 3 mm' })` | `ok: true`; the dialog keeps `Value: 3 mm + 3 mm` and the row shows it worked out, `#gd_t = 6 mm` | `Part 19`: 1884.95559 mm³ = π·10²·6 |
| `setVariable({ name: 'gd_missing', value: 3 })`; `variable({ name: '#gd x', value: 3 })` | `ok: false`: no row `"#gd_missing = …"`; the name refused before anything opened | none |

Read live first by hand: the Variable dialog opens through tool search, with Assigned / Measured / From
import and Length / Angle / Number / Other choices, a Name text box, Value and Description.

Feature tree after: `… Extrude 17, #gd_t = 8 mm, Sketch 24, Extrude 18, #gd_w = 12 mm, #gd_n = 3`; parts
`Part 1 … Part 19`. Nothing was deleted.

Not run live: an Angle variable and a variable used in a pattern count.

## Surfaces (0.32.0)

Run live 2026-12-21 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1389 × 592), Onshape
build 1.225.1002124 (read from Help › About the same session).

| Run | Result | Volume |
| --- | --- | --- |
| By hand first: Top, Ø20 circle at [−90, 30] (`Sketch 21`); Extrude as Surface, `Sketch curves to extrude` = `Edges of Sketch 21`, 10 mm (`Extrude 12`) | parts stayed 16; `Surfaces (1)` / `Surface 1` appeared below the parts | |
| `thicken({ surfaces: 'Surface 1', thickness: 2 })` | `ok: true`, `Thicken 1`, `Surface 1`, Thickness 2 `0 mm`, parts 16 → 17 (the surface was used up) | `Part 17`: 1382.30077 mm³ = π·(12² − 10²)·10 = 440π: outward |
| Top: Ø20 circle at [−120, 30] (`Sketch 23`); `surfaceExtrude({ sketch: 'Sketch 23', depth: 10 })` | `ok: true`, `Extrude 16`, `Edges of Sketch 23`, parts stayed 17, surfaces 1 → 2 | |
| Right after it, `extrude({ sketch: 'Sketch 23', depth: 5, operation: 'New' })` (Extrude now opened on Surface) | `ok: true`, `Extrude 17`, parts 17 → 18 | `Part 18`: 1570.79633 mm³ = π·10²·5: a solid |
| `thicken({ surfaces: 'Surface 9', thickness: 1 })` | `ok: false`, "No row named \"Surface 9\" …", dialog cancelled | none |

Found on the way, each fixed in this version and the run above repeated after the fix:

- After the hand-made surface extrude, Extrude opened on Surface: `extrude` now chooses Solid.
- The reader listed `Surfaces (1)` as a part (17 names for `Parts (16)`).
- With the Surfaces group opened, the parts pane was scrolled and the `Parts (n)` heading left the page:
  `thicken` could not read the part count, `revealRow` could not find `Surface 1` (it only stepped through
  the feature list), and `massProperties('Part 18')` refused a part revealed far down the list.
- `surfaceExtrude` first read `Surfaces (n)` with the parts pane at its top, where the heading below 17
  parts is not rendered, and saw 0 then 0: it now reads it at the end of the pane. Three surface extrudes
  of `Sketch 22` (`Extrude 13`, `14`, `15`) left one surface: Onshape does not keep an identical copy, so
  the later two added nothing and were reported as failures; they are left in place.

Feature tree after: `… Sweep 1, Sketch 21, Extrude 12, Thicken 1, Sketch 22, Extrude 13, Extrude 14,
Extrude 15, Sketch 23, Extrude 16, Extrude 17`; parts `Part 1 … Part 18`; surfaces `Surface 1`, `Surface 2`.
Nothing was deleted.

After the Loopy review (an open Surfaces group's rows also follow the Parts heading), `isPartRow` refuses
rows with the surface icon or under a later group's heading: live, `massProperties('Surface 1')` is refused
("Requested row is not a rendered part") and `massProperties('Part 18')` still reads 1570.79633 mm³.

Not run live: `opposite`, several surfaces in one thicken, Add / Remove / Intersect.

## Loft and sweep (0.31.0)

Run live 2026-12-21 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1389 × 592), Onshape
build 1.225.1002124 (read from Help › About the same session).

| Run | Result | Volume |
| --- | --- | --- |
| Top: `shapes` 20 × 20 square at [−90, −30] (`Sketch 17`); `offsetPlane({ name: 'Loft top', from: 'Top', offset: 15 })`; on it a 10 × 10 square at [−90, −30] (`Sketch 18`) | all `ok: true` | |
| `loft({ profiles: ['Sketch 17', 'Sketch 18'] })` | `ok: true`, `Loft 1`, Profiles `Faces of Sketch 17, Faces of Sketch 18`, parts 14 → 15 | `Part 15`: 3500 mm³ = 15/3·(400 + 100 + √(400·100)), a frustum: two profiles loft with straight sides |
| Top: Ø30 circle at [76, 0] (`Sketch 19`, the path); Front: Ø10 circle at [61, 0] (`Sketch 20`, the profile, across the path where it meets the Front plane) | both `ok: true` | |
| `sweep({ profiles: 'Sketch 20', path: 'Sketch 19' })` | `ok: true`, `Sweep 1`, `Faces of Sketch 20` / `Edges of Sketch 19`, parts 15 → 16 | `Part 16`: 7402.2033 mm³ = 2π·15 · π·5² = 750π² = 7402.2033 (a torus) |
| `loft({ profiles: ['Sketch 17', 'Sketch 99'] })` | `ok: false`, "No row named \"Sketch 99\" …", dialog cancelled | none: parts stayed 16 |

Read live first by hand: the Loft and Sweep dialogs (Solid / Surface / Thin and New / Add / Remove /
Intersect, then `Profiles`, or `Faces and sketch regions to sweep` and `Sweep path`). A sketch row lands in
Profiles as `Faces of Sketch 17`, and in Sweep path as `Edges of Sketch 19`; the first sweep run stopped
on that second name ("did not land") and was cancelled before the prefix was added.

Found on the way: a rounded-rectangle path near other parts could not be dimensioned on this small page
(a 30 × 40 one with 9 mm corners read 89.4 and 96.7 mm for 88 and 97, and smaller ones had segments under
30 px), so the sweep test uses a circular path; Ghost Draft cancelled each of those sketches itself.

Feature tree after: `… Ø 4 mm THRU, Sketch 17, Loft top, Sketch 18, Loft 1, Sketch 19, Sketch 20,
Sweep 1`; parts `Part 1 … Part 16`. Nothing was deleted.

Not run live: a loft through three profiles, and several profiles in one sweep. (A sweep along an open path: see 0.61.0.)

## Hole (0.30.0)

Run live 2026-12-21 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1389 × 592, about
2.7 px/mm), Top view, Onshape build 1.225.1002124 (read from Help › About the same session).

| Run | Result | Volume of Part 14 |
| --- | --- | --- |
| Top: `shapes` Ø10 circle at [108, −50] (`Sketch 15`); `hole({ points: { view: 'Top', at: [[108, −50]] }, diameter: 5, scope: 'Part 14' })` | Feature `Ø 5 mm THRU`, point `Vertex of Sketch 15`, scope `Part 14`, parts stayed 14; reported `ok: false` only because `settle` looked for a name starting "Hole" (fixed: found by type) | 5803.06704 mm³ = 5999.41659 − π·2.5²·10 = 5803.06705 |
| Top: Ø10 circle at [120, −45] (`Sketch 16`); `hole({ points: { view: 'Top', at: [[120, −45]] }, diameter: 4, scope: 'Part 14' })` | `ok: true`, `Ø 4 mm THRU`, `Vertex of Sketch 16`, end `Through all`, parts stayed 14 | 5677.40334 mm³ = 5803.06704 − π·2²·10 = 5677.40333 |
| `hole` at [140, −50], beside the block | `ok: false`, "… Sketch points to place holes: nothing was picked", dialog cancelled | none: features stayed 41 |
| `hole` at [108, −50] again, `scope: 'Part 9'` (meant to test the scope check) | `ok: false`, "nothing was picked": the first hole hid `Sketch 15`, so its centre cannot be pressed | none |

Read live first by hand: the Hole dialog (Inch / Metric and Simple / Counterbore / Countersink choices,
Inch first with inch sizes; then `Sketch points to place holes`, `Merge scope`, Diameter, Start plane
`Start from part`, Termination, Opposite direction, Depth, Tip angle style). Sketch 15's row from the
feature list landed as `Missing Vertices of Sketch 15`, not a point; a press on the circle's centre
landed as `Vertex of Sketch 15` and filled Merge scope with `Part 14`.

Found on the way: on this small page, sketch dimensions on circles near the block failed twice (a second
Ø10 circle at [122, −50], and one at [115, −50] read back at 114): the dimension presses missed or measured
another item. Both sketches were cancelled by Ghost Draft, so nothing was left; [108, −50] and [120, −45]
placed cleanly. Placement on a crowded, zoomed-out view is a follow-up.

Feature tree before: `… Draft 2, Draft 3` (Features 37); after: `… Draft 3, Sketch 15, Ø 5 mm THRU,
Sketch 16, Ø 4 mm THRU` (Features 41); parts `Part 1 … Part 14`. Nothing was deleted.

Not run live: a Blind hole, `opposite`, several points in one hole, a scope that does not match,
counterbore and countersink (not offered yet).

## Draft (0.29.0)

Run live 2026-12-21 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1389 × 592), Onshape
build 1.225.1002124 (read from Help › About the same session).

| Run | Result | Volume |
| --- | --- | --- |
| Test block first: Top, `shapes` 30 × 20 at [115, −50] (`Sketch 14`), extruded 10 mm New (`Extrude 11`, `Part 14`) | `ok: true` | 6000 mm³ |
| `draft({ faces: { view: 'Front', at: [[115, 5]] }, neutral: 'Top', angle: 5 })`, the block's front face (y = −60) | `ok: true`, `Draft 1`, neutral `Top plane`, face `Face of Extrude 11`, parts stayed 14 | 5868.767 mm³ = 6000 − 30·10²·tan 5°/2 = 5868.767 (tapers inward going up) |
| `draft({ faces: { view: 'Right', at: [[−50, 5]] }, neutral: 'Top', angle: 3, opposite: true })`, the right face (x = 130) | `ok: true`, `Draft 2`, `flipped: true`, parts stayed 14 | 5919.64642 mm³ = 5868.767 + tan 3°·(20·10²/2 − tan 5°·10³/3) = 5919.646 (flipped: grows outward going up; the face narrows with height because of Draft 1) |
| `draft({ faces: { view: 'Front', at: [[115, 10]] }, angle: 2 })`, meant as a refusal on the top edge | `ok: true`, `Draft 3`, face `Face of Extrude 11` | 5999.41659 mm³; the front face redrafted at 2° (from 5°, about +78.9 by itself) |
| `draft` with the point above the block, Front [115, 20] | `ok: false`, "A face point did not pick one new face. Unexpected viewport selection in Entities to draft: " (now "nothing was picked"), dialog cancelled | none: features stayed 37 |

The third run was meant to land on the block's top edge, but in Front view that edge and the drafted
front face lie on the same pixels and Onshape took the face. The read-back named it as a face, so the
check behaved as written; the SKILL now says to keep points well inside their faces. `Draft 3` is left
in place.

Read live first by hand: the Draft dialog (an unlabelled Neutral plane / Parting line choice, then
`Neutral plane`, `Entities to draft`, Draft angle at 30 deg from the last use, Opposite direction,
Tangent propagation, Reapply fillet), that the Top plane row lands in Neutral plane as `Top plane`, and
that Opposite direction is a boolean drawn as an inline icon, `#svg-icon-flip-rotation-opposite` off and
`#svg-icon-flip-rotation` on. The first `opposite` run failed with "No direction arrow in the open
dialog" (the icon was unknown) and was cancelled; nothing changed.

Feature tree before: `… Extrude 10, Linear pattern 2` (Features 32); after: `… Linear pattern 2,
Sketch 14, Extrude 11, Draft 1, Draft 2, Draft 3` (Features 37); parts `Part 1 … Part 14`. Nothing was
deleted.

Not run live: Parting line mode, several faces in one draft, a neutral plane other than Top.

## Linear and circular patterns (0.28.0)

Run live 2026-12-21 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1389 × 592, about
2.7 px/mm), Top view, Onshape build 1.225.1002124 (read from Help › About the same session).

| Run | Result | Volume |
| --- | --- | --- |
| `circularPattern({ of: 'Part 7', axis: { view: 'Top', at: [−25, −50] }, count: 4 })`, about Part 8's top circular edge (centre [−30, −50]) | `ok: true`, `Circular pattern 1`, type `Part pattern`, edge `Edge of Extrude 8`, angle 360 deg, parts 9 → 12 | `Part 10`, `Part 11`, `Part 12`: 220.95868 mm³ each, the same as Part 7 |
| `linearPattern({ of: 'Part 9', direction: { view: 'Top', at: [−25, 55] }, distance: 30, count: 2 })`, along Part 9's short end edge | `ok: true`, `Linear pattern 1`, edge `Edge of Extrude 9`, parts 12 → 13 | `Part 13`: 3982.8313 mm³, the same as the filleted Part 9 |
| Hole first: Top, `shapes` Ø10 at [−45, 55] (`Sketch 13`), `extrude` Through all, Remove, scope Part 9 (`Extrude 10`) | `ok: true`, parts stayed 13 | not read alone: the next row reads both holes |
| `linearPattern({ of: 'Extrude 10', type: 'feature', direction: { view: 'Top', at: [−55, 65] }, distance: 12, count: 2 })` | `ok: true`, `Linear pattern 2`, type `Feature pattern`, edge `Edge of Fillet 1`, parts stayed 13 | Part 9: 3197.43313 mm³ = 3982.8313 − 2·π·5²·5 = 3197.43314 |
| `linearPattern` of Part 13 with the direction point inside Part 9's top face, [−60, 50] | `ok: false`, "Expected an edge in Direction, saw Face of Extrude 9", dialog cancelled | none: features stayed 32, parts 13 |

Read live first by hand: the Linear pattern dialog (Pattern type `Part pattern` by default, `Entities to
pattern`, `Direction`, Distance, Instance count, Opposite direction), and that a plane picked from the
feature list did not land in Direction, so the direction is an edge. Circular pattern is not on the
toolbar at this window width and opens through tool search; its fields are `Axis of pattern`, Angle
(360 deg by default), Instance count and Equal spacing.

Found on the way and fixed in this version:

- The first try ran into a timed-out Onshape session (the tab then went to the sign-in page) and failed
  as "Could not open a sketch on Top to calibrate the view". Actions now refuse to start on the time-out
  banner (`sessionTimedOut`). That guard is covered by unit tests; the banner did not come back during
  the runs, so it has not refused a live action.
- With more parts on the page, the view calibration's first line end landed on a hole's centre in
  Part 1, snapped to it and read as "The view is not straight onto the sketch plane" every time. The
  calibration now tries two more spots; the runs above passed on the second.
- Two sketches made while finding that, `Sketch 10` and `Sketch 11`, are empty: the test script closed
  the sketch instead of cancelling it after the shape failed. They are left in place (nothing is deleted
  without the user's OK). A Ø4 and a Ø8 hole were also refused before any edit as too small to pick at
  2.7 px/mm; those sketches were cancelled.

Feature tree before: `… Fillet 1, Chamfer 1` (Features 25); parts `Part 1 … Part 9`. After:
`… Chamfer 1, Circular pattern 1, Linear pattern 1, Sketch 10, Sketch 11, Sketch 13, Extrude 10,
Linear pattern 2` (Features 32); parts `Part 1 … Part 13`. Nothing was deleted.

Not run live: a pattern in the Front or Right view, `opposite`, a circular pattern with an angle under 360,
and a pattern of several parts at once.

## Fillet and chamfer on edges picked by model mm (0.27.0)

Run live 2026-12-21 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1389 × 592, about
3.1 px/mm), Top view, Onshape build 1.225.1001599 (read from Help › About the same session).

| Run | Result | Volume |
| --- | --- | --- |
| Test plate first: `shapes` 40 × 20 at [−45, 55] on Top (`Sketch 9`, defined), extruded 5 mm New (`Extrude 9`, `Part 9`) | `ok: true` | 3999.99944 mm³ (Onshape's read of 4000) |
| `fillet({ edges: { view: 'Top', at: [[−45, 65], [−45, 45]] }, radius: 1 })` on Part 9's two long top edges | `ok: true`, `Fillet 1`, edges `Edge of Extrude 9, Edge of Extrude 9`, parts stayed 9 | 3982.8313 mm³ = 3999.99944 − 2·40·(1 − π/4) = 3982.83129 |
| `chamfer({ edges: { view: 'Top', at: [[−45, −50]] }, distance: 1 })` on Part 7's top circular edge (a Ø10 × 3 disc from 0.26.0) | `ok: true`, `Chamfer 1`, edge `Edge of Extrude 8`, type `Equal distance` | 220.95868 mm³ = 235.61945 − π·(5 − ⅓) = 220.95868 (Pappus: section ½·1², centroid radius 5 − ⅓) |
| `fillet` with a point inside Part 9's top face, [−45, 55] | `ok: false`, "Expected 1 edge(s) in Entities to fillet, saw Face of Extrude 9", dialog cancelled | none: features stayed 25 |

Read live first by hand: the Fillet dialog's fields (`Entities to fillet`, Radius, Tangent propagation, …),
an edge pressed in the viewport is the entry `Edge of Extrude 9`, and the Chamfer dialog opened on
`Chamfer type: Distance and angle` (the last one used), so `chamfer` sets `Equal distance` itself.

Feature tree before: `… Sketch 8, Extrude 8` (Features 21); parts `Part 1 … Part 8`. After:
`… Extrude 8, Sketch 9, Extrude 9, Fillet 1, Chamfer 1` (Features 25); parts `Part 1 … Part 9`. Nothing was
deleted; the hand-opened Fillet and Chamfer dialogs were cancelled.

Not run live: a pick in the Front or Right view, and a pick where two edges overlap on screen (the
nearer one is expected to win, as Onshape picks the front-most entity).

## Extrude of chosen regions (0.26.0)

Run live 2026-12-21 in the "Ghost Draft 2" Part Studio, Chrome on Windows (page 1389 × 592, about
3.1 px/mm), Top view. Onshape build 1.225.1001599, read from Help › About in the document right after
the runs.

| Run | Result | Volume |
| --- | --- | --- |
| Top: `shapes` 40 × 24 rectangle at [−40, −50], Ø10 circles at [−50, −50] and [−30, −50] (`Sketch 8`, defined); `extrude` 3 mm, New, `regions: { view: 'Top', at: [[−50, −50], [−30, −50]] }` | `ok: true`, `profilePicked` `Face of Sketch 8, Face of Sketch 8`, `Extrude 8` | `Part 7` and `Part 8`: 235.61945 mm³ each = π·5²·3 = 235.61945 |
| The same, `at: [[55, −47]]`, a point over Part 6 (Sketch 8 hidden after Extrude 8) | `ok: false`, "A region point did not pick one region of Sketch 8 … Unexpected viewport selection in the profile field: Face of Extrude 7", dialog cancelled | none: features stayed 21, parts 8 |

The volumes are the check that only the picked regions were extruded: the whole sketch would have made
one 40 × 24 × 3 = 2880 mm³ plate. The two discs do not touch, so New makes two parts.

Read live first by hand (Extrude opened with nothing selected, regions pressed): each picked region is
one entry, `Face of Sketch 8`, and two regions are two identical entries. The selector is
`sketchFacePrefix`. A press on a part shows `Face of Extrude 7` (the feature that made the face).

The error text was reworded after the passing run (the field's two candidate labels printed as one list);
the failing run above is on the final code, the passing run on the code before that change, which only
touched the failure branch.

Feature tree before: `… Sketch 7, Extrude 7` (Features 19); parts `Part 1 … Part 6`. After:
`… Extrude 7, Sketch 8, Extrude 8` (Features 21); parts `Part 1 … Part 8`. Nothing was deleted, and the
hand probe's Extrude dialog was cancelled.

## Construction geometry in shapes (0.25.0)

Run live 2026-12-21 in the "Ghost Draft 2" Part Studio, Chrome on Windows (window 1536 × 816 at 137.5 %
scaling, page 1389 × 592, 3.08 px/mm), Top plane. Onshape build 1.225.1001599, read from the bottom
right of the documents page the same day.

| Sketch | Result | Volume |
| --- | --- | --- |
| Top: `shapes` 50 × 34 rectangle at [55, −47]; 30 × 20 rectangle at [48, −47] with `construction: true`; Ø8 circle at [71, −38] with `construction: true`; Ø9 circle at [71, −55]; extruded 3 mm, New | every shape `ok: true`, both construction shapes `construction: true`, sketch defined, 150 s end to end | 4909.14825 mm³ (Part 6) = 50·34·3 − π·4.5²·3 = 4909.14825 |

The volume is the check that the construction geometry makes no region: an extrude of the whole sketch
cuts every inner loop as a hole (as in the 0.22.0 and 0.24.0 runs), so a box or circle left as ordinary
geometry would have taken 30·20·3 or π·4²·3 more off. Part 6 shows the one Ø9 hole only.

After the rollback change from review (a shape is switched back when a later entity fails, and the
toggle is pressed off only with nothing selected), the same `shapes` list was run again on the final
code over Part 6, the same day: every shape `ok: true`, both construction shapes `construction: true`,
sketch defined, the toggle off afterwards, 146 s. The box and circle drew dashed. That sketch was
cancelled (features stayed at 19). The rollback itself is unit-tested only: no live run failed partway.

Feature tree before: `Sketch 1, Extrude 1, Sketch 2, Extrude 2, Sketch 3, Extrude 3, Sketch 4, Extrude 4,
Sketch 5, Sketch 6, Extrude 5, Sketch 12, Extrude 6` (Features 17); parts `Part 1 … Part 5`. After:
`… Extrude 6, Sketch 7, Extrude 7` (Features 19); parts `Part 1 … Part 6`. `Sketch 7` is the construction
sketch, fully defined, and `Extrude 7` from it makes `Part 6`. Earlier attempts the same day were cancelled
sketches (none left in the tree): a rounded construction box (`cornerRadius: 3`, then 7) that the
profile's placement could not dimension at this small scale, a first build whose entity press waited for
a clear selection that never came (below), a pitch circle centred inside the box whose placement pick hit
the box's dimensions, and a Ø4 hole under the 12 px pick limit.

What the runs showed about Onshape's sketch Construction toggle (read live, 2026-12-21):

- With entities selected, the toolbar's Construction button carries `is-active` exactly when they are
  construction geometry; with nothing selected it shows whether new geometry is drawn as construction.
  A selected circle is "Diameter:8.000mm" either way.
- Escape does not deselect a selected sketch line or circle; pressing it again does.
- Inside an open sketch the sketch's own row stays selected in the feature list, so `clearSelection`
  never reports a clear selection there. The construction step checks the selection readout instead.

Not run live: construction arcs (a rounded rectangle or a profile with tangent arcs). Their press points
are unit-tested; the arc readout is accepted as any readout that is not a length, diameter or point.

## Sketch linear pattern in shapes (0.24.0)

Run live 2026-12-20 in the "Ghost Draft 2" Part Studio, Chrome on macOS, Top plane (u run: window
1440 × 1152, about 6.2–6.6 px/mm; v run: window 1736 × 899, 5.03 px/mm). Onshape build 1.225.1001599, read from Help › About right after
the v run; the build read earlier that day, before the u run, was the same.

| Sketch | Result | Volume |
| --- | --- | --- |
| Top: `shapes` 56 × 24 rectangle at [44, 42], Ø5 circle at [24, 42], `pattern` of the circle, count 4, spacing 12, along u; extruded 3 mm | every shape and the pattern `ok: true`, sketch defined | 3796.38055 mm³ (Part 4) = 56·24·3 − 4·π·2.5²·3 = 3796.38056 |
| Top: `shapes` 40 × 30 rectangle at [125, 0], 12 × 7 slot at [125, −8.5], `pattern` of the slot, count 3, spacing 9, along v; extruded 3 mm (final code, built from 686bce1 plus the view-scale change in this PR) | every shape and the pattern `ok: true`, sketch defined, 3325 s end to end | 2844 mm³ (Part 5) = 40·30·3 − 3·12·7·3 = 2844 |

Feature tree before the runs: `Sketch 1, Extrude 1, Sketch 2, Extrude 2, Sketch 3, Extrude 3, Sketch 4,
Extrude 4, Sketch 5` (Features 13); parts `Part 1, Part 2, Part 3`. Before the v run: `… Extrude 5,
Sketch 7, Sketch 8, Sketch 9, Sketch 10, Sketch 11` (parts 1–4). After it: `… Sketch 11, Sketch 12,
Extrude 6` (Features 22); parts `Part 1 … Part 5`. The pattern sketch is `Sketch 12`, shown fully
defined (no underdefined mark) with `Extrude 6` from it making `Part 5`; the u run made `Part 4`
(`Extrude 5`). Sketches 7–11 are test sketches from failed runs,
committed when Onshape lost its connection or the tab closed mid-run; they have no extrudes.

The u run was made before the shapes were selected ahead of the tool and before the baseline probes;
the v run covers that code. u was not run again on the final code.

What the runs showed about Onshape's sketch Linear pattern (read live, 2026-12-20):

- With the tool on and something selected, a preview appears at once: 3 instances along +u, 25 mm
  apart, and 1 along v. Its count and spacing labels are drawn on the canvas, at fixed offsets from
  an anchor: a circle's centre, or the lower-left end of the group's level or upright sides. Pressing
  the sides in a different order (top side first) kept the same anchor.
- A double press on a label opens a value box holding the default ("3", "1", "25 mm"). A press on
  empty canvas commits the preview as it stands. One Undo removes a committed pattern whole.
- The preview takes about a second to draw. A label press made sooner opens nothing, and the
  follow-up press then lands on empty canvas and commits the defaults. Ghost Draft waits, presses again
  once, and on a miss cancels and checks for (and undoes) copies at the default places.
- Pressing entities with the tool already on can hit the preview's own handles. A side lying along
  the preview's direction line is the case that does this. So the entities are now selected first and
  the tool is switched on after.
- Read-back probes are judged against a baseline taken before the pattern. One probe, the default u
  copy's corner, fell on the big rectangle's right edge, so it read as a stray copy. A run on the
  earlier code undid one step of the test sketch because of that. The sketch was cancelled, so nothing
  outside it changed.
- A press on empty canvas to clear the selection drew a stray line when a sketch tool was still on,
  and the stray line moved the labels' anchor, so that press was removed: Escape twice, then the
  selection readout must be empty.
- Onshape keeps a u handle (a sketch point) at the default +25 mm u even when the u count is 1, so the
  stray-copy probe along u sits at +50 mm.
- The page height changed mid-run twice (855 ↔ 899 px), most likely Chrome's debugging bar coming and
  going. Onshape keeps the model's height in view, so the picture moved and scaled with the canvas and
  a label press missed. Presses now use the canvas centre read at press time, and model points are
  scaled by the canvas height now over the height when the view was measured. The scaling was only
  exercised at a steady height (scale 1) in the passing run.
- In three runs the typed width and height of the first rectangle did not land (labels kept 40.12 and
  29.991), with the box reported closed; the next two runs with a trace showed no undo and the values
  landed. Not reproduced, so not fixed; the far-corner read-back caught it each time.
- Probe sketches, and failed test sketches that were still open when a run ended, were cancelled.
  Sketches 7–11 were left behind: each was committed by Onshape when the connection dropped or the
  tab closed mid-run. They are Ghost Draft's own sketch-only test sketches and stay in the document
  until the owner agrees to delete them.

## Sketch mirror in shapes (0.23.0)

**Final code (68d2bd3) verified live 2026-12-20**: one end-to-end run, every shape and the mirror
`ok: true`, sketch defined, line dashed (see "End to end on the final code" below). That run was
not extruded, and its Onshape build was not re-read (earlier runs that day were on 1.225.1001599).
The tables are from earlier code: first run 2026-12-19 in a new "Ghost Draft 2" Part Studio, in
Chrome on macOS (window 1736 × 899, about 4.7 px/mm), then re-run after the first Loopy fixes on
build **1.225.1001599** (about 7.3 px/mm), Part 3 below. Their volumes do not cover the third-round
changes (construction toggle, side retries, undo).

| Sketch | Result | Volume |
| --- | --- | --- |
| Top: `shapes` 100 × 40 rectangle, two Ø8 holes, `mirror` of both about u | defined; both copies read back at [35, ±8], Ø8 | 18973.76868 mm³ (Part 1; the rectangle came out 39.958 high, which the old read-back missed: see below) |
| Front: `shapes` 100 × 40 rectangle at [0, 30], two Ø8 holes, `mirror` of both about u | defined; copies read back at [35, 38] and [35, 22], Ø8 | 18994.69091 mm³ (Part 2) = 100·40·5 − 4·π·4²·5 = 18994.69035 |
| Right: `shapes` 80 × 30 rectangle at [0, −30], one Ø6 hole at [−25, −30], `mirror` of the hole about u; extruded 4 mm | `ok: true`, every shape and the sketch defined | 9373.80593 mm³ (Part 3) = 80·30·4 − 2·π·3²·4 = 9373.80533 |

| Right: `shapes` 40 × 30 rectangle at [50, 0], one Ø5 hole at [45, 8], `mirror` of the hole about v; extruded 4 mm (second review round) | `ok: true`, every shape and the sketch defined | the plate touches Part 3's top edge, so Extrude 4 joined Part 3: 14016.72629 mm³ = 9373.80593 + (40·30·4 − 2·π·2.5²·4 = 4642.92037) = 14016.72630 |

Feature tree after the re-runs: `Sketch 1, Extrude 1, Sketch 2, Extrude 2, Sketch 3, Extrude 3, Sketch 4,
Extrude 4` (Features 12 with Origin and the three planes); parts `Part 1, Part 2, Part 3`.

The volumes do **not** show that the mirror line was construction: in Parts 2 and 3 the line ends inside
the plate, where a solid line splits no region. A third review round found the Construction toggle had
not taken (see below), so those lines are most likely solid. They change no volume.

### Third review round (2026-12-20, build 1.225.1001599)

A Right-plane sketch: a 40 × 50 outline at [−75, 0], a Ø14 circle at [−65, 12] and an 8 × 6
rectangle at [−85, 13], both mirrored about v. Here the mirror line crosses the outline, so a solid
line would split it into two regions. What the runs showed:

- **The Construction toggle did not take.** Hovering showed the outline split in two, and pressing
  Construction by hand turned the line dashed and the outline back into one region. Escape after
  `pickLine`'s press does not always drop the line, so the toggle's own press deselected it. Now the
  line is pressed only when it is not already selected, and the toggle runs only once the readout
  shows this line selected; otherwise the line is undone. After the fix the line came out dashed and
  the outline one region.
- **Onshape can infer the line onto the axis** as it is drawn along v = 0. Coincident is then refused
  as unsolvable. Both ends reading back exactly on the axis is accepted instead.
- **Mirror missed sides of the small rectangle** in two runs (two of four sides not copied) while
  every corner read back, which is Loopy's round-3 finding. The side read-backs caught it. The copies
  were undone one at a time until none read back: 5 undo steps for 4 copies, because closing Mirror
  takes a step of its own (a Redo brought back the last copy undone, so nothing older was undone). Missed
  sides are now pressed again at a quarter and three quarters of their length. In the run with that
  retry, every copy came out complete (four sides, the circle) with the line dashed.
- Earlier runs on the final code did not finish clean. In one, the view moved part way (while a long
  browser-tool call timed out), so every read-back missed and the result was a safe `ok: false` with the
  copies kept. One was cut off by the tab guard. Two more lost typed sizes (40.005 and 50.006 left
  instead of 40 and 50), which the far-corner and placement checks caught. The leftover sketches from
  those runs were deleted (with the owner's go-ahead).
- **End to end on the final code (2026-12-20, commit 68d2bd3):** a Right-plane sketch, a 24 × 40
  outline at [−50, 0], a Ø8 circle at [−44, 10] and a 6 × 5 rectangle at [−55, 11], both mirrored
  about v. Result: every shape `ok: true`, mirror `ok: true`, sketch state `defined`. On screen the
  line is dashed, each copy carries symmetric constraints, and the closed sketch shades as one region
  across the line. It was not extruded: in this window's view the outline's corner overlaps Part 3's
  outline, so an extrude would have merged into Part 3 and made the volume meaningless. Feature tree
  after: `Sketch 1, Extrude 1, Sketch 2, Extrude 2, Sketch 3, Extrude 3, Sketch 4, Extrude 4, Sketch 5`
  (Features 13); parts `Part 1, Part 2, Part 3`. The build was not re-read for this run (the page-text
  read of the About dialog was blocked); the runs earlier that day were on 1.225.1001599.

Read live for the review fixes: sketch dimensions are drawn on the canvas, not in the page, so none
can be counted from the page; a double click on a dimension's label opens its value box, Escape closes
it without a change, and a double click on empty canvas opens nothing. The failure paths (a line that
cannot be picked, a placement that fails, a box that never settles, a kept dimension, a partial
mirror undone copy by copy) did not occur in these runs and are covered by unit tests only.

What the live runs taught:

- Onshape's Mirror takes the mirror line first and then each entity, and commits each copy as it is
  pressed. Linear pattern previews three copies 25 mm apart at once; a double-click on its count or
  spacing label opens a value box, Escape cancels it and a press on empty canvas accepts it.
- Onshape's value box can open with a rounded value ("49.948 mm") and be replaced by one with the
  full value ("49.94771 mm"). A value typed into the first is lost and the drawn size stays, so the
  box is now used only once it has settled. Part 1's 39.958 mm side came from this.
- A press on the mirror line can land on a dimension's text; the line is pressed only where the
  readout shows its own length.
- In this browser Escape did not drop a plane picked on its edge-on line, and the plane joined the
  next dimension's picks.

## Several shapes in one sketch (0.22.0)

**Verified live 2026-12-18** in the "Ghost Draft" Part Studio, browser pane at 1600 × 1000 emulated
(about 5.7 px/mm). Each sketch was one feature, extruded once (New).

| Sketch | Result | Volume |
| --- | --- | --- |
| Top: 60 × 40 rectangle and four Ø10 holes (separate calls, before `shapes`) | defined, 10 placements | 10429.20367 mm³ = 60·40·5 − 4·π·5²·5 |
| Front: `shapes` 50 × 20 rectangle and three Ø8 holes | defined; holes 2 and 3 Equal to hole 1, each read Ø8 | 3396.81421 mm³ = 50·20·4 − 3·π·4²·4 |
| Right: `shapes` 40 × 24 rectangle with R5 corners and two Ø6 holes | defined; hole 2 Equal | 2645.97345 mm³ = (960 − (4 − π)·25 − 2·π·9)·3 |

What the live runs taught:

- An Equal constraint reported ok and left a solvable, fully defined sketch, yet one hole came out
  Ø10 for Ø8 (Part 14, 4083.71687 mm³ where 4196.814 was due). Circles are now read back by their
  "Diameter" readout, and a wrong Equal is undone.
- Onshape's Sketch fillet fillets a pressed corner at its last-used radius (R5 here) and opens no
  value box, so rounded corners are drawn as a profile instead.
- Escape does not deselect a circle outside a sketch: one left selected blocked the next extrude's
  selection check. Reads now press again when Escape leaves the readout up.
- A sketch drawn exactly over an existing part's outline picks the part's vertices instead of its own.
- Drawing is slow: about 3 to 5 minutes for a sketch of four or five shapes, mostly placement presses.

## Extrude end types (0.21.0)

**Verified live 2026-12-18** in the "Ghost Draft" Part Studio, in the app's browser pane at a
1600 × 1000 emulated size (about 5.7 px/mm). Each sketch was fully defined before the extrude.

| Extrude | Result | Read back |
| --- | --- | --- |
| Ø6 at (55, 30) on Top, Through all, Remove from Part 6 | flipped by itself, then cut | Part 6 4634.60119 → 4493.70359 mm³: the full 5 mm. The circle is Ø5.99, not 6: its diameter was typed before the page had focus (below) |
| 10 × 10 at (−80, 40) on Front, Blind 20 symmetric, New | Part 10 | 2000 mm³; its front face read Y −10 by `sketchOnFace`, so 10 mm each side |
| Ø6 at (−35, −30) on Top, Up to part Part 9, New | Part 11 | 565.48668 mm³ = π·3²·20, up to Part 9's underside at Z 20 |
| Ø6 at (−45, −30) on Top, Up to face (Top view at (−40, −27)), New | "Face of Extrude 7" picked; Part 12 | 706.85835 mm³ = π·3²·25, up to Part 9's top at Z 25 |

The dialog (read live): End type is a drop-down of Blind, Up to next, Up to face, Up to part, Up to
vertex and Through all; Symmetric is a checkbox under Blind and Through all; Up to part adds "Up to
surface or part" and Up to face adds "Up to face".

What the live runs taught:

- Typed values only land while the page has keyboard focus. In an unfocused browser pane the value
  box closed but Onshape kept the drawn value, so every placement failed its read-back. One press on
  the page fixed it; the failure now says so.
- A narrow pane gives too few px per mm to pick small geometry. Emulating a larger window helped.

## Sketches on faces and offset planes (0.20.0)

**Verified live 2026-12-17** in the "Ghost Draft" Part Studio.

| Call | Result | Read back |
| --- | --- | --- |
| `sketchOnFace({ view: 'Top', at: [40, 30] })` on Part 6 (5 mm slot) | "Sketch plane Face of Extrude 3" | offset 5 |
| then `circle({ diameter: 8, center: [30, 30] })`, Remove 3 mm into Part 6 | defined, centre read (30, 30) | Part 6 4785.39764 → 4634.60119 mm³, exactly π·4²·3 less |
| `sketchOnFace({ view: 'Front', at: [50, 25] })` on Part 7 | "Face of Extrude 4" | offset −5 |
| `sketchOnFace({ view: 'Top', at: [-40, -30] })` on Part 9 | "Face of Extrude 7" | offset 25 |
| `sketchOnFace({ view: 'Top', at: [-95, 55] })`, empty space | refused: "The press did not pick a face" | no sketch or dialog left, feature count unchanged |
| `offsetPlane({ name: 'GD Roof', from: 'Top', offset: 20 })` | plane renamed | Z 20; a 20 × 10 rectangle on it, extruded 5 mm: Part 9, 1000.00028 mm³ |
| `offsetPlane` from Front 15 / Front 15 flipped | renamed | Y −15 / Y +15 |
| `offsetPlane` from Right 10 / Right 25 flipped | renamed | X 10 / X −25 |
| Top 35 flipped | renamed | Z −35 |

What the live runs taught:

- The Plane dialog's Flip normal turns the plane's normal but leaves it where it is: Front 15 with
  Flip normal still read Y −15. The Opposite direction arrow beside the distance moves it.
- A cancelled sketch stays in the feature count for a moment. The next plane's "one more feature"
  check then started one too high and missed its own plane, so throwaway sketches now wait for the
  count to drop back.
- Twice the page stopped responding for over a minute during a run and had to be reloaded. A Plane
  dialog open at that moment was kept by Onshape without its reference ("Offset plane requires a
  plane..."); it was finished by editing it, not deleted.
- The feature list once missed rows that were there ("Top", a just-renamed plane) on a single pass.

## Profiles of lines and tangent arcs (0.19.0)

**Verified live 2026-12-17** in the "Ghost Draft" Part Studio, at about 3 px/mm in a small window.
Each profile was closed, extruded 5 mm (New) and measured.

| Plane | Profile | Constraints | Dimensions | Corners read back | State | Volume (expected area × 5) |
| --- | --- | --- | --- | --- | --- | --- |
| Top | 40 × 20 slot, half-round end | H, H, V | 5 | 4 of 4 exact | defined | 4785.39764 mm³ (4785.398) |
| Front | 7 points, a quarter-round tail, a clockwise arc into the roof | H, V, H, V | 9, 1 skipped as already held by tangency | 7 of 7 exact | defined | 7443.8003 mm³ (7443.800) |
| Right | 4 points closed by a tangent arc | H, V, H | 5 | 4 of 4 exact | defined | 4052.45994 mm³ (4052.460) |

What the live runs taught:

- Onshape infers some Horizontal and Vertical constraints while drawing, but not all: a five-sided
  profile stayed underdefined until all three were added. Adding one it already has did no harm.
- The Tangent arc tool takes two presses (on the previous end, then at the arc's end) with the
  pointer moved along the arc in between.
- A point read by pressing it twice deselects with a double press, which left a selection behind and
  spoiled the next read. Reads now deselect with Escape.
- A tangency icon drawn over an arc's end takes the press at 3 px/mm. Reads now try a press 3 px
  aside, and the exact coordinates in the readout still decide.

## Placing sketch geometry (0.18.0)

**Verified live 2026-12-17** in the "Ghost Draft" Part Studio. Each sketch was cancelled afterwards.

| Plane | Shape | Placement used | Read back | State |
| --- | --- | --- | --- | --- |
| Top | 20 × 10 rectangle at (−40, 25) | 30 mm, 20 mm | corner (−50, 20) | defined |
| Top | Ø12 circle at (35, −25) | 35 mm, 25 mm | centre (35, −25) | defined |
| Top | Ø8 circle at (0, 30) | Vertical, 30 mm | centre (0, 30) | defined |
| Front | 20 × 10 rectangle at (−40, −25), Tube D on the Origin | Right plane 30 mm, Top plane 20 mm | corner (−50, −30) | defined |
| Front | 20 × 10 rectangle at (40, 25) | Right, Top planes | corner (30, 20) | defined |
| Front | 20 × 10 rectangle at (−30, 5) | Right plane, Coincident with Top | corner (−40, 0) | defined |
| Front | Ø8 circle at (0, −30) | Coincident with Right, Top plane | centre (0, −30) | defined |
| Right | 24 × 12 rectangle at (30, 18) | Front, Top planes | corner (18, 12) | defined |
| Right | Ø10 circle at (−25, −15) | Front, Top planes | centre (−25, −15) | defined |

The guide's example ran end to end on Top, offset away from existing parts. A 30 × 20 rectangle at
(−40, −40) was placed (corner (−55, −50), defined) and extruded 5 mm New. A Ø8 circle at (−31, −36)
was placed over that plate (centre read back, defined) and cut 5 mm (Remove, scope the plate). The
plate measured **2748.67259 mm³**, expected 30·20·5 − π·4²·5 = 2748.673.

What the live runs taught:

- Feature-list rows are ignored as picks by the Dimension tool. Constraints accept them.
- A press on the Origin can take a plane's edge-on line instead, which gave a 90° angle. Planes are
  therefore pressed on their line 160 px out. They are drawn only as large as the model, and a press
  598 px out missed.
- A measured value can match by coincidence: an edge 20 mm long when the offset was 20 mm. Each
  placement is therefore accepted only once the geometry reads back in place.
- A corner drawn onto an existing part's vertex snapped to it.
- A dimension label pressed onto other geometry is taken as a second entity, and no value box opens:
  the circle over the plate. The label is now tried at the other diagonals or sides.

## Page reader

**0.17.3, verified live 2026-12-17** in a new Part Studio ("Ghost Draft") with the Windows Chrome:

| Check | Result |
| --- | --- |
| Tree with one folder, closed | Features (12), `complete: true` |
| Same folder open (13 rows shown) | Features (12), `complete: true`, nested row listed; 0.17.2 said incomplete |
| `runPlan` block 20 × 10 × 5 | 999.99986 mm³ (1000 expected) |
| `runPlan` cylinder Ø10 × 8 | 628.31853 mm³ (628.31853) |
| `runPlan` tube Ø12 / Ø6 × 4 | 452.38934 then 339.29201 mm³ |
| `runPlan` tube Ø16 / Ø4 × 6 on Front, folder open | 1206.37158 then 1130.97336 mm³, bore removal check passed |
| Cylinder whose centre pick hit a part | `constrain` saw "A constraint must involve something from the sketch.", `circle` returned `ok: false`, the plan cancelled its sketch (`cancelled: true`) |
| `createPartStudio`, `renameTab` | made "Part Studio 1", renamed it "GD verify", then "Ghost Draft" |

Still **unverified** live: the sphere, star and engraving planners, viewport calibration, revolve axis
checks, dialog diagnostics and the tab guard on a real tab change.

The 0.17.2 tree scanner is **unverified** live. Offline coverage includes nested
SVG classes, row moves across the parts heading and exact DOM class tokens.

Viewport margin and curved profile checks in 0.17.1 are **unverified** live.
Synthetic tests compare projected bounds against samples across a full rotation.

Tab guards in 0.16.2 are **unverified** live. Offline tests replace a same-named
tab during circle drawing, sketch confirmation and extrusion. They check that the
runner stops without sending another input or cancelling the replacement dialog.

The 0.16.1 readTree and plan checkpoint changes are **unverified** live. The offline
runner reads fresh rows after each feature creation, rename and mass measurement.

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

The 0.13.0 revolve axis and optional New checks are **unverified** live. The earlier
revolve evidence covers the original action only. Confirm the focus marker, selected
axis text, operation controls and part count in an approved document.

The 0.12.3 generic selection checks in fill and feature are **unverified** live.
Some tools may group multiple entities into one entry. Such a pick will stop for inspection.

The 0.12.2 parameter and option disambiguation checks are **unverified** live.
Inspect repeated field names and unlabelled choice groups before retrying a rejected fill.

The 0.12.1 standalone action lock and pre-existing dialog checks are **unverified** live.
Synthetic tests check that no input is sent when a sketch or feature dialog is already open.

The 0.12.0 inspectDialog reader and failure cleanup in guarded features and feature() are **unverified** live.
Offline tests cover active options, duplicate labels and missing or ineffective Cancel controls.

The 0.11.3 extrude preflight is **unverified** live. The proposed profile labels and
whole-sketch entry forms in selectors.js come from synthetic fixtures. A different
label or multiple entries stops the operation. During the next approved run, check
the profile and active option in describeDialog and the rendered controls for both a
New extrusion and a scoped Remove before relying on the new preflight.

The 0.11.2 massProperties target and panel checks are **unverified** live. Confirm the
part row remains selected while the mass panel opens, including with a virtualized tree.
A missing selection now stops the measurement instead of accepting an unscoped volume.

The 0.11.1 selection preflight is **unverified** live. A stuck row or selection readout now
returns selectionBlocked before starting a sketch, solid feature, edit or measurement.
Inspect the active tool and selection before retrying. A blocked mass check is never retried automatically.

The 0.9.1 numeric checks in setNumber, fill, feature, extrude, fillet and shell are **unverified** live.
Test converted units and rebuilt inputs before relying on them for an unattended build.

The 0.8.0 in-memory report and duplicate-run guard are **unverified** live.

The 0.7.3 control read-back changes in fill and feature are **unverified** live.

The 0.7.2 row ambiguity, focus and final selection checks are **unverified** live.
Recheck multi-row selection in particular on the next approved run.

The plan runner and its block, cylinder and tube recipes are **unverified** live.
Only offline planning and simulated action sequences have been tested.

The 0.4.2 early exit on rejected dialogs and missing-count guard are **unverified** live.
The evidence below covers the earlier action paths.

All runs were in the "Agent sandbox" Part Studio of one document, Onshape 1.224.1000707, on 2026-12-08,
driving the page with synthetic events from the injected script. Volumes come from Ghost Draft's own
`massProperties()` read-back.

| Action | Status | Evidence |
| --- | --- | --- |
| `newSketch(plane)` | verified | Sketches on Top, Front and Right; the dialog's "Sketch plane" was checked each time |
| `sketchOnFace({ view, at })` | verified | Faces seen from Top (z 5, z 25) and Front (y −5); a press on empty space refused |
| `offsetPlane({ name, from, offset, flip })` | verified | From Top, Front and Right, both directions, each read back from a sketch on it |
| `extrude` `end` / `upTo` / `symmetric` | verified | Through all, symmetric Blind, Up to part and Up to face, each checked by volume |
| `shapes([...])` | verified | Rectangle, rounded rectangle and Equal holes, each sketch extruded once and checked by volume |
| `rectangle({ width, height })` | verified | 40 x 20 on Front: extruded 10 mm, volume 7999.999 mm³ (8000 expected) |
| `rectangle({ ..., anchor: 'origin' })` | verified on Top, **not reliable on Right** | Top: 30 x 20 came out fully defined (no underdefined overlay). Right, in a 38-feature tree, the anchor did not take in three runs (see lessons) |
| `circle({ diameter })` | verified | Ø30 on Top extruded 15 mm: 10602.875 mm³ exact |
| `circle({ ..., anchor: 'origin' })` | verified on Top and Front | Ø8 quarter hole at the plate corner: sketch fully defined; Ø6 on Front fully defined |
| `constrain(name, picks)` | verified for Coincident, Horizontal, Vertical, Perpendicular, Equal, Tangent, Fix, Concentric, Parallel | Each tool applied (icons seen on the geometry). A contradictory Parallel made the sketch unsolvable; `constrain` reported `error: Sketch could not be solved.` and undid it, leaving the sketch solvable |
| `constrain` Midpoint | verified (2026-12-09, Windows, narrow window) | A line's end moved onto a vertical line's midpoint; Midpoint icon shown. Opened through the tool search (not on the toolbar at that width) |
| `constrain` Symmetric | verified | Two ends of a 20 mm line made symmetric about a vertical line: the vertical line moved to the 20 mm line's middle |
| `constrain` Curvature | verified | Spline end and a line from it: the line swung to continue the spline, curvature icon shown. The first try picked a spline through-point and did nothing: pick the curve itself |
| `constrain` Normal | verified | A line from the spline's peak turned to stand normal to the spline (from about 40° to vertical) |
| `constrain` Pierce | **unverified** | Needs a 3D edge that crosses the sketch plane. Seen end-on in the sketch's own view the edge cannot be picked (the press gets its vertex; Onshape says "Some of the entities could not be used", which `constrain` now reports as `ok: false`) |
| `sketchState()` | verified | `defined`, `underdefined` and `error: …` all read back live |
| `line`, `arc`, `spline` | verified | Line 40 mm used as a revolve axis; arc r20 typed (measured 14.16 before); spline through 4 points, then used for Curvature and Normal |
| `closeSketch()` | verified | Every sketch above |
| `extrude({ operation: 'New' })` | verified | 12 x 18 x 5 → 1080 mm³ exact; part count checked |
| `extrude({ operation: 'Remove', scope })` | verified | Quarter hole Ø8 x 5 in a 30 x 20 x 5 plate: 2937.168 mm³ exact. A second hole was cut after Onshape's "do not intersect" notice made `extrude` flip the direction by itself |
| `extrude` Add | verified | 20 x 11.667 sketch on a 5 mm part, Add 8 mm with scope: 1166.667 → 1866.667 mm³ exact, parts unchanged |
| `extrude` Intersect | verified | Same sketch, Intersect 3 mm: 700.000 mm³ exact; the direction flipped by itself on Onshape's notice |
| `revolve({ sketch, axisAt })` | verified | Sketch on Right revolved about a drawn line: new part, 25003 mm³ |
| `fillet({ edgesAt, radius })` | verified | r2 on the top edge of the Ø30 cylinder: 10524.382 mm³ (10524.38 expected) |
| `shell({ parts, thickness })` | verified | Hollow 2 mm of the 40 x 20 x 10 block: 4544.000 mm³ exact |
| `shell({ faceAt })` | verified | Top face of a 20 x 11.667 x 2 part pressed, 1 mm: 292.667 mm³ (466.667 − 18 × 9.667 × 1) exact |
| `split({ parts, plane })` | verified | Split by the Right plane: parts 2 → 3 |
| `boolean({ parts })` union | verified | Parts 3 → 2 |
| `boolean` subtract (via `feature`) | verified | `feature('Boolean', { operation: 'Subtract', Tools: 'Part 2', Targets: 'Part 8' }, { parts: 'fewer' })`: parts 9 → 8, target 2806.888 → 1986.147 mm³ (1986.1 expected: the overlap removed is π(15² − 4²)/4 × 5 mm) |
| `boolean` intersect (via `feature`) | verified | `feature('Boolean', { operation: 'Intersect', Tools: ['Part 9', 'Part 10'] }, { parts: 'fewer' })`: parts 10 → 9, 466.667 mm³ exact |
| `describeDialog()` | verified | Plane dialog read as Entities (selection), Offset distance (number, 25 mm), Flip normal (checkbox) |
| `feature(toolName, fields)` | verified | Plane 1 made from Top at 12 mm with Flip normal; Boolean subtract above |
| `editFeature` / `fill` / `finishEdit` | verified | Plane 1 offset changed 12 → 20 mm; re-opening showed 20 mm, feature count unchanged |
| `fill` for `list` (drop-down) fields | verified | `feature('Plane', { 'Plane type': 'Mid plane', Entities: ['Top', 'Plane 1'] })` made Plane 2. A drop-down's name is its `data-display-tooltip`, not a label element |
| `draw`, `dimensionAt` | verified | `draw('Line', …)` and `draw('Point', …)`; `dimensionAt` on one line (15 → 20 mm) and between two lines (25.93 → 12 mm). Put the label 35 px or more from the geometry: 15 px missed |
| `rectangle` after the scaling fix | verified (2026-12-09) | Drawn 120 x 70 px, width 49.82 → 15 mm scaled it to 36 x 21 px; the height was found on the first pick at the predicted middle of the scaled left edge (8.75 → 6 mm), constraint icons hidden while picking |
| `activate(name)` via tool search | verified | In a 1389 px wide window the toolbar stopped at Coincident; Midpoint, Symmetric, Curvature, Normal, Pierce and Plane opened through Onshape's "Search tools" box |
| Count-based `settle` | verified | Plane 1 and Boolean 2 found at the end of a 39–40 feature tree |
| `viewFor` with a focused input | verified | Filter box focused before `newSketch('Front')`: the view key did not type into it (value stayed empty) |
| `closeSketch()` by name | verified | Sketch 16 found and reported by name |
| `mirror({ parts, plane })` | verified | Part 1 about Right: new 8000 mm³ part |
| `renameFeature(from, to)` | verified | Extrude 1 → "Block" |
| `massProperties(part)` | verified | Every volume above |
| `setUnits(length)` | verified | Millimeter to Inch and back, see 0.93.0 above |
| `createPartStudio(name)`, `renameTab(from, to)` | **unverified as functions** | Their steps were done by hand-run script when the sandbox tab was made |
| `revealRow(name)` | verified | Found Origin and sketch rows scrolled out of a 38-feature tree |
| `pointAt`, `locateOrigin` | verified (readout only) | Corners read as model coordinates; both screen axes gave 6.381 px/mm on Right |

### Modelling lessons

- **The first dimension in a sketch scales the whole sketch** about its centre by value/measured. A
  120 x 70 px rectangle dimensioned to 20 mm (measured 49.8) became 48 x 28 px around the same centre,
  so the height pick, aimed at the old edge, missed. `rectangle` now aims at the scaled position first.
- **Onshape sets a dialog's defaults just after it opens**: Extrude switches to Add when the sketch
  touches a part. A choice pressed before that is overwritten, so `chooseOption` checks the option is
  still active and presses again.
- **Narrow windows fold tools out of the page.** They are not hidden, they are not there. `activate`
  falls back to the "Search tools" box (Alt+C), whose results are `.tool` elements with a `.tool-label`.
- **A long run can stall when Onshape is busy** (a 100 ms timer took 6.5 s after switching to an
  isometric view). Start long runs in the page and read the result in a second call.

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
- **Crowded views (fixed in 0.35.0).** Earlier runs in a crowded Right view ended with a changed size or
  a missed dimension. Two causes were found live: Onshape's inferencing snapped an edge onto a nearby
  plane line while drawing, and a press for a dimension took a part's edge under the sketch. Shapes are
  now drawn with Shift held and the parts are hidden while sketching; see "Sketches in crowded views".
- **Selections accumulate in a sketch**; pressing a selected point deselects it. Escape does not clear it.
