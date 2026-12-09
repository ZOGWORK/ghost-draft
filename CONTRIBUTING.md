# Contributing to Ghost Draft

Thanks for helping. Ghost Draft is small on purpose: one browser script that reads the Onshape page and
drives its UI, plus a guide that tells an agent how to use it. The rules for all changes are in
[AGENTS.md](AGENTS.md); this page is the short version for a first PR.

## Setup

```bash
git clone https://github.com/ZOGWORK/ghost-draft.git
cd ghost-draft
npm install
npm test
```

Node 20 or newer.

## What helps most

- **Live verification.** Run an action marked *unverified* in [docs/verification.md](docs/verification.md)
  in your own Onshape Part Studio and report what happened (open a "Verification report" issue). Include the
  Onshape build number and the `GhostDraft.snapshot()` output. Failures are as useful as passes.
- **Selector fixes.** When Onshape changes its page, a selector in `src/selectors.js` stops matching. Fix it
  there, refresh the matching fixture in `test/fixtures/`, and say which actions you re-verified.
- **New actions.** Open an "Action request" issue first so we can agree on the inputs and what "verified"
  means for it.

## Fixtures and privacy

Fixtures are trimmed copies of Onshape's page HTML. Before committing one, remove document and workspace
ids, document and part names you would not publish, user names and email addresses. Never commit a fixture
or screenshot from a document you do not own or have permission to share.

## Pull requests

- Branch from `main`, keep the PR to one concern, fill in the template.
- `npm run lint && npm test` must pass.
- Add a `CHANGELOG.md` entry for anything that changes `src/` or `skill/`.
- Loopy (`@loopyreviews-bot review`) reviews every PR; it is merged once Loopy scores 5/5 with no open
  findings and CI passes.

## Code of conduct

Be kind and specific. Critique code and behaviour, not people. Maintainers may remove comments, commits or
contributors that harass others.

By contributing you agree that your contribution is licensed under the GPL-3.0 (see [LICENSE](LICENSE)).
