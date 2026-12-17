# Project model coordinates into viewport picks

Use the read-only MCP tool **project_picks** or the bundled **GhostDraft.projectPicks**.
This calculates offsets. It never opens a sketch, modifies the model or clicks the canvas.
Only synthetic geometry has been tested.

Use a flat sketch viewed straight on. Choose local X and Y axes with positive Y up.
For each known point, pair its millimeter coordinates with the observed CSS pixel offsets
from the canvas center, positive Y down. Use the canvas size, excluding toolbars and panels.
Do not mix screenshot device pixels and CSS pixels. Measure all references in the same view.

~~~js
const input = {
  viewport: [600, 400],
  references: [
    { mm: [0, 0], px: [-25, 12] },
    { mm: [20, 0], px: [175, 12] },
    { mm: [0, 10], px: [-25, -88] }
  ],
  targets: [[1, 2], [0, 0]]
};
GhostDraft.projectPicks(input);
// { pxPerMm: 10, maxErrorPx: 0, picks: [[-15, -8], [-25, 12]] }
~~~

The first two references determine the translation, uniform scale and rotation. Place them
at least 50 CSS pixels apart. At least one other point must lie 25 pixels or more off that
line. All independent checks must agree within 1.5 pixels. These are conservative starting
thresholds, without live calibration. The whole request fails if any target falls on or
outside a viewport boundary. Choose references surrounding the working area to reduce
extrapolation. A small residual measures agreement at those points only.

For a star from spherePattern, set targets to the returned engraving.star in a normal view
of its tangent plane. The local origin must be the center of the pocket. Do not apply this
planar mapping to a curved surface or an oblique view. Recalibrate after any camera, layout,
zoom, sketch or plane change. Check for obstructing dialogs before using picks. Geometry
still needs typed dimensions, constraints, naming and verification after drawing.

## Reserve space around the edge

Supply an optional nonnegative marginPx on project_picks or either plan_sphere
view. For example, marginPx of 12 requires every target to be more than 12 CSS
pixels from each edge. References can be inside the margin if still on screen.
The default is zero. For individual point projections only the points are checked.

For plan_sphere, clearancePx on each projection gives the minimum distance from
the whole projected profile to the nearest viewport edge before subtracting
the margin. The front view checks arc extrema between picks even at an angle.
The tangent view checks the entire outer groove. These checks assume a uniform
scale and a normal view. They cannot detect floating dialogs or camera drift.
