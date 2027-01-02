# Changelog

All notable changes. Versions follow [semver](https://semver.org/).

## 0.94.0

Parts anyone can change from the top of the tree. A number plate for a robotics team, held on by magnets, was made live with these.

- `configInput` adds an input to the Configuration panel: a length, angle, whole number, real number or text, with limits.
- `sketchText` writes real Onshape text in the open sketch, centred on the Origin and fully defined. `text: '#Team_number'` follows a text input.
- `variable` takes `measure: { view, at }`: the length of a sketch line or edge, which it then follows.
- `boolean` Subtract takes `offset`, the printing gap between two parts that fit in each other, and `keep: true` leaves the tools in place.
- `linearPattern` takes `distance` from a variable, as it did `count`.
- A value with `<`, `>`, `"` or `&` in it reads back: Onshape keeps it escaped, so `#n > 2 ? 1 : 2` was refused though it was set.

## 0.93.0

- `setUnits()` sets the length unit of the workspace to Millimeter, reads it back in the dialog opened again, and gives the unit that was there.
  A new document can be in inches, and nothing could be drawn in it until somebody changed that.
- `linearPattern` and `circularPattern` take `count` from a variable: `count: '#teeth'`, as the pattern in a sketch does.
- A document that is view only is reported at once (`viewOnly: true`), with `signedOut` telling whether signing in would help. Signed out, a
  document shared by a link opens without a sign-in page, and `newSketch` said "No toolbar tool named "Create new sketch"".

## 0.92.0

Shapes curved both ways, from few sketches. A case for a wireless mouse was made live with these.

- `arcBetween` draws one arc held by its ends and radius, each with variables, and is ok only when the sketch is fully defined.
- `sweep` with `surface: true` makes a surface of an open curve along another. It always follows the whole path: Onshape stopped where the
  profile stands, half way.
- `offsetSurface` copies surfaces a distance off. `surfaceExtrude` takes `symmetric` and variables, `thicken` takes variables and `keep`.
- `split` takes a `surface`. Its surface, and the parts of `boolean`, no longer stay because an earlier dialog had Keep tools on.
- `extrude` with `end: 'Up to part'` goes up to a surface too, also when the Surfaces group is folded.
- The first change to a new document no longer stops with "Active tab changed": Onshape draws the tab anew. It is followed by its id.
- A document in inches is reported as that, not as a calibration line that can't be read.
- `surfaceExtrude`, `offsetSurface` and `thicken` work again in a studio whose surfaces were all deleted. A short parts list without the
  Surfaces heading counts as none, once every part is in the page.
- `renameFeature` clears the selection first. With two parts selected Onshape's menu has no Rename.
- The taste guide's example is a case that was made, with its real sizes, and says what keeps the feature list clean.
  It also shows how to mould a bed to a thing from three photos.

## 0.91.0

- New guide `skill/design-taste.md` for parts that people see or hold: decide one idea, the outline, a family of three radii and one gap before the
  first sketch, and look at screenshots before calling it finished. A case made from the sizes alone came out correct and looked like a prototype.
  No part has been made with it live yet.
- The design guide has a GT2 pulley as its fourth example, with every size following the tooth count, built live with 20 and 24 teeth.
- `pattern` in `shapes` takes every edge of a small shape. A dimension's arrow or a constraint icon could take the press meant for an edge, so a
  1.11 mm groove was copied with two of its four edges, and the pattern was undone. Where edges are close together each is now pressed alone first,
  until a spot reads as that edge. The second try does the same, and no longer presses arcs in the same place again.

## 0.90.0

A third fresh model designed a part from the guide alone. What stopped it, and what it had to guess, is changed here.

- `revolve` takes its axis in mm: `axis: { view: 'Front', at: [0, 20] }`, a point on a line of the same sketch. It asked for screen
  pixels, so the model stacked discs instead. Other parts are hidden while the line is picked, and only a line of that sketch is taken.
  Another sketch with a line on the same spot is hidden for the pick and shown again (`sketchesHidden`, `sketchesShown`).
  `operation` can also be Add, Remove or Intersect with `scope`: a groove round a shaft. `axisAt` still works.
- `variable` refuses a name that is there already, and says its value. Onshape takes it without a word.
- `setVariable` and `flexTest` take the unit from the variable, so a count is tried with `value: 12` and nothing else.
- Variables are read through the filter box. A name that is not in the list was reported after 44 s in a tab with 327 features.
- A pattern in a sketch reads one copy in full and a point of each other copy. It read everything, and undid a pattern that was right when a
  label covered one corner of one copy.
- When neither end of the calibration line can be read, the line's length tells that it is there: it is undone and drawn at another spot.
- When Onshape signs out, also in the middle of an action, the result says so (`signedOut: true`). It said that the active tab had changed.
- Skill: `shapes` has a section of its own instead of one table cell, there is a section on what to do when a call fails, and the design guide
  has a complete revolve example, a rule for holes in the outline's sketch or in their own, gaps round a shaft, vents, and printed screw holes.

## 0.89.0

- `pattern` in `shapes` also goes round a point: `{ pattern: { of: [0], count: 12, around: [0, 0] } }` repeats a hole, a slot or any other
  shape over a full turn with Onshape's sketch Circular pattern, about the Origin or the centre of an earlier circle (`around: 1`), which
  it then moves with. The count can be a variable. Twelve holes take 90 s in a tab with 315 features, a `boltCircle` of twelve 159 s.
- A slow undo of the calibration line is also waited for when only one end of the line could be read.
- A circle drawn with its centre on another circle no longer fails because that one's diameter was read instead of its own.
- `'#l / 10 mm'` is refused with a reason: Onshape reads it as `#l / 10`, times 1 mm. Write `'#l / (10 mm)'`.

## 0.88.0

- The equal circles of `cornerCircles` and `boltCircle` are drawn one after the other, then selected together and made Equal once, as a
  person does. They were tied one by one, and a big Part Studio stands still for some seconds after every change. Four corner holes in a
  tab with 315 features take 86 s, it was 106 s. Each diameter is still read back, and one that is wrong is tied by itself.
- `zoomTo` and the first shape of a sketch wait up to 8 s for the calibration line to be undone. In a big Part Studio they gave up with
  "The calibration line was not undone" while Onshape was still working on it.

## 0.87.0

- Rows out of the page are found with the filter box over the feature list, not by stepping through it. In a tab with 315 features the
  dialog of an old feature opens in 5.6 s (was 12.6 s), a part out of view is measured in 1 s (was 3 s), a `flexTest` takes 33 s (was
  41 s), and a name that is not there is reported after 4 s (was 70 s). What was typed in the box, and where the list was, is put back.
- `renameFeature` refuses a name that any feature or part has, also one out of view.
- A pick into a dialog is waited for up to 10 s, it was 3 s: a big Part Studio can be busy that long, and the pick had landed.
  `boolean` and `split` let their dialog settle first, as the others do.
- `assignMaterial` with the material that the part already has is ok. It failed, since Onshape's OK button stays off.
- `flexTest` of a variable that is defined twice looks at the last definition, the one that counts.

## 0.86.0

- Small circles: 18 px across is enough on screen, it was 24. A screw hole at the corners of a wide part could not be drawn. Near a
  circle's centre a press takes the centre, in a square of about 8 px each way, so small rims are pressed further out on a diagonal.
- A sketch on a named plane no longer comes up upside down or seen from below. After a reload Ghost Draft did not know which way the
  plane looks, and Onshape's own key for it keeps the turn of the last view. The first measurement now finds it out and puts it right.
- Short slots seen from close by: the view moves out for the 20 mm width Onshape gives every new slot, and back again; a dimension's
  text that would be off screen at 8 mm is placed 35 px out.
- Renamed parts are looked for in the parts list first. In a tab with 309 features a volume took 14.7 s and now 4.4 s, a cut 26 s and
  now 13 s. `showOnly` hides all parts at once and shows the ones named: 10 s for 85 parts, it was 20 to 30 s.
- `renameFeature` refuses a name that already shows in the list, since rows are found by name. It sees the rows near the visible ones,
  not a whole long list.
- The skill and the design guide answer what two more models asked: what counts as a feature, holes inside shapes, D-shaped bores,
  which way an extrude goes, sizes of screws, knobs on a D-shaft, a USB-C opening, and the order of chamfers and cuts.

## 0.85.0

- Features that add parts say which: `newParts: ['Part 82']`. The guide's way, comparing `parts()` before and after, missed the new part
  in a long list, which has only the rows near the visible ones in the page.
- Edges and faces can be picked from behind too: `view: 'Back'`, `'Left'` and `'Bottom'`, in the same mm as Front, Right and Top. The four
  upright corners of a block are now one `fillet`.
- A distance below or left of a plane is typed plainly: `#axis_off - 15.5 mm`, where it was `-(15.5 mm - #axis_off)`.
- The skill and the design guide answer what two models asked that had only those files to design from: what each call returns, renaming a
  part, material names, which view shows an edge, sizes of standard parts, and what `about: 'u'` mirrors.

## 0.84.0

- A constraint is no longer lost beside a point that was just read. Onshape shows that point's constraint icons for about a second, and
  one of them took the press: a short upright `slot` in an unzoomed view came out without its Vertical, `underdefined`.
- Presses that select nothing are given up on sooner: after 0.8 s, or four times as long as this tab's slowest recent answer, where it
  was always 2.5 s. A slot's area is read halfway between its centre line and a side, not 8 px beside the line.

## 0.83.0

- Ghost Draft no longer slows the Onshape tab down. Every press opened the tooltip of what it pressed and never closed it, so each part
  hidden or shown left one behind, placed anew at every scroll of the list. After hiding and showing the parts a few times the tab was
  two to three times slower, until a reload. The pointer now leaves again after a press, as a hand's does.

## 0.82.0

- `count` and `spacing` of a `pattern` in `shapes` can be a variable or an expression (`count: '#n'`, `spacing: '#pitch'`), typed into
  Onshape's own pattern: change the variable and the row gets longer or wider, with no new feature.
- `pattern` in `shapes` is faster. Checking that a place is empty took 13 s each time, and four corner holes needed that up to eight times.

## 0.81.0

- `mirror` in `shapes` also copies slots, polygons, corner holes and bolt circles, and needs no helper line. The default plane itself is
  the mirror line of Onshape's Mirror tool, as a person picks it. Before, rectangles and profiles got a construction line on the axis with
  two dimensions that only said how long it was. The copies are Symmetric to the originals and follow them.
- `pattern` in `shapes` also copies slots, corner holes and bolt circles.
- `pattern` in `shapes` works on ordinary screens. Onshape's count and spacing labels are a distance in canvas pixels away, twice as far
  on the page there as on a Mac's screen, where it was measured, so the wrong spot was pressed and the pattern was cancelled.
- `pattern` of circles along v is read back. Onshape's own line from the original to its first copy lies on that copy's lowest point,
  where its diameter was read, so a pattern that was drawn right was undone.
- `pattern` finds Onshape's labels for several holes, and for a hole with an outline: they hang from the leftmost, then the lowest, of the
  circle centres and line ends, not from the first one pressed. An outline with only slanted sides can be repeated too.
- A copied round end is read by its radius. Before, a missing one could pass: the press read the area behind it.
- A mirror that fails says so and leaves the sketch to `cancelSketch()`. It used to undo its copies one by one, for minutes.

## 0.80.0

- Dimensions worked out from variables are typed as a person would write them. A plate `#w` wide on `#w / 2 + 5 mm` gets `5 mm` from the
  plane, where it was `#w / 2 + 5 mm - #w / 2`, and a window of `#w - 20 mm` in its middle gets `10 mm`, where it was
  `(#w - (#w - 20 mm)) / 2`. The value is the same at every size. An expression you give for a size is typed as you gave it.

## 0.79.0

- Surfaces are hidden while sketching, as parts are. They stayed in view, and their edges could take a press meant for the sketch.
  `closeSketch`, `cancelSketch` and `restoreParts` show them again. A surface you hid yourself stays hidden, and the Surfaces group is
  closed again if it was closed before.

## 0.78.0

- `zoomTo` also zooms out. A sketch opens on a view that fits the model, and a sketch larger than that could not be drawn: the area
  was reported off screen after the zoom. It now steps out with Onshape's Z key first, measures the view and zooms in on the area from
  there. A 400 x 240 mm plate can be drawn in a Part Studio whose parts are small.
- The messages about something being off screen say what to call: `zoomTo`.

## 0.77.0

- `shapes` draws polygons: `{ polygon: { sides, diameter, center } }`, one edge flat along the bottom, `diameter` across the circle
  touching every edge. On the `center` of an earlier circle it is drawn on that centre and held there; level with or upright from an
  earlier circle or polygon it is held Horizontal or Vertical to it; one of the same size is Equal to the first.
- A circle, a bolt circle or a polygon in the middle of a plate away from the Origin is measured from the plate's left and lower edge
  and moves with it, as corner holes, windows and slots do. `align: false` measures from the planes.
- A hole can go inside a polygon. The label of its diameter was put 40 px from the hole whatever was there, and on the polygon's edge
  Onshape took that edge instead. The label now goes where nothing else is drawn.
- A shape can be measured from a polygon's centre: `{ of: 1, by: 20 }`.

## 0.76.0

- `shapes` draws slots: `{ slot: { center, length, width, along: 'u' | 'v' } }`, with `length` between the centres of the round ends.
  In a plate away from the Origin it belongs to that plate, as holes and windows do: with the plate's `center`, or with
  `{ of: 0, edge: 'top', by: 10 }`, it is dimensioned from the plate's edges and moves with it. On the Origin it is held Symmetric.
- A point is not read as the one before it any more. On a busy page Onshape can take more than half a second to let go of a point; the
  next read then returned that point again, and a slot that was exact was refused. Every read now starts with nothing selected.

## 0.75.0

- Corner holes, pockets and windows in `shapes` belong to the plate they are in. `cornerCircles` or a `rectangle` with the same `center`
  as an earlier rectangle around it is dimensioned from that one's left and lower edge, where it got distances of its own from the
  planes. Move the plate and they go along. Where a size is a variable, the gap is worked out from both sizes, so they stay in the
  middle. A coordinate at 0 is still held Symmetric about the plane; `align: false` gives the distances from the planes back.
- The `center` of `cornerCircles` takes `{ of: 0, edge: 'right', by: 8 }`: 8 mm from that edge to the nearer holes' centres.

## 0.74.0

- `rectangle`, `circle`, `profile` and `shapes` draw with the view that is measured already, after `zoomTo`, after `sketchOnFace` or
  after another shape in the same sketch. That saves about 8 s each time.
- The measured view is forgotten when a person uses the wheel, a key or a mouse button, and by `viewFor`, since that can move it. The
  next action then measures again.

## 0.73.0

- A bolt circle in `shapes` belongs to the flange it is on. Drawn on the same `center` as an earlier circle, its pitch circle is held
  Concentric to that circle, where it got two distances from the planes of its own. Move the flange and the holes go along.
- Its centre also takes what a circle's does: level with or upright from an earlier circle it is held Horizontal or Vertical to it,
  `{ of: 0, edge: 'right', by: 25 }` measures it from an earlier shape, and `align: false` keeps it out of the first two.

## 0.72.0

- `zoomTo` takes about half as long from the second sketch on a plane: 11.5 s instead of 22. It measured the view before the zoom and
  after it, by drawing a line and undoing it each time. The first one only aims the zoom, so it is now taken from the last sketch on
  that plane. The view after the zoom is still measured every time. When it shows that the aim was wrong (the model has grown, or the
  view was moved), the zoom is done again from there.
- Every measurement of a view is about 1 s shorter where parts lie under the line's ends.

## 0.71.0

- A corner can be placed when a line of the outline runs through the Origin and the default planes are hidden. That line took the press
  meant for the Origin, and the sketch ended underdefined with "No placement pick measured 10 mm from Right". The dimension is now
  measured from the plane picked by its row in the feature list.

## 0.70.0

- A sloped line in `profile` can be given by its angle: `{ to: [null, 25], angle: 120 }` leans 120 degrees from level and ends at
  v = 25, and the coordinate left as `null` is worked out. In the sketch it takes one angle dimension, measured from a level or upright
  line of the same outline, and nothing holds the coordinate that follows. `angle` can be an angle variable (`'#lean'`).
  With both coordinates given they have to agree with the angle; the reason says where the line would end.
- The mirror image of a corner that follows from an angle or a radius is held by Symmetric alone. One angle then shapes both sides of
  a dovetail.
- The `labels` of `profile` hold the angle too, as `deg`, for `editDimension`.

## 0.69.0

- Sketching is faster again, after measuring where the time goes: a bracket outline takes 73 s instead of 88, a slot 56 s instead
  of 66, with the same constraints and dimensions.
  - A press that is read no longer waits a fixed time first; the readout itself is waited for.
  - A dimension no longer looks for an older one under its label before it is placed (2 s each). That is looked at only when it has to
    be undone, and Redo takes back an Undo that hit something else.
  - A corner between two lines or arcs that are read anyway is not read on its own as well.
- Coincident, Horizontal, Vertical, Parallel, Perpendicular, Tangent, Equal and Midpoint are turned on with Onshape's own keys when the
  toolbar is too narrow to show them. The tool that comes up is checked, and the tool search is still used when it is another one.

## 0.68.0

- `profile` constrains arcs as a person does. An arc that runs smoothly into the line after it gets Tangent there too, where only
  its dimensions held it. A corner rounded between a level and an upright line takes its radius (R10) instead of two distances to
  the ends of the arc, and a second corner of the same radius is Equal to the first. A slot takes four dimensions instead of six.
  Changing one radius with `editDimension` changes every corner that is Equal to it.
- With variables, Tangent is added only where the points stay smooth at every value. Otherwise `relations` says why not.
- The largest size of a sketch is dimensioned first, with its label outside the smaller ones. Onshape scales the whole sketch by the
  first dimension, so a small one first could move far corners away from the next presses.
- Fixed: `zoomTo` said `ok: true` with most of the area off screen when the view was already closer than that. It goes back to the
  named view first now.

## 0.67.0

- Sketching is faster in a tab with many features and parts. Variables are read once per sketch, all of them in one walk through
  the feature list, where each point of a profile looked them up again. A bracket outline with eight variable coordinates takes
  82 s where 0.66.0 takes 102 s in the same tab.
- Parts are hidden for a sketch with one press on the list's heading, also when some were hidden before: 7.5 s instead of 21 s with
  65 parts. Afterwards the same parts are hidden and shown as before.
- Fixed: whether all parts are hidden or shown is read from the heading. The rows in the page alone say nothing of those
  further down the list.

## 0.66.0

- In `shapes`, a rectangle (a pocket or window in a plate) can be placed from an edge of an earlier rectangle too:
  `center: [{ of: 0, edge: 'right', by: 7 }, { of: 0, edge: 'top', by: 6 }]` leaves 7 mm between the two right edges and 6 mm
  between the two top edges.
- A rectangle with a `cornerRadius` returns the radius in its `labels`, so that `editDimension` can change it later.
- `editDimension` takes 15 to 19 s where it took about 50 in a tab with many parts: it presses the dimension first, and only
  hides the parts when the right one does not open.

## 0.65.0

- In `shapes`, a circle can be placed from the edge or the hole it belongs to, as a person would dimension it, instead of from the
  planes: `center: [{ of: 0, edge: 'right', by: 8 }, { of: 1, by: -20 }]` is 8 mm in from the right edge of rectangle 0 and 20 mm
  below circle 1. `by` can be a variable or an expression. The hole then keeps its distance when the plate is resized, also when
  the plate is off centre or its width is a plain number. Two circles given the same way are lined up by one constraint.
- A circle that could not be placed says why in `reason`.

## 0.64.0

- Sketching is faster. Every point and size that is read back is now let go with Onshape's own key for it (Space), which takes 0.1 s,
  where Escape did nothing in some browsers and the point had to be pressed again. A six-sided bracket outline takes 120 s instead
  of 181, a slot 73 s instead of 81, `zoomTo` 21 s instead of 33.
- Fixed: `sketchFillet` could leave its helper line in the sketch and still say `ok: true`, with the sketch underdefined. It draws one
  to set a radius smaller than the last one used, and looked for it on a spot where another sketch had a point. The spot now has
  to be empty before and show the line after, and both ends of it are checked when it is undone.
- A press that is read, up to 70 px from the one before, waits until the constraint icons of that one are gone: such an icon
  could cover the next corner and take the press.
- Two presses on one spot are never sent as a double press.

## 0.63.0

- `shapes` draws a bolt circle: `{ boltCircle: { count, pitchDiameter, diameter, center, angle } }`. The holes sit on the corners of
  a construction polygon in a construction pitch circle, one hole has the diameter and the others are Equal to it, and one
  constraint keeps the ring from turning. Two sizes, whatever the count, and the outline, the bore and the holes of a flange fit in
  one sketch and one extrude. `pitchDiameter`, `diameter` and `center` can be variables or expressions.
- Fixed: where a variable is defined twice, the last one counts, as in Onshape. Ghost Draft took the first one it came across, so
  shapes were worked out from the wrong value, and `setVariable` could change the wrong row.
- `dimension` with `kind: 'diameter'` or `'radius'` uses `place` for the label.

## 0.62.0

- Fixed: `massProperties` could return the volume of two parts as one. A part that was still selected but scrolled out of the
  parts list was not seen, and the next part measured was added to it (5777 mm³ for a part of 5080 mm³). Everything is now
  deselected with Onshape's own key for it (Space), and a volume is only returned when the panel names the requested part alone.
  The same miss also made some readings stop with "not the sole selected row".
- `massProperties` takes 2 to 4 s in a tab with 200 features and 62 parts, where it took 36 s. Parts are looked for in the parts
  list first, and features from the end of the list, where new ones are.
- The lists are scrolled with one event instead of two, and in larger steps. Onshape renders the list again for each event.

## 0.61.0

- `rib({ sketch, parts, thickness })` makes a rib from an open line, with Onshape's Rib tool: the line is the free edge, and the rib
  fills the space to the part. Which side of the line that is depends on how it was drawn, and Onshape only says so once the
  feature is made, so a rib that misses the part is undone and made once more the other way. `direction: 'normal'` goes away from
  the sketch plane, `extend: true` makes a short line reach the part, `merge: false` keeps the rib as its own part, and
  `thickness` can be a variable.
- `profile({ points, open: true })` draws an open chain of lines and tangent arcs, fully defined like a closed one: the line of
  a rib, or the path of a sweep.
- `sweep`, `loft` and `thicken` with `operation: 'New'` work next to another part. Onshape turns New into Add by itself when the
  new body touches a part; the action then stopped with "did not retain New". New is now chosen once more.

## 0.60.0

- Circles in one `shapes` call are lined up the way a person does it. A hole level with an earlier one is held Horizontal to it,
  one straight above or below is held Vertical, and one on the same centre is Concentric, instead of getting the same distance
  from a plane again. Five holes in a plate have 5 position dimensions where they had 10, and changing one moves its whole row.
  Only coordinates written the same way count (the same number, or the same text with a variable).
- `align: false` on a circle keeps it out of that. Where a constraint does not take, the dimension is used as before.
- Each circle in the result says what it is `tied` by. A coordinate held by a constraint has no `u` or `v` label.

## 0.59.0

- `mirror({ features, plane })` repeats features on the other side of their part: a boss, a cut, a fillet. One feature, where a
  second sketch and extrude were needed before.
- `mirror({ parts, plane, operation: 'Add' })` joins the copy to the part it was made from (or to `scope`), so half a part can be
  drawn and the other half mirrored. `Remove` and `Intersect` take a `scope`.
- `shell({ faces: { view, at: [[u, v], ...] }, thickness })` picks the faces to open by model mm, as `fillet` picks edges: from one
  view or a list of views, each read back. `thickness` can be a variable, and `opposite: true` puts the wall outside the part.
  `faceAt`, a screen point that is not checked, still works.

## 0.58.0

- Sketching in a crowded Part Studio works as well when some parts are hidden already. Ghost Draft hides the parts while it
  draws, but hid none when the user (or `showOnly`) had hidden one, so that their view would not be lost. Every press could
  then land on an old part. Now the parts that show are hidden one by one, and exactly those are shown again afterwards.
- `showOnly` and `showAgain` press all the eyes in one walk through the parts list, instead of searching the list for each part,
  and the walk takes larger steps: 7.5 s instead of 60 s for 25 parts.
- Reading a point or an edge back is about 0.8 s faster where Escape does not drop the selection: Ghost Draft notices, and no
  longer waits a second for it each time.
- A shape is placed from the Origin at once when the default plane it would be placed from is hidden. Before, four presses per
  distance looked for a line that is not drawn. The Origin is then tried twice.
- Which parts are hidden for a sketch is kept on the page, so it survives injecting Ghost Draft again.

## 0.57.0

- Every size a shape is drawn with can be changed later. `rectangle`, `circle`, `profile`, `slot`, `polygon` and each shape in
  `shapes` return `labels`: `[{ of: 'diameter', value: '5.5 mm', mm: 5.5, label: [17.17, 11.19] }, …]`, with the distances
  that place the shape as `u` and `v`. `label` and `mm` go to `editDimension` as `label` and `from`. Before, only
  `dimension()` said where its text was.
- `equal: false` on a circle in `shapes` gives it its own diameter, and no other circle is made Equal to it. For a hole that has
  the same size today for another purpose, such as a vent next to screw holes.
- `slot` works where another shape's dimension text lies over the middle of its centre line. It said "The centre line could not
  be drawn", with the line there.
- `zoomTo` on an area that is already as large as it gets is `ok: true`. It said "The view did not zoom".

## 0.56.0

- `fillet` and `chamfer` take edges from several views in one feature:
  `edges: [{ view: 'Top', at: [[3, 20]] }, { view: 'Right', at: [[-20, 3], [20, 3]] }]`. Edges of the same size no longer
  need one feature for each view, so the tree is shorter and the size is one number to change.
- The view is turned while the dialog is open. The view cube then has to show the same picture as when that view was
  measured. If it does not, nothing is pressed and the dialog is cancelled, because a press in the wrong view would round
  another edge.
- The design guide's bracket rounds its four outer corners with one fillet: 12 features instead of 13.

## 0.55.0

- The points of a `profile` (also in `shapes`) take variables and expressions: `['#base_len', '#thk']`. Each dimension
  follows its variable, so a bracket's thickness is one number to change. Points that line up only at the values the
  variables have now are refused, with the two points named.
- A profile whose points mirror each other about a plane is held Symmetric there, with one dimension of the whole width
  instead of two halves. It stays centred when the width changes.
- A profile is drawn with Onshape's snapping off, except where its ends join. An edge could tie itself to a point of
  another sketch: the profile then read fully defined with a dimension missing, and would have moved with that sketch.
- Horizontal and Vertical go on a line only where a press selects that line. A point of another sketch on the same spot
  was taken instead, without a sign, and the profile stayed under-defined (`ok: false`). It happened on Front, where all
  that is drawn on Top lies along one line.
- Nothing presses the view cube any more. A placing press could land on it, which reset the view in the middle of a sketch.
- Placing is quicker where parts cover the planes: the reference that worked last in the sketch is tried first.
- A corner that reads nothing, because a constraint icon lies over it, is read once more at the end.
- A profile's side may be as short as 24 px on screen, as for a rectangle (was 30).

## 0.54.0

- `shapes` draws four corner holes the way a person does: `{ cornerCircles: { width, height, center, diameter } }`. A
  construction rectangle carries the two spacings, the circles sit on its corners, one has the diameter and the others are
  Equal to it. Three dimensions in all, each a number, a variable or an expression, and the holes stay centred when a
  spacing changes. Before, this took two circles with four position expressions and a mirror.
- The rectangle is drawn with Onshape's Construction toggle on, instead of being converted edge by edge.
- The design guide uses it for corner holes and for the bosses of the enclosure.

## 0.53.0

- Small rounded corners work: `rectangle({ width: 7.5, height: 6, cornerRadius: 1.5 })`, and `sketchFillet`. Onshape
  previews a sketch fillet at the last radius typed, 20 mm in a fresh page, and opens no radius box while that does not
  fit. When it may not, a helper line is drawn first, rounded with the wanted radius, and undone (`primed`).
- `sketchFillet` rounds every corner given. The preview has a drag handle, and a corner under it was not picked, without a
  sign: such a corner is now pressed just beyond the handle.
- `ok` from a rounded rectangle means that all four corners were read as round, from the lengths of the four sides. Three of
  four came back as `ok: true` before.
- `sketchFillet` is `ok: false` when it cannot tell whether a corner other than the first is round, and says which one.
  Before, that was `ok: true` with `checked: false`.
- When no radius box opens all the same (a larger radius was typed by hand in this page), the reason says so, and the
  same shape drawn again sets the radius first.
- `zoomTo` tries once more when the view did not zoom (`tries: 2`).

## 0.52.0

- Rectangles (also in `shapes`) and slots can be placed by variables, as circles and polygons can since 0.51.0:
  `rectangle({ width: 12, height: 6, center: ['#w / 2 - 10 mm', 0] })`, `slot({ from: ['-#w / 2 + 8 mm', 0], ... })`.
- A rectangle with a variable `width` or `height` keeps its centre when it is not centred on a plane. Its nearer edge
  was held at a fixed distance, so it grew to one side only and the centre moved.
- `slot` works beside other shapes. The press that places it could land on a dimension already in the sketch, which
  selected the dimension: only the centre line was drawn, and the slot was reported as missing its width label. Now
  the slot is looked for, and placed from the other side of the line if it is not there (`tries` says how many times).
  Were it placed twice, that is found and reported too.
- `slot` goes back to the view you had before it reads its ends, so a narrow one is not refused though it is exact, and
  the next shape can be drawn. A dimension label that would be off screen goes on the slot's other side.
- `sketchFillet` and `cornerRadius` work after another tool of the same toolbar group was used (`slot`, `trim`,
  `offset`). The toolbar then hides Sketch fillet, and Onshape's tool search calls it "Fillet".
- `sketchFillet` says why no radius box opened. Known limit: Onshape tries the last radius typed first, 20 mm in a fresh
  page, so rounding the corners of a rectangle with a side under 40 mm fails until a smaller radius was typed once.
- `SKILL.md` no longer says that a sketch size takes a single variable only (expressions work since 0.51.0).

## 0.51.0

- Positions can follow variables: `circle({ diameter: '#hole_d', center: ['#w / 2 - 8 mm', 0] })` keeps a hole 8 mm
  from the edge when the plate grows, where it used to stay behind. This goes for circles (also in `shapes`) and
  polygons.
- Sizes of shapes take expressions, not only one variable: `width: '#inner + 2 * #wall'`. The tool works the
  expression out to know where to draw, and Onshape gets the text. A sum of a length and a plain number is refused
  with what to write (`8 mm`, not `8`).
- `flexTest` tries up to three times to put the variable back. Once, its dialog opened just after the wait for it was
  over, and the model was left at the size tried (it said so). Opening a feature for editing waits longer, too.
- The design guide's enclosure places its bosses by variables, in one short call.

## 0.50.0

- `hole`, `fillet` and `chamfer` sizes can follow a variable: `diameter: '#hole_d'`, `radius: '#thk / 6'`. One change of
  `#hole_d` then turns every M5 hole into M6. Text without a variable is refused, since "5" would be five of
  whatever unit the document uses.
- `hole` picks the part in `scope` when Onshape left Merge scope empty, and says what to do when none was given.

## 0.49.0

- `constrain(name, picks, { mm: true })` and `draw(tool, points, { mm: true })` take points in the sketch plane's mm,
  so a model no longer has to work out screen pixels to constrain a shape the way a person does. `constrain` first
  checks that each point selects a point or a curve: a press on nothing is refused by its coordinates, and `took`
  lists what was selected (`Length:36.966mm`). Without `mm` both work as before.
- The design guide uses mm throughout its hand-constrained examples.

## 0.48.0

- Rounded rectangles are made the way a person makes them: a rectangle, held centred where it is centred, and
  one Sketch fillet on its four corners. That leaves three dimensions, width, height and one radius, instead of a
  distance for every end of every line and arc, and each of the three can be a variable. `rectangle` takes
  `cornerRadius` too.
- `sketchFillet` rounds all its corners in one go, with one radius for the group (Onshape ties the others to the
  first by Equal), and `radius` can be a variable. It checks that no straight edge still reaches a corner.
- A `slot` whose ends mirror each other about a plane is held Symmetric about it, so it stays centred when it is
  resized. `width` can be a variable. Zoomed in, the view goes out for the width label, which was off the screen.
- A `polygon`'s size is its circle's diameter (across flats) where that can be picked, not half of it, and
  `diameter` can be a variable.
- The view cube's corner of the canvas counts as off screen. A press there turns the view: a shape that reached
  it after `zoomTo` lost the zoom and was not drawn. `zoomTo` keeps clear of it.
- With parts in view, a slot no longer takes the area of a part under it for its own, and a corner of a part no
  longer passes for a calibration line that was not undone.
- `cancelSketch` returns false when the sketch is still in the tree. `showAgain` works after Ghost Draft has been
  injected again.

## 0.47.0

- `showOnly('Part 5')` hides the other parts that show, so an edge or face can be picked in a crowded tab, and
  `showAgain()` shows exactly those again. Parts the user hid stay hidden. Before, a part standing in front
  took the press, and a fillet meant for one part got an edge of another.
- `assignMaterial({ part, material })` gives a part a material from Onshape's library by its exact name. Onshape
  shows a mass and a centre of mass only then, and `flexTest` needs the centre to check centring.
- A feature that ends in error is taken back with Undo, and the result says so (`undone: true`). It used to stay
  in the tree as a red leftover.
- The design guide's L-bracket is run live from start to finish: 13 features, volumes as computed.

## 0.46.0

- `flexTest({ name, value, parts, centred, volumes })` tries a design at another size and puts it back. A sketch
  can read `defined`, and the part have the right volume, and still slide off centre when its width changes.
  This sets the variable, checks for errors, volumes and whether each part's centre of mass stayed put along
  the axes it should be centred on, and always restores the variable, also when a check fails. A variable
  worked out from others is refused, since setting it would lose its expression.
- `massProperties` also returns `centre`, the centre of mass `[x, y, z]` in mm, when the part has a material
  (Onshape shows none without).
- On a busy computer, `massProperties` waits up to 3 s for the part to show as selected, and a typed value gets
  2 s longer to show in its field. Both had a fixed, short wait and gave up although nothing was wrong.
- The design guide uses `flexTest` in place of its hand-written snippet.

## 0.45.0

- `zoomTo({ from, to })` zooms the open sketch in on an area given in mm, with the Origin kept in view. A part
  in a tab with others shows at a few px per mm, and an M5 screw hole was refused as "Too small on screen to
  pick: zoom in" with no way to do it.
- Circles mirrored in `shapes` are tied the way a person does it: Equal to the original, and Symmetric about
  the plane. There is no helper line any more, and none of the two dimensions that only said how long it was.
  Beside a part's edge lying on that plane the old way took minutes, and could fail. Other shapes are still
  mirrored about a line.
- `shapes` passes on the reason of the shape that failed.
- The design guide's L-bracket is run live up to its corner fillets, volumes as computed; the guide now says
  to zoom in first and to hide other parts before `draw`.

## 0.44.0

- A rectangle centred on an axis is held there by Symmetric about that plane, not by a distance to one edge.
  Before, a later change of width moved only the far edge: a 60 mm plate at the Origin made 80 mm wide ended
  30 mm on one side and 50 on the other, and its sketch still read defined. Now it stays centred, with two
  dimensions instead of four. This goes for `rectangle` and for rectangles in `shapes`. Rounded rectangles
  (`cornerRadius`) are still placed by distances.
- New `skill/designing-parts.md`: how to design a part the way a person does, for a model with no CAD
  background. A procedure from request to finished part, which constraint or dimension to use when, default
  sizes with sources, checks, and three worked examples. `SKILL.md` points to it first and no longer says to
  give every size a typed dimension.

## 0.43.0

- `loft`, `sweep` and `thicken` take `operation`: New (default), Add, Remove or Intersect. The last three
  need `scope`, the part or parts to work on, picked into Merge scope. The part count must then move as the
  operation should: one more for New, the same for Add and Intersect, the same or more for Remove (a cut can
  split a part).
- `thicken` grows the wall the same way for every operation, and `opposite: true` is always the other way.
  Onshape turns the direction arrow by itself when Remove or Intersect is chosen, so the arrow is now read
  and set after the operation (`setDirection`).
- Typed values are committed when the browser window is not the active one. The browser sends no focus or
  blur event then, and Onshape takes a value on blur, so a typed depth stayed at 25 mm. The missing events
  are now sent.

## 0.42.0

- `sketchFillet({ at: [[u, v], ...], radius })` rounds corners of the open sketch with Onshape's Sketch
  fillet. Each corner is pressed, then Enter opens the canvas value box at the last radius used (typing
  digits does nothing), and the radius is typed: a number in mm or text such as `"#r"`. Each fillet keeps
  the radius as its own dimension. Read live: the corner's point stays where dimensions hang on it, so the
  box is the evidence. It only opens with a corner pressed. Checked: a point is at each corner before, the
  box opened and closed on the radius, and the sketch is not in error.

## 0.41.0

- `polygon({ center, sides, diameter })` draws a regular polygon, fully defined, with Onshape's Inscribed
  polygon. `diameter` is the circle that touches the middle of every edge: across flats for an even number
  of sides. One edge lies flat along the bottom. Read live first: the tool's second press marks the middle
  of an edge, at that distance from the centre, and its construction circle sits inside. Typed digits
  set the number of sides. The centre is placed from the planes, the bottom edge's two corners are made
  Horizontal (pressed on the corners, away from the circle), and the centre's height above the bottom-right
  corner is typed as `diameter / 2`. Afterwards the centre and that corner must read back exactly and the
  sketch must be fully defined.

## 0.40.1

- `dimension()` now really removes a dimension whose value over-defines the sketch. Placing a dimension and
  typing its value are two undo steps in Onshape. It used to undo once, which took back only the value and
  left the dimension at its measured value; now it undoes both.

## 0.40.0

- `slot({ from, to, width })` draws a straight slot, fully defined, with Onshape's Slot tool. `from` and `to`
  are the centres of its round ends in the plane's mm. A centre line is drawn and the slot placed round it.
  Onshape always draws it 20 mm wide, with its own width dimension, so the drawn width is worked out from
  the line's length and the slot's area. The line then gets its length, the `from` end its place from the
  planes, and its direction (Horizontal, Vertical, or the `to` end placed across). Last, the width
  dimension is found above the `to` end and typed, after its value is checked. Afterwards both ends must
  read back exactly, the sketch must be fully defined, and the area must match where it can be read.
- A slot that fails after drawing returns `sketchModified: true` and says so in its reason: what was drawn stays
  in the sketch (nothing is undone blindly), so cancel the sketch before trying again.
- `dimension({ kind: 'radius' | 'diameter', angle: [...] })` takes a list of angles, tried in turn.

## 0.39.0

- `offset({ circle: { center, diameter }, side: 'out' | 'in', distance })` and `offset({ lines, side, distance })`
  offset sketch curves with Onshape's Offset tool. The curves are pressed, then the pointer rests on the
  chosen side. The preview curve is pressed away from its distance label, which sits on the pointer's ray,
  and the distance is typed in the box Onshape opens. Afterwards a curve must be where the offset belongs
  (read live: a Ø10 circle offset 3 mm out read `Diameter:16.000mm`). Lines are offset together toward
  `side`, a point on that side of the first line.
- The offset's box can take seconds to open on a busy machine, so the wait is longer, and Enter is pressed
  once if it has not opened.

## 0.38.0

- `trim({ at: [[u, v], ...] })` trims the open sketch with Onshape's Trim tool. Each point, in the plane's mm,
  is on the piece of curve to remove, and Onshape cuts it back to the nearest crossings. Before each trim a
  curve must be under the point; after it, none may be left (a press there may now read the region's area
  instead). Overlapping shapes become one outline this way: two Ø20 circles trimmed at their inner arcs
  read as one 538.859 mm² region.
- Onshape's Trim acts on the piece highlighted by a hover, so the pointer moves in and rests before the press,
  and the press sends only the button (`press(el, { hovered: true })`). A press that brought its own move
  events with the button down trimmed nothing.

## 0.37.0

- `dimension({ kind, ... })` adds a dimension between sketch entities in the open sketch, at points given in
  the plane's mm: `horizontal`, `vertical` or `aligned` between two points (`from`, `to`), `parallel`
  between two parallel lines and `angle` between two lines (`lines: [[[u, v], [u, v]], [[u, v], [u, v]]]`),
  and `diameter` or `radius` of a circle or arc (`center`, `size`). Ghost Draft works out what Onshape should
  measure from the picks, and types the value only when Onshape's measured value agrees (within 3 %). A press
  that took other geometry is undone, not typed over (seen live: an angle that came back as a 32 mm length).
  A value that over-defines the sketch is undone too. The result gives `label`, where the dimension's text
  went, in mm.
- `editDimension({ sketch, view, label, value, from })` changes one dimension of an existing sketch: it opens
  the sketch, looks through its plane's named view, double-presses the text at `label`, types the value and
  closes the sketch. No feature is added. `from` makes it refuse when the dimension there shows another value.
- Constraint icons are hidden while dimensioning, as for shapes: on a small rectangle they covered the corners
  and caught the presses. The view is measured once per open sketch and reused. A calibration line whose end
  lands on drawn geometry now tries the next spot instead of failing.

## 0.36.1

- Every feature action that reports `ok: false` after its feature was made now says why in `reason`: the
  Features count rose by other than one, the new feature is not the expected kind, it has an error or a
  warning, a dialog stayed open, or the part count did not change as the operation should. A dialog still
  closing when the result is read is given 2 s first. (Seen live in 0.36.0: an extrude made two parts
  without an error and reported `ok: false` with no reason.)

## 0.36.0

- Sketch sizes from variables. `rectangle`, `circle` and `shapes` take a length variable for a width,
  height or diameter: `{ circle: { diameter: '#hole_d', center: [0, 0] } }`. Ghost Draft reads the
  variable's value from its row to draw and check the shape, and types `#hole_d` into the dimension, so
  the sketch follows the variable: `setVariable` then resizes every shape driven by it with no new
  feature. Circles are made Equal only when they are typed the same way (the same number or the same
  variable). A size that starts with # but is an expression, or names no length variable, is refused
  before anything is drawn; `cornerRadius` with a variable is refused for now.
- A feature budget: `budget(30)` allows 30 more features from now, counted on the Features (n) heading.
  Every action that makes a feature (sketch, plane, variable, any feature) is refused with
  `overBudget: true` once the budget is used, before it touches the page; reading and measuring are never
  held back. `budget()` reads what is left and `budget(null)` removes it. A simple part should not need a
  tree of hundreds: combine shapes into one sketch, edges into one fillet, repeats into a pattern, sizes
  into variables.

## 0.35.0

- Sketches in crowded Part Studios. Rectangles and circles are drawn with Shift held, which turns off
  Onshape's inferencing: an edge drawn 1 mm from a plane's line no longer snaps onto it and comes out the
  wrong size (seen live: an 8 mm side became 7.03 mm). The calibration line is drawn the same way, so an
  end can no longer snap to a hole's centre.
- The first rectangle, circle or profile drawn in a sketch hides every part with the eye on the "Parts (n)"
  heading, so presses for dimensions land on the sketch, not on a part's edge under it (seen live: a side
  lying on a part's edge never opened its value box). `closeSketch` shows them again and reports
  `partsShown`; a cancelled sketch gets them back from Onshape. Nothing is hidden when the user has hidden
  a part already, so their view is left as it was.
- `hideParts()` and `restoreParts()` do the same by hand. A hide is recorded as soon as the eye is pressed,
  so a page slower than the wait still gets its parts back; parts left partly hidden are shown in two
  presses (the eye reads "Hide all parts" until all are hidden).

## 0.34.0

- `hole` takes `counterbore: { diameter, depth }` or `countersink: { diameter, angle }`. Every size is typed,
  and typed again when Onshape replaces it with its own default a moment later (seen live: 8 mm read back
  as 101.6 mm). The sizes are checked once more just before OK.
- Angles shown as "82 degree" or "90 degrees" are read as angles.

## 0.33.0

- `variable({ name, value, type })` makes an Onshape variable, `#name = value`. The type is 'Length' (mm,
  the default), 'Angle' (deg) or 'Number'; text is typed as it is. Any feature can use it as a text value:
  `extrude({ ..., depth: '#plate_t' })`.
- `setVariable({ name, value, type })` gives an existing variable a new value through Edit. It is ok when
  the row then reads the new value and no feature has picked up an error in the regeneration that follows,
  so a model driven by the variable can be resized in one call. A number must show in the row as typed;
  an expression is checked by the dialog's read-back, since the row shows it worked out ("#t = 6 mm").
- `rowLabel`, `revealRow` and `editFeature` take a test of a row's name as well as its exact name.
- Every action reads its starting part count with the parts list scrolled to its top. A part revealed
  further down the list used to leave `partsBefore` unknown, and the next action reported failure after
  doing its work.

## 0.32.0

- `surfaceExtrude({ sketch, depth })`: an open surface from a sketch's curves, extruded Blind. Surface and
  New are chosen every time; the part count must not change and the "Surfaces (n)" count must rise by one.
- `thicken({ surfaces, thickness, opposite })`: surfaces from the Surfaces group (opened if collapsed) made
  into one new part, Thickness 1 typed, Thickness 2 set to 0 and Mid plane required off.
- `extrude` and `revolve` choose Solid when the dialog offers it. Onshape opens Extrude on the body type
  used last, so after any surface extrude (by hand too) a plain `extrude` used to make a surface.
- The reader no longer lists the "Surfaces (n)" heading or surface rows as parts, and reports
  `surfaceCount` (null when the heading is not in the page: the list is virtualized).
- The parts list is its own scroll pane: `revealRow` now steps through it as well as the feature list,
  `settle` scrolls it back to the top before reading the part count, and `massProperties` accepts a part
  revealed far down a long list with the "Parts (n)" heading out of the page.

## 0.31.0

- `loft({ profiles: ['Sketch 17', 'Sketch 18'] })` and `sweep({ profiles: 'Sketch 20', path: 'Sketch 19' })`:
  Onshape's Loft and Sweep as a Solid, New part. The profiles and the path are rows of the feature list.
  Solid and New are chosen every time, every field is read back before OK, and exactly one part must be
  added. Add, Remove and Intersect are refused until their scope is read live.
- A sketch row that lands as "Faces of Sketch 17" (a profile) or "Edges of Sketch 19" (a path) counts as
  that sketch when rows are checked.

## 0.30.0

- `hole({ points: { view, at: [[u, v], ...] }, diameter, end, depth, scope, opposite })`: Onshape's Hole,
  simple and metric. Each point is a sketch point or a circle's centre in a shown sketch, pressed in a
  named view at its position in that view's plane mm, and must read "Vertex of …". Metric and Simple are
  chosen every time (Onshape opens on the last ones used, Inch at first). `end` is `'Through all'`
  (default) or `'Blind'` with `depth`. Onshape fills Merge scope with the part under the points; it must
  not stay empty, and `scope`, when given, must match it. The points are read back before OK and the part
  count must not change.
- `settle` takes a test of the new feature as well as a name prefix: Onshape names a hole after its
  settings ("Ø 5 mm THRU"), so a hole is found by its type.

## 0.29.0

- `draft({ faces: { view, at: [[u, v], ...] }, neutral, angle, opposite })`: Onshape's Draft in Neutral
  plane mode. Each face is pressed in a named view at a point in that view's plane mm and must read
  "Face of …"; side faces are seen edge-on from above, so they are picked from Front or Right. `neutral`
  is a plane's row in the feature list (`'Top'` by default). The angle is typed every time, since Onshape
  keeps the last one used. `opposite: true` presses Opposite direction, and the press must change the
  control's icon. The picks are read back before OK and the part count must not change.
- `flipDirection()` knows the Draft dialog's Opposite direction icon and returns the icon before and
  after the press.
- A viewport press that picks nothing now says "nothing was picked" instead of an empty list.

## 0.28.0

- `linearPattern({ of, type, direction: { view, at: [u, v] }, distance, count, opposite })` and
  `circularPattern({ of, type, axis: { view, at: [u, v] }, count, angle })`: Onshape's Linear and
  Circular pattern features. `of` is the parts (`type: 'part'`, the default) or features
  (`type: 'feature'`) to repeat, picked from the lists; the direction or axis is an edge picked at a point
  in a named view's plane mm, as `fillet` takes edges, and must read "Edge of …" (a straight edge for a
  direction; a circular edge's axis for a circular pattern). `count` includes the original; `angle`
  defaults to 360 and is shared out evenly. The picks are read back before OK, and a part pattern must add
  `(count − 1)` parts for each part patterned while a feature pattern must leave the part count alone.
  Circular pattern opens through Onshape's tool search where the toolbar has no room for it.
- Every action refuses to start while Onshape shows "Your Onshape session has timed out", returning
  `sessionTimedOut: true`, instead of failing later with a misleading message.
- The view calibration tries two more spots when a calibration line end snaps to drawn geometry (seen
  live: a hole's centre under the first spot made the view read as not straight on).

## 0.27.0

- `fillet({ edges: { view, at: [[u, v], ...] }, radius })` puts several edges into one Fillet feature,
  each picked at a point on it in a named view, in that view's plane mm (one calibration, as
  `sketchOnFace`). Every press must add exactly one "Edge of …" entry, so a press on a face, a vertex or
  an edge already picked fails and the dialog is cancelled; the edges are read back again before OK and
  the part count must not change. `edgesAt` (viewport px, unchecked) still works.
- `chamfer({ edges, distance })`: an equal-distance chamfer on edges picked the same way. The Chamfer
  type is set every time, since Onshape keeps the last one used.

## 0.26.0

- `extrude` takes `regions: { view, at: [[u, v], ...] }`: only the sketch regions under those points
  are extruded, pressed into the dialog's profile field the way a user picks them, instead of the whole
  sketch. Points are in the view's plane mm, measured with the same calibration as `sketchOnFace` (one
  calibration when `end: 'Up to face'` is used too, which must then be in the same view). Each press
  must add one "Face of <sketch>" entry, so a press that lands on a part's face, outside the sketch or
  on a region already picked fails and the dialog is cancelled; the profile is read back before OK.

