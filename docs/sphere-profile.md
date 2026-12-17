# Plan and check a sphere blank

The read-only MCP tool **sphere_profile** and bundled **GhostDraft.sphereProfile** prepare a
construction plan. They do not drive Onshape. The sequence below is unverified live. Only
the numeric comparisons and the plan structure have offline tests.

~~~js
const blank = GhostDraft.sphereProfile({ radius: 25, name: 'Globe' });
~~~

Use a clear Front sketch with positive local X to the right and Z up. All profile coordinates
are local millimeters relative to the origin. Convert to viewport offsets using
[projectPicks](calibration.md) only after calibrating that view. Refresh picks when geometry moves.

1. Draw the diameter as an ordinary line from axis.from to axis.to. Make it vertical with
   the origin at its midpoint. The line closes the region and serves as the revolve axis.
2. Draw a three-point arc from profile.from to profile.to through profile.through on the
   right. Join both endpoints to the corresponding line endpoints. Respect existing
   automatic relations and avoid applying the same constraint twice.
3. Make the arc center coincident with the diameter line. This makes the chord a diameter.
   Set the driving radius to 25 mm. Adding a second driving length for the diameter would
   be redundant. Stop on any solver error or underdefined state.
4. Independently measure the line ends, arc ends and midpoint along the arc. Do not copy
   planned values into the observation. The arc midpoint lies on the curved edge halfway
   between endpoints. It differs from the arc center. Use the measured sketch state.
5. Check comparison.matches before continuing. Confirm and rename the sketch. Recheck the
   feature tree. For a full 360-degree revolve use a point inside the diameter away from
   the origin and endpoints, such as axis.pick. Convert it to a viewport offset with
   projectPicks. Pass the result as axisAt to revolve and specify operation 'New' to
   require one additional part. If known, supply the exact axisLabel from the dialog.
   Check the actual axis, full-turn setting and profile independently. Rename the feature.
6. Check the new part's measured volume before any engraving. Run the comparison again with
   volumeMm3. Verify feature health and names separately.

Illustrative synthetic observations for a 25 mm radius sphere follow.

~~~js
const observed = {
  state: 'defined',
  axisEnds: [[0, 25], [0, -25]],
  arcEnds: [[0, -25], [0, 25]],
  arcMidpoint: [25, 0],
  volumeMm3: 65449.85
};
GhostDraft.sphereProfile({ radius: 25, observed }).comparison;
~~~

Omit volumeMm3 at the sketch stage. The comparison checks endpoint locations and closure
within the smaller of 0.002 mm and 0.1% of radius. It accepts either endpoint order.
Volume must agree within 0.01%. These tolerances are provisional. Matching samples do
not prove constraints, entity identities or absence of additional regions. If a measurement
cannot be obtained, leave the step unverified. Do not infer success from the plan alone.
