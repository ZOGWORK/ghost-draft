# Ghost Draft

**Let an AI agent model parts in Onshape by using the Onshape page itself: no API.**

You tell your agent what to build ("a 30 × 20 × 5 mm plate with an 8 mm hole at one corner"). The agent
injects Ghost Draft into your signed-in Onshape tab and calls it step by step. Ghost Draft presses the
same toolbar buttons and types into the same dialog fields you would, then reads the feature tree and the
part's volume back. A step counts as done only when the new feature is really there, without an error.

```
you ── "plate with a hole" ──▶ agent (e.g. Claude with Claude in Chrome)
                                 │  injects dist/ghostdraft.inject.js into your Onshape tab
                                 ▼
                     GhostDraft.newSketch('Top')            presses Onshape's own UI
                     GhostDraft.rectangle({ width: 30, … })
                     GhostDraft.extrude({ depth: 5, … })
                     GhostDraft.feature('Chamfer', { … })   any other feature, by its dialog fields
                                 │
                                 ▼
                     { ok: true, made: ['Extrude 1'], partsAfter: 1 }   read back from the page
                     massProperties('Part 1') → { volume: '2937.16815 mm³' }
```

There is no separate app or UI. Onshape's own page is the UI: you watch the model being built in your
browser, and you can stop, undo or take over at any time.

## What it can do

Calls without a mark ran against real Onshape (build 1.224.1000707) and were checked by reading the
result back. Calls marked *(unverified)* exist but have not been run live yet.
[docs/verification.md](docs/verification.md) has the full table with the numbers.

