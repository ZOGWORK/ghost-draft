# Check a star and ring engraving by stage

The sphere_pattern MCP tool and GhostDraft.spherePattern both return volumeMm3.
This is an offline geometric prediction for a flat-bottom cut normal to a tangent
plane, with the star interior and surrounding annulus removed. It assumes an
otherwise solid sphere and identical, nonoverlapping cuts. No live cut has been verified.

For a 25 mm radius sphere with eight copies, 1 mm depth, ring radii 5 and 6 mm,
and a five-point star with inner and outer radii 2 and 4 mm, the predictions are

| Field | What to measure | Predicted cubic millimeters |
| --- | --- | ---: |
| blank | Sphere before cutting | 65449.84695 |
| ringRemoved | Ring contribution to a single cut | 13.21078 |
| removedPerCut | Combined star and ring loss per copy | 34.6418348 to 34.6418413 |
| afterSeed | Part after the first cut | 65415.2051084 to 65415.2051149 |
| remaining | Part after all eight cuts, including the seed | 65172.7122194 to 65172.7122707 |

The returned intervals are in ascending order. Compare the same part before and after
each step. Check units and allow for rounding of the displayed measurements. A number
shown to two decimals has a rounding uncertainty of up to 0.005 cubic millimeters
when rounded to nearest. The calculation intervals do not include CAD kernel error,
screen rounding or manufacturing tolerances. Inspect discrepancies before continuing.
A correct volume alone cannot distinguish an incorrectly rotated pattern.

## Calculation

Integrating the spherical height over an annulus gives the ring removal. The star
splits into congruent triangles from the center to each edge. Integrate along radial
slices analytically, then bound the concave average height along one edge using
256 trapezoids and midpoints. Subtract the larger removal first to form the lower
bound on remaining material. A small floating-point allowance protects subtraction
from the blank. The calculation refuses cuts too small to separate the stages.

The tests compare against independent numerical integration in polar coordinates,
check cubic scaling and distinguish the example from a seven-copy pattern.
