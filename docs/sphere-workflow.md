# Plan a patterned sphere in one MCP call

The read-only plan_sphere tool prepares a construction plan. It does not execute a build.
The geometry example is a 50 mm diameter sphere with eight five-point star pockets
around the equator and a circular groove surrounding each star.

## Run the offline example

After npm ci, run the following from the repository. The client starts scripts/mcp.js
over stdio, requests one plan, prints JSON and closes the server. No browser is needed.

~~~sh
npm run --silent example:sphere
~~~

The example includes two synthetic camera calibrations to demonstrate the output.
Do not reuse these coordinates in Onshape. For a geometry-only request, omit the views.

~~~json
{
  "name": "Globe",
  "radius": 25,
  "count": 8,
  "depth": 1,
  "ringOuter": 6,
  "ringInner": 5,
  "starOuter": 4,
  "starInner": 2,
  "points": 5
}
~~~

Use this object as the arguments for plan_sphere. All dimensions are millimeters.
Optional frontView and tangentView each take a viewport and independent references
as described in [calibration](calibration.md). Supply only the views measured in the
current document. The projections object remains empty when no views are supplied.
Set marginPx on either view to reserve edge space. Check clearancePx for the
projected semicircle and outer groove before using picks.
Only preview_plan creates input for runPlan. This sphere workflow requires separate
browser actions, owner approval and live checks.

## Live verification sequence

1. Confirm the approved document and tab, capture the Onshape build number and
   before snapshot, then check all six proposed feature names for collisions.
2. Follow [the blank plan](sphere-profile.md). Use blank.constraints and the signed
   arc coordinates. Check the actual definition state and geometry via sphere_profile
   with independent observations. Confirm a full turn, one new solid and its volume.
3. Create the tangent plane at tangentPlane.center with the specified outward normal.
   Confirm its local right and up directions. Recalibrate on that plane.
4. Use [the star profile](star-profile.md) for the guides, spokes and contour.
   Verify the measured points and circles with star_profile. Only the star and
   annulus are cut. Confirm the cut goes inward to the specified depth on the new part.
5. Check the [first cut volume](engraving-volumes.md) before patterning. The count
   includes the seed. For eight instances the separation is 45 degrees. The pattern
   axis is the world Z axis for this Front-plane construction.
6. Compare all three displayed readings via sphere_pattern with observed values.
   Inspect feature names, solver state, cut placement, total instance count and the
   final snapshot. Record any mismatches before retrying. Never replay accepted edits.

The tool does not check existing document names, identify selectable regions, solve
constraints or verify the active camera. The proposed browser sequence remains unverified.

## Review independent measurements as the build progresses

Call the read-only MCP tool review_sphere with the numeric design fields from
plan_sphere and a cumulative observed object. Keep this record with the build.
The tool is stateless. It cannot read a document or authorize a change.

~~~json
{
  "design": {
    "radius": 25, "count": 8, "depth": 1,
    "ringOuter": 6, "ringInner": 5, "starOuter": 4, "starInner": 2
  },
  "observed": {}
}
~~~

The first response requests profile. Add independent observations without gaps,
resubmitting the earlier readings on each call. Do not substitute planned values.

| Stage | Evidence |
| --- | --- |
| profile | The [semicircle observation](sphere-profile.md) with state, axisEnds, arcEnds and arcMidpoint. Omit volumeMm3 here. |
| blank | Displayed volume after revolving, with units and trailing zeroes. |
| sketch | [Star observation](star-profile.md) with state, closed vertices and rings. |
| afterSeed | Displayed volume after the first inward cut. |
| remaining | Displayed volume after the pattern including the seed. |
| floorCenters | Array of world [x,y,z] coordinates in mm for the circular edges at the bottoms of the annular grooves, one center per groove, in any order. |

For this example the seed floor center should be [24,0,0], one millimeter
inward from the tangent point. Each center must occupy a distinct planned angle.
The 3D tolerance is the smallest of 0.002 mm, one eighth of cut depth and one
sixteenth of neighboring center separation. Unexpected indices are zero-based.
Missing positions are reported in degrees.

- needs-observation identifies the next measurement. If it cannot be obtained,
  leave the review incomplete.
- blocked means stop and inspect the indicated stage. For ambiguous volumes
  obtain a more precise reading. Do not reapply a cut based on this response.
- observations-consistent means the supplied checks passed. Independently inspect
  feature names, solver status, orientation of each star and the final tree.
  Equal volume and correct centers cannot prove the shape of every copy.

These comparisons have offline test coverage only. Live measurement collection
and browser execution remain unverified.