| Area | Calls |
| --- | --- |
| [Batch plans](docs/plans.md) *(unverified)* | Preview and run blocks, cylinders and tubes. Check sketch constraints, rename features, compare volumes and stop on failure. |
| Extrude ends | Blind, `symmetric`, Through all, Up to next, Up to part, Up to face (a face picked from a named view) |
| Sketches | Work in crowded Part Studios (parts and surfaces hidden while drawing, no snapping); `shapes([...])` (an outline and its holes in one sketch, equal holes lined up by constraints, bolt circles, slots, polygons, rounded corners, mirrored copies, linear and circular patterns), `newSketch('Top' \| 'Front' \| 'Right' \| named plane)`, `sketchOnFace` (a part face picked from a named view), `offsetPlane`, `rectangle` and `circle` placed anywhere by dimensions (`center: [u, v]` mm), sizes and positions driven by variables (`diameter: '#hole_d'`, `center: ['#w / 2 - 8 mm', 0]`, resized later with no new feature), `dimension` between points, lines, angles and circles (checked against Onshape's measurement before typing), `editDimension` to change one later, `trim` to join overlapping shapes into one outline, `offset` for walls and rings, `slot` and `polygon` (fully defined), `sketchFillet` for rounded corners, constrained `profile`s of lines and tangent arcs, closed or open, `line`, `arc`, typed dimensions, `spline`, `closeSketch` |
| Small feature trees | `budget(30)` caps the features one build may add; feature actions past it are refused before touching the page |
| Constraints | `constrain(name, picks)` for the sketch toolbar's constraint tools (Coincident, Horizontal, Vertical, Perpendicular, Parallel, Equal, Tangent, Concentric, Fix, Midpoint, Normal, Symmetric, Curvature; Pierce *(unverified)*); `anchor: 'origin'` for fully defined sketches; `sketchState()` → `defined` / `underdefined` / `error` |
| Features | `extrude` (New, Add, Remove, Intersect with scope, auto direction flip), `revolve`, `fillet` and `chamfer` (many edges in one feature, picked by model mm and checked), `variable` and `setVariable` (#names any value can use; change one and the model follows), `surfaceExtrude` (open surfaces), `thicken`, `rib`, `loft` and `sweep` (New, Add, Remove, Intersect with scope), `hole` (simple, counterbore or countersink, metric, at sketch points picked by model mm), `draft` (faces picked by model mm about a named plane), `linearPattern` and `circularPattern` (parts or features, about an edge picked by model mm), `shell` (hollow, or open at faces picked by model mm), `split`, `boolean` (union, subtract, intersect), `mirror` (parts, joined or new, or features), `renameFeature` |
| **Any other feature** | `describeDialog()` reads any open feature dialog; `feature(toolName, fields)` fills and confirms it, drop-downs included; `editFeature` / `finishEdit` change an existing one |
| **Any other sketch tool** | `draw(toolName, points)` and `dimensionAt(on, place, value)`; tools a narrow window hides open with Onshape's own key or through its tool search |
| Checking | `snapshot()`, `features()`, `parts()`, `massProperties(part)` (volume, surface area, mass) |

Example of a feature without its own action, verified live:

```js
await GhostDraft.feature('Plane', { Entities: 'Top', 'Offset distance': 12, 'Flip normal': true }, { parts: 'same' });
// { ok: true, made: ['Plane 1'], set: { Entities: ['Top plane'], 'Offset distance': 'Offset distance: 12 mm', 'Flip normal': true } }

await GhostDraft.feature('Boolean', { operation: 'Subtract', Tools: 'Part 2', Targets: 'Part 8' }, { parts: 'fewer' });
// { ok: true, made: ['Boolean 2'], partsBefore: 9, partsAfter: 8 }   target volume 2806.89 → 1986.15 mm³ (1986.1 expected)
```

## Local MCP server

Run `npm ci` once. Configure a stdio client to launch Node with the absolute path
to the script. Replace the example checkout path with yours.

```json
{
  "mcpServers": {
    "ghost-draft": {
      "command": "node",
      "args": ["/path/to/ghost-draft/scripts/mcp.js"]
    }
  }
}
```

- `plan_sphere` combines the [sphere, sketch and pattern plans](docs/sphere-workflow.md) in one request.
- `review_sphere` checks cumulative sketch, volume and pocket placement observations and identifies the next checkpoint.
- `preview_plan` validates a [build plan](docs/plans.md) and returns the plan and expected checks.
- `sphere_profile` plans a [constrained semicircle](docs/sphere-profile.md) and checks independent measurements.
- `star_profile` plans a [star and annular groove](docs/star-profile.md) and compares a measured sketch.
- `sphere_pattern` returns the geometry described below. It cannot be passed to runPlan.
- `project_picks` calculates [calibrated viewport picks](docs/calibration.md) from known planar points.

All seven tools run locally without a browser. For execution, a separate browser tool must already
support running the bundle in the owner's approved tab. Inspect the preview, get permission,
then pass only the plan from `preview_plan` to `GhostDraft.runPlan` there. Review the trace and
measurements before planning any follow-up. Never submit the same plan again on a timeout.

## Planning a patterned sphere

This offline calculator produces millimeter geometry only. It does not create a part.
For example, plan eight identical star pockets with a circular groove around each.

```js
GhostDraft.spherePattern({ radius: 25, count: 8, depth: 1, ringOuter: 6,
  ringInner: 5, starOuter: 4, starInner: 2, points: 5 });
```

The intended construction is a semicircle closed by its diameter and revolved about that
diameter. Place a tangent plane at the first equatorial center. Sketch the closed star and
two concentric circles, cutting only the star interior and annulus inward to a flat floor.
Pattern that cut about the sphere's polar axis with equal spacing over one revolution.
Returned local axes use positive Y up. Convert to the current view before viewport picks.
Check [volume estimates](docs/engraving-volumes.md) after the seed cut and after patterning.
Matching volume alone cannot establish the positions or orientations of the cuts.
Constraint creation, face selection and live pattern verification are still needed.

## Why it exists

- **API allowances run out.** Education and free Onshape plans have a yearly API budget. Once it is spent,
  API-based CAD automation stops. The web page keeps working.
- **Click-the-pixel automation is fragile.** Tools that click fixed screen positions break with every window
  size, zoom level and UI update. Ghost Draft finds buttons, planes, features and fields by reading the page;
  the only screen positions it uses are where to draw in the sketch.
- **"It said it worked" is not good enough.** Every action re-reads the feature tree and part list, and the
  guide tells the agent to check volumes against its own arithmetic.

## Quick start (with an agent)

1. Open your Onshape document in Chrome and make a Part Studio for the agent to work in. The guide calls it
   "Agent sandbox".
2. Give your agent browser access (for Claude: the Claude in Chrome extension) and point it at
   [skill/SKILL.md](skill/SKILL.md).
3. Ask for a part. The agent builds `dist/ghostdraft.inject.js` (`npm run bundle`), runs it in your tab,
   and works through the calls in the guide, checking each result.

To try it by hand: run `npm install && npm run bundle`, open your Part Studio, paste
`dist/ghostdraft.inject.js` into the browser console, and call for example
`await GhostDraft.newSketch('Top')`.

## Safety

- No network requests of its own: no `fetch`, no Onshape REST API, no Onshape internal endpoints. A test
  fails the build if the script contains a network call.
- It never reads cookies, storage or credentials.
- It only acts in the tab it was injected into. The guide tells agents to ask before changing a document
  for the first time, to work in the sandbox tab, and to delete nothing without asking.

## Limits

- Where to draw is given in screen pixels from the viewport centre; sizes come from typed dimensions.
  Parts are hidden while a sketch is drawn and shown again when it closes, so a crowded Part Studio works
  (verified on a crowded Right view). Results report `state`, so an agent can tell when a sketch is not
  fully defined.
- Onshape renumbers parts when one is consumed (for example by a Boolean). Re-read `parts()` after such a step.
- The Pierce constraint is not verified yet. See [docs/verification.md](docs/verification.md).

## Development

```
npm install
npm run lint     # eslint, also bans network and storage APIs in src/
npm test         # vitest + jsdom against a trimmed copy of the Onshape page
npm run bundle   # writes dist/ghostdraft.inject.js
```

- `src/selectors.js`: every Onshape class name and UI string, in one place. When Onshape changes its
  page, this is the file to fix.
- `src/reader.js`: reads tabs, features, parts and tools.
- `src/actions.js`: drives the UI and checks results.
- `skill/SKILL.md`: the guide an agent follows.
- `skill/designing-parts.md`: how to design a part: planning, constraints, default sizes, checks, worked examples.
- `skill/design-taste.md`: how to make a part look finished: outline, radii, seams, details, and looking at it.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md). The most useful contribution is a live
verification report from your own Onshape account, especially for features not yet in the table.

## License

GPL-3.0. See [LICENSE](LICENSE).

Ghost Draft is an independent project and is not affiliated with or endorsed by PTC or Onshape.
