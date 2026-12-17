// Builds dist/ghostdraft.inject.js: one self-contained script an agent pastes into the Onshape tab
// (for example through a "run JavaScript in this tab" browser tool). Running it again replaces the old copy.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));
const parts = ['src/selectors.js', 'src/reader.js'].concat(
  fs.existsSync(path.join(root, 'src/actions.js')) ? ['src/actions.js', 'src/plans.js', 'src/pattern.js', 'src/project.js'] : [],
);

// The bundle is pasted into the page by an agent, so keep it small: drop the Node export line, block
// comments, whole-line // comments, indentation and blank lines. Source files keep their comments.
const strip = (code) =>
  code
    .replace(/^if \(typeof module !== 'undefined'.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('//'))
    .join('\n');
const body = parts.map((p) => `// ---- ${p}\n${strip(fs.readFileSync(path.join(root, p), 'utf8'))}`).join('\n');

const out = `// Ghost Draft ${pkg.version} (GPL-3.0) https://github.com/ZOGWORK/ghost-draft
// Reads the Onshape page and drives its UI. Makes no network requests.
(function () {
${body}
  if (window.GhostDraft && window.GhostDraft.planStatus && window.GhostDraft.planStatus().running) throw new Error('A plan is running');
  if (window.GhostDraft && window.GhostDraft.actionInProgress && window.GhostDraft.actionInProgress()) throw new Error('An action is running');
  var api = createReader(document, GD_SELECTORS);
  if (typeof createActions === 'function') Object.assign(api, createActions(document, window, GD_SELECTORS, api));
  if (typeof createPlans === 'function') Object.assign(api, createPlans(api, GD_SELECTORS));
  if (typeof spherePattern === 'function') api.spherePattern = (input) => spherePattern(input, GD_SELECTORS);
  if (typeof sphereProfile === 'function') api.sphereProfile = sphereProfile;
  if (typeof starProfile === 'function') api.starProfile = starProfile;
  if (typeof projectPicks === 'function') api.projectPicks = projectPicks;
  api.version = ${JSON.stringify(pkg.version)};
  window.GhostDraft = api;
})();
'Ghost Draft ' + window.GhostDraft.version + ' loaded';
`;

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/ghostdraft.inject.js'), out);
console.log(`dist/ghostdraft.inject.js (${out.length} bytes, ${parts.length} files)`);
