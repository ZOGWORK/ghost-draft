# Hand-off: where Ghost Draft stands and what to do next

Written 2026-12-17 for the next agent (Codex or anyone else) picking this repo up. Read
[AGENTS.md](../AGENTS.md) first: its rules win over anything here.

## Where it stands

- **Version 0.4.0, everything merged** (PRs #1 to #4). `main` is clean.
- Every modelling action has run live in a real Onshape Part Studio except the ones listed under
  "Still unverified" below. [verification.md](verification.md) has each action's evidence and the
  lessons the live runs taught; read its "Modelling lessons" before changing any action.
- The guide an agent follows to model a part is [skill/SKILL.md](../skill/SKILL.md).

## How to run it live

1. `npm install`, `npm test`, `npm run lint`, `npm run bundle` (writes `dist/ghostdraft.inject.js`).
2. Open the owner's Onshape document in their signed-in Chrome and switch to the Part Studio tab named
   **"Agent sandbox"**. It already holds test parts from earlier runs (Parts 1 to 9, Planes 1 and 2,
   Sketches up to 21). Ask the owner before using a fresh Part Studio or another tab.
3. Run the whole bundled file in the page with whatever "run JavaScript in this tab" tool you have. The
   page blocks fetches to localhost, so pasting the file is the only way in. It sets `window.GhostDraft`.
4. Onshape sometimes stalls its main thread for 30 to 90 seconds. Start long runs without awaiting them in
   the same call, then read the result in a later call:

   ```js
   (async () => { window.__r = await GhostDraft.extrude({ depth: 5, operation: 'New' }); })();
   // later call:
   window.__r
   ```

5. The owner's Chrome window is narrow (about 1389 x 592, canvas about 1057 x 479). Keep viewport picks
   within about ±450 px across and ±200 px up and down from the canvas centre. Tools that do not fit on
   the toolbar open through Onshape's "Search tools" box automatically (`activate`).

## Next tasks, in order

Each is its own small PR (AGENTS.md rule 5), with live evidence for any action change (rules 6 and 7).

1. **Fix the version in the guide.** `skill/SKILL.md` step 3 says the script returns
   `"Ghost Draft 0.3.0 loaded"`; it now returns the `package.json` version (0.4.0). Say "returns
   `Ghost Draft <version> loaded`" so it cannot go stale again. Changelog entry under 0.4.1.
2. **Verify `createPartStudio(name)` and `renameTab(from, to)` live.** Their steps were only ever run by
   hand. Ask the owner first: creating a tab changes their document (rule 14). Make a tab, rename it,
   record the evidence in verification.md, and leave the tab for the owner to delete.
3. **Verify the Pierce constraint.** It needs a 3D edge that crosses the sketch plane. Seen end-on from
   the sketch's own view, the press lands on the edge's vertex and Onshape answers "Some of the entities
   could not be used". Try rotating to an isometric view (or pressing the edge in the feature list's
   selection) before the pick, then return to the sketch view. If it cannot be done reliably, say so in
   the README's Limits and keep it unverified.
4. **Verify the `features()` warning flag.** `ns-list-item-warning` in `src/selectors.js` is a guess. Make
   a feature that shows a warning (not an error), read it with `features()`, and fix the selector from
   the live page if it differs. Refresh `test/fixtures/part-studio.html` the way rule 8 describes.
5. **Make `anchor: 'origin'` reliable on the Right plane.** Three runs in a crowded Right view pinned the
   wrong corner and changed the size. First try it in a clear area of an empty Part Studio to see whether
   it is the clutter or the plane. Report `state` either way.
6. **Model a real part end to end** with only `skill/SKILL.md` as the guide (for example the Deora II
   pull-back car's chassis plate: a rectangle with holes, extruded, filleted), checking every solid step
   with `massProperties` against your own arithmetic. Write down every place the guide was unclear and fix
   the guide in its own PR. This is the test that matters most: an agent with only the guide must succeed.

## Things to keep in mind

- **No Onshape API and no internal endpoints, ever** (rules 9 and 10). A test fails the build if the
  bundle contains a network call.
- **Delete nothing in the owner's document** without asking, including old test parts in the sandbox.
- Commits are authored by the repo's own git user: no AI co-author trailers and no "Generated with" lines
  in commits or PR bodies.
- Review is Loopy: comment `@loopyreviews-bot review` on the PR, fix every finding, and merge yourself
  when the latest review on the current head is 5/5 with green CI and the live evidence is in the PR.
- The folders `1_Report_and_Docs`, `2_Print_Files`, `3_CAD`, `4_Presentation` and
  `DEORA_II_PullBack_Car` in the owner's checkout are a school project kept out of git by
  `.git/info/exclude`. Leave them alone and never commit them.
