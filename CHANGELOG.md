# Changelog

All notable changes. Versions follow [semver](https://semver.org/).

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
