# Plan: make Ghost Draft model like a CAD user, then build the push car

Status: 2026-12-17. The first push-car attempt was stopped. It built parts from separate blocks,
moved them with Transform, joined them with Boolean and used one fillet per edge. That is not
how parts are modelled, and the result did not look like a car. This plan replaces it.

## How the car should be modelled

The way a skilled Onshape user would do it:

- **Shell**: one side-silhouette sketch on the Right plane (hood, windscreen, roof, rear), made of
  lines and tangent arcs, dimensioned to the origin. Extrude it symmetric to the car's width.
  Then a top-view sketch cuts the plan shape (Remove). Wheel arches are one sketch of two circles
  dimensioned to the axle positions, cut through all. Windows and lights are sketched on the
  shell's own faces. One fillet feature carries every edge of the same radius, then a Shell
  feature opens the bottom.
- **Chassis**: one sketch for the plate outline with bearing blocks, extruded. Then one sketch on
  the side face with both axle holes, constrained to each other and to the origin, cut through all.
- **Wheel**: one revolve of a half profile (tyre, rim, hub recess) about the axle line.
- **Axle**: one circle, extruded symmetric.
- **Assembly**: named mate connectors in each Part Studio, then revolute and fastened mates.

## What Ghost Draft needs for that

In build order. Each item is verified live before the next one starts.

1. **Done in 0.18.0.** **Place sketch geometry by dimensions, not only at the origin.** Horizontal and vertical
   dimensions from a sketch point to the Origin or to other sketch geometry, so a shape can sit
   anywhere and still be fully defined.
2. **Done in 0.19.0.** **Profiles.** A connected chain of lines and tangent arcs, closed, with its corners constrained
   to one another: the car's silhouette. Read back that the sketch is fully defined and that it
   makes one region.
3. **Done in 0.20.0.** **Sketch on a face** of the part, and on named offset planes.
4. **Done in 0.21.0.** **Extrude end types and targets.** Symmetric, Through all, and Up to face. Add or Remove into a
   named part's merge scope.
5. **Done in 0.26.0.** `shapes`: an outline and its holes in one sketch, Equal holes, rounded corners (0.22.0); sketch mirror (0.23.0); linear pattern (0.24.0); construction geometry (0.25.0); an extrude of chosen regions (0.26.0). **Complex sketches, few features** (asked for 2026-12-17). Several closed shapes in one sketch
   (an outline with its holes, a row of slots) so one feature makes them all; construction lines,
   sketch mirror and sketch fillets; and an extrude that picks several regions of one sketch. Parts
   are recreated with as few features as the shape allows.
6. **Done in 0.27.0** (`fillet` and `chamfer` with `edges`). **One fillet for many edges.** Several edge picks into one Fillet feature, with picks
   calculated from model mm through a calibration read from the page (known sketch points), not
   guessed from screenshots. Each pick is checked by its selection label before OK.
7. **Assembly.** Insert parts, then mate by connector name, then read back the mates and their
   error state.

Then the car: a `buildCar()` plan that uses only the features above.

## Kept from the stopped attempt

These are fixes found live that hold regardless of approach:

- Lengths read in the document's unit. An inch document broke the rectangle's scaling.
- Dialog numbers are committed by leaving the field. Enter can commit a whole dialog early.
- Number labels that carry their value ("X translation: 0 mm") are found by name.
- Selection entries Onshape relabels ("Vertex of Origin") still match.
- Renaming a part is recognised.
- `mateConnector` places named connectors by typed offsets. It is needed for the assembly.
