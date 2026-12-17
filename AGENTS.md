# AGENTS.md

How to work in this repo, for people and coding agents alike.

**Picking the work up?** Read [docs/HANDOFF.md](docs/HANDOFF.md) for where things stand and the next tasks.

Ghost Draft lets an AI agent model parts in Onshape by driving the Onshape web page in a browser the user
is already signed in to. It uses no Onshape API. Every action works through the same toolbar buttons, menus,
dialog fields and sketch tools a person would use, and every action reads the feature tree again before it
reports success.

## Workflow

1. **Every change goes through a pull request.** Branch from `main`, push, and open the PR against
   `ZOGWORK/ghost-draft`. Never push to `main` directly.
2. **Loopy review to 5/5, then merge.** Trigger with a `@loopyreviews-bot review` comment, fix every
   finding, reply on and resolve each thread, push, and re-trigger. When the latest Loopy review is on the
   PR's **current head commit**, scores **5/5** with **0 open findings**, **every CI check passes**, and
   (for a PR that adds or changes an action) the live evidence rules 6 and 7 ask for is in the PR, merge the PR yourself (merge commit) without asking a maintainer to verify it first. Merge stacked PRs
   bottom first and retarget the next one to `main`. Never merge with a failing or pending check.
3. **Lint and tests before pushing.** `npm run lint` and `npm test`. A bug fix comes with a test that fails
   on `main` and passes on the branch.
4. **Version and changelog.** A PR that changes `src/` or `skill/` (tests aside) adds a `CHANGELOG.md` entry
   under the next version (semver), or writes "No user-visible change." in its description. Bump
   `package.json` to match the newest changelog heading.
5. **Small PRs, one concern each.** A new action, a fix, or a docs change. Commit messages say what changed
   and why in plain words.

## Live verification (the part that makes this project worth using)

6. **"Verified" means run live in Onshape, not "the test passes".** Unit tests run the page reader against
   saved copies of Onshape's page structure (`test/fixtures/`). They prove the code reads that structure;
   they cannot prove Onshape still looks like that. An action moves to **verified** in
   [docs/verification.md](docs/verification.md) only after it ran in a real Onshape Part Studio, with the
   date, the Onshape build number (bottom right of the documents page) and the feature-tree text it produced.
7. **PRs that add or change an action include the live evidence**: the `GhostDraft.snapshot()` output from
   before and after, pasted in the PR body. If it could not be run live, the PR says so and the action stays
   **unverified**.
8. **Onshape changes its page.** When a selector stops matching, fix it in one place (`src/selectors.js`),
   refresh the fixture from the live page (strip document ids, names and user data first), and re-verify
   every action that uses it.

## Product rules (non-negotiable)

9. **No Onshape API, ever.** No REST calls, no API keys, no OAuth apps. Never read, print or log
   `ONSHAPE_ACCESS_KEY` / `ONSHAPE_SECRET_KEY` or any other credential.
10. **No calls to Onshape's internal web endpoints.** Code that runs in the page never calls `fetch`,
    `XMLHttpRequest` or WebSockets to `/api/...` or anything else. It reads the page and drives the UI only.
    Going around the UI to reach the backend sidesteps the user's API allowance and Onshape's terms.
11. **Find things by reading the page, never by fixed screen positions.** Locate a toolbar tool by its
    tooltip, a plane or feature by its name in the feature list, a dialog field by its label. Pixel
    coordinates are only ever computed from an element found that way, at the moment of the click.
12. **Verify before reporting success.** Each action returns `ok: true` only after the feature it made (or
    changed) is in the feature tree, with the expected name and without an error state. Otherwise it returns
    `ok: false` with what it saw.
13. **Never touch work you were not asked to touch.** Work only in the tab the user named (by default a tab
    called "Agent sandbox"). Never delete, suppress, rename or edit a feature, part or tab you did not create
    in this session without the user's explicit OK. Never create versions, branches, shares or exports.
14. **Ask before changing a user's document.** A new tab in someone's document is a change; agents ask once
    before the first one.
15. **No mock CAD presented as real.** Docs and examples say which actions are verified live and which are
    not; screenshots and recordings come from real runs.

## Code conventions

16. `src/` is plain browser JavaScript (ES2020, no build step), injected into the Onshape tab as one file.
    It must also load in Node (it exports through `module.exports` when present) so tests can run it.
17. All DOM selectors and Onshape UI strings live in `src/selectors.js`. Nothing else hard-codes a class name.
18. Line endings LF (see `.gitattributes`). No spaces in file names. Never commit screenshots of private
    documents.

## Useful commands

```bash
npm test               # vitest + jsdom against the saved Onshape page fixtures
npm run lint           # eslint
npm run bundle         # writes dist/ghostdraft.inject.js, the single file an agent pastes into the page
```