## 0.25.0

- `shapes` takes `construction: true` on a rectangle, circle or profile: the shape is drawn, sized and
  placed as usual, then each of its entities is pressed alone and switched with Onshape's sketch
  Construction toggle. Construction geometry keeps its dimensions, so the sketch stays fully defined,
  and makes no region, so a feature from the sketch ignores it: a layout box or a pitch circle.
  Each entity is pressed again afterwards and read back as construction from the toggle's state, and
  the toggle is left off so later shapes are not drawn as construction. A mirror or pattern of a
  construction shape is refused. A shape that cannot be converted whole is switched back to ordinary
  geometry, and the toggle is pressed off only with nothing selected.

## 0.24.0

- `shapes` takes `{ pattern: { of: [indexes], count, spacing, along: 'u' | 'v' } }`: earlier shapes
  repeated with Onshape's sketch Linear pattern, `count` instances in all (the originals included),
  `spacing` mm apart along the plane's u or v axis (negative for the other way). The copies stay tied
  to the originals by the pattern's own count and spacing, so the sketch stays fully defined without a
  dimension per copy. Every copy's corners, centres, sides and diameters are read back, and nothing
  may sit one spacing past the last copy. A pattern that fails before it is committed is cancelled;
  one that does not read back is undone and tried once more. The shapes are selected before the tool
  is switched on, and a label press that opens no value box is tried once more after a pause; a
  missed press that commits Onshape's default pattern is found and undone. Read-back probes that
  already hit a sketch point before the pattern (an earlier shape's corner) are left out.
- Presses are placed from the canvas centre read at the moment of each press, and model points are
  scaled with the canvas height, so a bar that Chrome shows or hides above the page mid-run (the page
  height changing by 40 px) no longer moves presses off the model.
- A pattern is refused up front when its copies would overlap one another or land on geometry already
  drawn (including mirrored copies), and a mirror is refused when its copy would land on a pattern copy.

## 0.23.0

- `shapes` takes `{ mirror: { of: [indexes], about: 'u' | 'v' } }`: earlier shapes copied across the
  plane's axis with Onshape's sketch Mirror tool. The mirror line is a construction line drawn on the
  axis, made Coincident with the default plane there and its ends placed, so the sketch stays fully
  defined. Every copy's corners, centres and diameters are read back at their reflected places.
- Typed values wait for Onshape's value box to settle: it can open with a rounded value and be
  replaced a moment later, and a value typed into the first box was lost.
- A placement read-back is retried for up to two seconds, and a rectangle's opposite corner is read
  back too: a side whose typed value did not land had passed before.
- A placement tries the plane's line at more points (a part lying along it takes the press), drops a
  plane left selected from an earlier press, and undoes a dimension Onshape kept after an undo of its
  value.
- A failed shape in `shapes` returns its read-backs as `detail`.
- From the Loopy review: the mirror line is made construction as soon as it is picked, a line that
  cannot be picked is undone, and Mirror never runs while the line is off the axis or an end is not
  placed. A mirror that names a shape twice, or mirrors a shape the same way again, is refused up
  front. A value box that never settles is not typed into; its dimension is undone. A placement never
  dimensions while a plane row stays selected. A dimension kept after an undo is found by a double
  click on its label (which opens its value box) and undone, instead of by the sketch's state.
- Second review round: a mirror whose copies do not all read back is undone copy by copy; a mirror
  whose copy would land on geometry already drawn is refused up front; a value box that closes by
  itself undoes nothing, and one that never settles is reported as such, not as a missed press.
- Third review round: the mirror line is really made construction (the toggle's own press could
  deselect it; seen live) and a line inferred onto the axis is accepted from its read-back ends. Every
  copied side is read back, not just the corners, and a missed side or circle is pressed again before
  the mirror is undone. The line spans each circle's full extent. A sketch whose state cannot be read
  keeps good copies. A copy landing on an earlier copy, or a side along a drawn side, is refused. A
  dimension already labelled where a placement's label goes is never undone in its place. A placement
  reports a value box that never settled.

## 0.22.0

- `shapes([...])` draws several rectangles, circles and profiles into the open sketch with the view
  measured once, so a part's outline and its holes are one sketch for one feature. A circle the same
  size as an earlier one is made Equal to it rather than given its own diameter. A rectangle with
  `cornerRadius` is drawn as a profile of lines and quarter-round tangent arcs.
- Every placed circle's diameter is read back from Onshape's selection readout. An Equal that leaves
  the wrong size is undone and the diameter typed instead.
- `roundedRectangle()` gives that profile for `planProfile` to check.

## 0.21.0

- `extrude` takes `end`: Blind (the default), Through all, Up to next, Up to part (`upTo: 'Part 3'`)
  and Up to face (`upTo: { view, at }`, the face pressed in a named view measured before the dialog
  opens), and `symmetric: true` for Blind and Through all. Option sets that do not fit together are
  refused before anything is pressed.
- A placement that fails while the page has no keyboard focus says so: typed values do not land then.

## 0.20.0

- `sketchOnFace({ view, at })` starts a sketch on a part's flat face, picked by pressing it from a
  named view at a point given in mm. The view is calibrated first in a cancelled sketch. A press that
  gives a plane instead of a face, or a face not parallel to the view, is refused. It returns the face's
  height.
- `offsetPlane({ name, from, offset, flip })` makes a named plane parallel to a default plane and
  reads its position back from a throwaway sketch. `flip` presses the dialog's Opposite direction
  arrow: Flip normal does not move the plane.
- `newSketch(plane, { view })` looks at a named plane through its parallel default plane's view.
- `cancelSketch(count)` waits for a cancelled sketch to leave the feature count, which Onshape keeps
  counting for a moment and which made the next feature check start one too high.
- `revealRow` tries a second, slower pass over the feature list when a busy page renders late.

## 0.19.0

- `profile({ points, close })` draws a closed chain of lines and tangent arcs at mm points in the open
  sketch and fully defines it: Horizontal and Vertical on level and upright lines, a dimension from a
  default plane for every other freedom, and any dimension Onshape finds redundant undone. ok only
  when the sketch is defined and every corner reads back exactly.
- `planProfile()` works a profile out without drawing it: arc centres and radii, the enclosed area,
  or why it cannot be drawn.
- Reading a sketch point deselects with Escape rather than a second press, which could be taken as a
  double press, and nudges the press a few px when a constraint icon sits on the point.

## 0.18.0

- `rectangle` and `circle` take `center: [u, v]` in mm and are placed anywhere by dimensions from the
  default planes, fully defined and read back from Onshape. This replaces pinning shapes to the
  Origin.
- `sketchFrame()` measures the open sketch's view (Origin on screen, px per mm) from a throwaway line
  that is read back and undone.
- `mateConnector()` makes a named mate connector at typed offsets, for mating by name.
- Dialog numbers are committed by leaving the field, not with Enter, which could commit the whole
  dialog early. Number labels that show their value ("X translation: 0 mm") are found by name.
- Lengths are read in the document's own unit, and an inch document no longer breaks rectangle sizes.
- Selection checks accept Onshape relabelling a pick ("Origin" to "Vertex of Origin"). Renaming a part
  is recognised.

## 0.17.3

Fixes from a review and a live run of the 0.4.1–0.17.2 stack (2026-12-17, Part Studio "Ghost Draft").

- Count a feature folder once and never the rows shown inside it, as Onshape's "Features (n)" does.
  Before, an open folder made every tree look incomplete, so plans refused to run.
- `circle` with `anchor: 'origin'` reports failure unless the sketch ends fully defined, as `rectangle`
  already did. `constrain` also treats Onshape's "A constraint must involve something from the sketch"
  notice as a refusal.
- A failed plan cancels the dialog it opened itself (`cancelled` in the report), never one that was
  open before it started.
- A plan's bore is judged by the volume it removed, so a missing small bore no longer passes.
- Sphere volume comparisons allow one part per million for Onshape's own reading error.
- A plain number typed into a dialog matches the number Onshape shows in the document's unit.
- `revolve` waits for Onshape's dialog defaults before choosing an operation, as `extrude` does.
- A reader-only bundle no longer throws on load.

## 0.17.2

- Count rendered feature rows in one pass, stop at the parts heading for completeness checks and scan suppression flags without building descendant lists.

## 0.17.1

- Catch rotated semicircles that cross a viewport boundary between visible picks. Report minimum edge clearance for both projected profiles and support optional reserved margins in CSS pixels.

## 0.17.0

- Add the read-only review_sphere MCP tool to check cumulative measurements, flag missing or misplaced grooves and return the first unresolved stage.

## 0.16.2

- Stop modelling input if the original tab changes or disappears. Avoid cancelling a replacement dialog or recording a snapshot from the wrong tab.

## 0.16.1

- Read the tree once per plan checkpoint, index rows by name and check for missing rows after renaming and measurement.

## 0.16.0

- Add the plan_sphere MCP tool and a runnable offline example with separate front and tangent calibrations.

## 0.15.0

- Compare rounded sphere volume readings at each stage and flag ambiguous or inconsistent cut counts.

## 0.14.0

- Plan a constrained star and annular groove and compare ordered vertices, closure, sketch state and ring geometry.

## 0.13.0

- Check revolve sketch selection and axis picks. Support an optional exact axis label and explicit New operation with a single-part count check.

## 0.12.3

- Validate generic viewport picks, optionally check the expected entry name, and recheck selection lists before confirmation.

## 0.12.2

- Refuse ambiguous parameter labels and options. Only resolve a missing choice label against one unlabelled group.

## 0.12.1

- Protect open feature dialogs and refuse overlapping standalone actions or bundle replacement while one is running.

## 0.12.0

- Inspect dialog choices and duplicate labels without clicking. Keep pre-cancel diagnostics and report failed cleanup.

## 0.11.3

- Stop before confirming an extrusion when the selected sketch, profile, operation or requested scope no longer matches.

## 0.11.2

- Check the selected part before and during measurement. Refuse stale panels and ambiguous volume readings.

## 0.11.1

- Stop before a new feature, edit, sketch or mass measurement when a previous selection cannot be cleared.

## 0.11.0

- Calculate volume intervals after the first star and ring engraving and after the complete circular pattern.

## 0.10.0

- Plan a constrained sphere profile and compare observed endpoints, arc midpoint, sketch state and optional volume.

## 0.9.1

- Check committed numeric dialog values with units and recheck extrusion depth and generic numbers before OK.

## 0.9.0

- Project plane coordinates into viewport offsets with independent reference checks in the bundle and MCP.

## 0.8.0

- Recover in-page plan reports by run ID and reject duplicate submissions during the current injection.

## 0.7.3

- Read choices, lists and checkboxes back after filling and again before feature confirmation.

## 0.7.2

- Refuse ambiguous rendered rows, missing selection focus and unexpected final dialog picks.

## 0.7.1

- Detect obviously incomplete virtualized trees before walking the rows.

## 0.7.0

- Expose preview_plan and sphere_pattern as local read-only MCP tools over stdio.

## 0.6.0

- Calculate star and ring engravings on a sphere, including clearance checks and volume bounds. Planning only.

## 0.5.0

- Preview and run named block, cylinder and tube plans with sketch, tab and volume checks. Unverified live.

## 0.4.2

- Stop waiting for a new feature after dialog rejection. Require readable counts for part comparisons.

## 0.4.1

- Scan the tree once per snapshot. Check completeness without parsing icons or counting folders as features.

## 0.4.0

- Tools a narrow window folds off the toolbar open through Onshape's "Search tools" box (`activate`).
- `rectangle` predicts how the first dimension scales the sketch, so the height and anchor picks land.
- `chooseOption` checks the option stayed chosen (Onshape's own default could overwrite an early press).
- `constrain` reports `ok: false` when Onshape refuses the picks ("could not be used").
- Drop-down fields are found by their `data-display-tooltip` name in `describeDialog` and `fill`.
- Verified live: spline, `draw`, `dimensionAt`, Midpoint, Symmetric, Curvature, Normal, extrude Add and
  Intersect, boolean intersect, open shell, drop-down fields.

## 0.3.0

- Any feature without its own action: `describeDialog()` reads an open dialog's fields, `feature(tool, fields)`
  fills and confirms it, `editFeature` / `fill` / `finishEdit` change an existing feature. `draw` and
  `dimensionAt` for any sketch tool.
- Review fixes: `settle` finds new features by the feature count, not by diffing rendered rows; notices are
  compared against a mark taken before the dialog opened; `closeSketch` and `sketchState` work by the open
  sketch's name; view keys go to the page, not a focused input; `renameFeature` never types into the filter box.

- Modelling actions (`src/actions.js`), driving Onshape's own UI with synthetic events: `newSketch`,
  `rectangle`, `circle`, `line`, `arc`, `spline`, `closeSketch`, `extrude` (New / Add / Remove / Intersect,
  merge scope, direction flip), `revolve`, `fillet`, `shell`, `split`, `boolean`, `mirror`,
  `renameFeature`, `massProperties`, `createPartStudio`, `renameTab`.
- Sketch constraints: `constrain(name, picks)` for the toolbar's constraint tools, undoing any constraint
  that leaves the sketch unsolvable; `sketchState()` reports `defined`, `underdefined` or the error;
  `anchor: 'origin'` on rectangles and circles for fully defined sketches.
- Every action re-reads the feature list and part count and returns `ok` only when exactly the expected
  feature appeared without an error.
- Reader: feature type and states from the row icons, real error rows and Onshape's message.
- `revealRow` scrolls the virtualized feature list to find a row.
- Guide for agents in `skill/SKILL.md`; live results in docs/verification.md.

## 0.2.0

- Page reader (`src/reader.js`): lists tabs, features (default vs user, hidden, problem flags), parts,
  feature and part counts, and toolbar tools with their shortcuts, all by reading the page.
- `snapshot()` for before/after comparisons; `complete: false` when Onshape has not rendered every feature row.
- `npm run bundle` builds `dist/ghostdraft.inject.js`, one script an agent pastes into the Onshape tab.
- Verified live on Onshape 1.224.1000707 (see docs/verification.md); error flags are not verified yet.

## 0.1.0

- Repository set up: license (GPL-3.0), contribution rules for people and agents, CI, issue and PR templates.
