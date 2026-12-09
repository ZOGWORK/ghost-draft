# Changelog

All notable changes. Versions follow [semver](https://semver.org/).

## 0.2.0

- Page reader (`src/reader.js`): lists tabs, features (default vs user, hidden, problem flags), parts,
  feature and part counts, and toolbar tools with their shortcuts, all by reading the page.
- `snapshot()` for before/after comparisons; `complete: false` when Onshape has not rendered every feature row.
- `npm run bundle` builds `dist/ghostdraft.inject.js`, one script an agent pastes into the Onshape tab.
- Verified live on Onshape 1.224.1000707 (see docs/verification.md); error flags are not verified yet.

## 0.1.0

- Repository set up: license (GPL-3.0), contribution rules for people and agents, CI, issue and PR templates.
