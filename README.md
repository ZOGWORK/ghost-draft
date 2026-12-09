# Ghost Draft

**AI agents that model parts in Onshape by using the Onshape page itself: no API, no API keys, no pixel
guessing.**

Ghost Draft is one small browser script plus a guide. An agent that can run JavaScript in your browser tab
(for example Claude with the Claude in Chrome extension) injects the script into your open Onshape Part
Studio, then asks it to do things like "new sketch on the Front plane", "rectangle 40 × 20 mm",
"extrude 10 mm". The script presses the same toolbar buttons and types into the same dialog fields you would,
then reads the feature tree back and only reports success once the new feature is really there.

## Why

- **Onshape API allowances run out.** Education and free plans have a yearly API call budget. Once it is
  spent, API-based CAD automation stops; the web page still works.
- **Click-the-pixel automation is fragile.** Tools that click fixed screen positions break with every window
  size, zoom level and UI update. Ghost Draft finds every button, plane, feature and field by reading the page.
- **"It said it worked" is not good enough.** Every action re-reads the feature tree and part list and
  returns what it saw.

## Status

Early, but it models. Sketches with typed dimensions and constraints, extrude, revolve, fillet, shell,
split, boolean and mirror have run against real Onshape and been checked by volume. The table in
[docs/verification.md](docs/verification.md) is the source of truth for which actions have been run against
real Onshape and which have not.

## How it works

```
agent ──(inject dist/ghostdraft.inject.js)──▶ your signed-in Onshape tab
      ──GhostDraft.rectangle({...})──▶ clicks toolbar / types values in the page
      ◀── { ok, features: [...], parts: [...] } ── reads the feature tree back
```

- It never calls `fetch`, the Onshape REST API or Onshape's internal endpoints.
- It never reads cookies, storage or credentials.
- It only works in the tab you point it at, and the guide tells agents to work in a tab named
  "Agent sandbox" until you say otherwise.

## Using it with an agent

Point your agent at [skill/SKILL.md](skill/SKILL.md). It explains how to inject the script, which actions
exist, and how to check every result.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md). The most valuable contribution is a live
verification report from your own Onshape account.

## License

GPL-3.0. See [LICENSE](LICENSE).

Ghost Draft is an independent project and is not affiliated with or endorsed by PTC or Onshape.
