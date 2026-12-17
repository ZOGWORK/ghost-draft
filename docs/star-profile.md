# Plan a constrained star and groove

Use the read-only star_profile MCP tool or the bundled starProfile function. Neither
applies constraints or changes the document. The proposed construction is unverified live.

~~~js
const design = { name: 'Badge', points: 5, starOuter: 4, starInner: 2, ringInner: 5, ringOuter: 6 };
const plan = GhostDraft.starProfile(design);
~~~

All four input sizes are radii in millimeters. The returned circle dimensions are
diameters for the sketch tool. The example fits the [sphere example](engraving-volumes.md).
For other sizes check clearance and depth with sphere_pattern first.

1. On the tangent plane, identify and constrain the pocket center to its intended
   reference. Use this point as local [0, 0]. Align local up with the polar axis.
   Use a straight-on view and [calibrated coordinates](calibration.md).
2. Make the two smaller circles construction geometry for valleys and tips. Make
   the two groove boundaries ordinary circles. Constrain every center to the pocket
   center and enter the four driving diameters. Check for automatic constraints first.
3. Draw each construction spoke from the pocket center to its indicated guide.
   Constrain the first spoke vertical, pointing up. Set each following spoke at
   180 divided by the tip count in degrees clockwise from the preceding spoke.
   The example uses nine 36-degree angles after the first spoke. Leave the closing
   angle implied to avoid a redundant constraint.
4. Connect the spoke ends using the zero-based edge pairs. Each endpoint must be
   coincident with its indicated spoke end. The final edge returns to vertex zero.
   The vertices array repeats that point for drawing a closed path. Do not add a
   zero-length edge or a second closing constraint.
5. Check that the sketch is fully defined and the construction geometry cannot
   create extra regions. Rename it using names.sketch. For the cut select only
   the star interior and the annulus, leaving the intervening material in place.
   Verify the seed cut before applying a circular feature pattern.

## Check measured geometry

Supply an optional observed object with state, vertices and rings. Measure the
perimeter in order, including both ends of the closing edge. Each ring is an object
with center as a local coordinate pair and radius in millimeters. Use actual measured
values, never the planned vertices as observations.

The comparison accepts any starting corner, either traversal direction and either ring
order. It checks the specified orientation and location without moving the observations.
Tolerance is capped at 0.002 mm and reduced for narrow gaps or shallow valleys.
A missing comparison means no evidence was supplied. A geometric match cannot prove
that the intended constraints exist, that a segment is straight or that the correct
regions were selected. Check those independently.
