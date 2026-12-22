import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SEL = require('../src/selectors.js');
const createReader = require('../src/reader.js');

const html = readFileSync(new URL('./fixtures/part-studio.html', import.meta.url), 'utf8');
let gd;

beforeEach(() => {
  gd = createReader(new JSDOM(html).window.document, SEL);
});

it('reads the whole tree once per call and sees later mutations', () => {
  const doc = new JSDOM(html).window.document;
  const api = createReader(doc, SEL);
  const query = doc.querySelectorAll.bind(doc);
  let scans = 0;
  doc.querySelectorAll = (selector) => {
    if (selector === '.os-list-item') scans++;
    return query(selector);
  };
  const view = api.readTree();
  expect(scans).toBe(1);
  expect(view).toEqual({
    features: api.features(), parts: api.parts(), complete: api.featuresComplete(),
    featureCount: api.featureCount(), partCount: api.partCount(), surfaceCount: api.surfaceCount(),
  });
  doc.querySelectorAll('.os-part-list-name')[1].textContent = 'Replacement';
  expect(api.readTree().parts).toContain('Replacement');
  expect(view.parts).not.toContain('Replacement');
});

describe('tabs', () => {
  it('lists tabs and finds the active one', () => {
    expect(gd.tabs()).toEqual([
      { name: 'Main Assembly', active: false },
      { name: 'Agent sandbox', active: true },
    ]);
    expect(gd.activeTab()).toBe('Agent sandbox');
    expect(gd.findTab('Agent sandbox')).not.toBeNull();
    expect(gd.findTab('Nope')).toBeNull();
  });
});

describe('features', () => {
  it('splits features from parts at the Parts heading', () => {
    expect(gd.features().map((f) => f.name)).toEqual([
      'Origin', 'Top', 'Front', 'Right', 'Sketch 1', 'Extrude 1', 'Fillet 1',
    ]);
    expect(gd.parts()).toEqual(['Part 1']);
    expect(gd.partCount()).toBe(1);
    expect(gd.featureCount()).toBe(7);
  });

  it('tells default geometry from user features', () => {
    expect(gd.features().filter((f) => f.kind === 'default').map((f) => f.name)).toEqual([
      'Origin', 'Top', 'Front', 'Right',
    ]);
    expect(gd.userFeatures().map((f) => f.name)).toEqual(['Sketch 1', 'Extrude 1', 'Fillet 1']);
  });

  it('reads hidden and error states', () => {
    const byName = Object.fromEntries(gd.features().map((f) => [f.name, f]));
    expect(byName['Right'].hidden).toBe(true);
    expect(byName['Sketch 1'].hidden).toBe(true);
    expect(byName['Extrude 1'].error).toBe(false);
    expect(byName['Fillet 1'].error).toBe(true);
    expect(byName['Fillet 1'].message).toBe('Select edges or faces to fillet.');
  });

  it('reads the feature type and state overlay from the row icon', () => {
    const byName = Object.fromEntries(gd.features().map((f) => [f.name, f]));
    expect(byName['Sketch 1'].type).toBe('new-sketch');
    expect(byName['Extrude 1'].type).toBe('extrude');
    // An under-defined sketch is a state, not an error (it once read as an error through its
    // "error-overlay" class name, live on 2026-12-08)
    expect(byName['Sketch 1'].states).toEqual(['underdefined']);
    expect(byName['Sketch 1'].error).toBe(false);
  });

  it('finds a plane row by its name, not its position', () => {
    const front = gd.findFeature('Front');
    expect(gd.text(front)).toBe('Front');
    expect(gd.findFeature('Back')).toBeNull();
  });
});

describe('long feature lists', () => {
  it('flags a snapshot as incomplete when Onshape has not rendered every row', () => {
    const doc = new JSDOM(html.replace('Features (7)', 'Features (161)')).window.document;
    const s = createReader(doc, SEL).snapshot();
    expect(s.featureCount).toBe(161);
    expect(s.complete).toBe(false);
  });

  // Seen live: Onshape's count includes a folder once and never the rows inside it.
  const folder = '<div class="os-list-item ns-user-feature"><div class="os-list-item-label"><span class="os-list-item-name">Folder 1</span></div></div>';
  const inside = '<div class="os-list-item ns-list-item-nested ns-user-feature"><div class="os-list-item-label"><span class="os-list-item-name">Extrude 1</span></div></div>';
  const extrudeRow = /<div class="os-list-item ns-user-feature"><div class="os-list-item-inner"><div class="os-list-item-label" data-bs-original-title="Extrude 1">.*?<\/div><\/div><\/div>/;

  it('counts a closed folder as one feature', () => {
    const page = html.replace(extrudeRow, folder);
    expect(page).not.toBe(html);
    const reader = createReader(new JSDOM(page).window.document, SEL);
    expect(reader.snapshot().complete).toBe(true);
    expect(reader.featuresComplete()).toBe(true);
  });

  it('lists an open folder\'s rows without counting them', () => {
    const page = html.replace(extrudeRow, folder + inside);
    const reader = createReader(new JSDOM(page).window.document, SEL);
    const tree = reader.readTree();
    expect(tree.features.map((f) => f.name)).toContain('Extrude 1');
    expect(tree.complete).toBe(true);
    expect(reader.featuresComplete()).toBe(true);
  });

  it('is not complete when the feature count cannot be read', () => {
    const doc = new JSDOM(html.replace('features-title', 'renamed-title')).window.document;
    const s = createReader(doc, SEL).snapshot();
    expect(s.featureCount).toBeNull();
    expect(s.complete).toBe(false);
  });
});

describe('selectors file', () => {
  it('recognises both notices Onshape shows when it refuses constraint picks', () => {
    expect(SEL.unusableEntitiesPattern.test('Some of the entities could not be used.')).toBe(true);
    expect(SEL.unusableEntitiesPattern.test('A constraint must involve something from the sketch')).toBe(true);
    expect(SEL.unusableEntitiesPattern.test('Sketch 1 is fully defined')).toBe(false);
  });

  it('drives hidden and suppressed detection (AGENTS.md rule 17)', () => {
    const custom = { ...SEL, hiddenTooltipPattern: /\(Verborgen\)/, hiddenClass: 'none' };
    const doc = new JSDOM(html.replace('Sketch 1 (Hidden)', 'Sketch 1 (Verborgen)')).window.document;
    const sketch = createReader(doc, custom).features().find((f) => f.name === 'Sketch 1');
    expect(sketch.hidden).toBe(true);
    const suppressed = createReader(
      new JSDOM(html.replace('"Extrude 1"', '"Extrude 1 (Suppressed)"')).window.document, SEL,
    ).features().find((f) => f.name === 'Extrude 1');
    expect(suppressed.suppressed).toBe(true);
  });
});

describe('toolbar', () => {
  it('reads tool names and shortcuts from tooltips', () => {
    const t = gd.tools();
    expect(t).toContainEqual({ name: 'Extrude', shortcut: 'shift+e', enabled: true });
    expect(t).toContainEqual({ name: 'Shell', shortcut: null, enabled: true });
    expect(t).toContainEqual({ name: 'Undo', shortcut: 'cmd+z/ctrl+z', enabled: false });
    expect(gd.findTool('Create new sketch')).not.toBeNull();
  });
});

describe('snapshot', () => {
  it('summarises user features with problem flags', () => {
    expect(gd.snapshot()).toEqual({
      tab: 'Agent sandbox',
      featureCount: 7,
      complete: true,
      features: ['Sketch 1 [underdefined]', 'Extrude 1', 'Fillet 1 [error: Select edges or faces to fillet.]'],
      partCount: 1,
      parts: ['Part 1'],
      surfaceCount: null,
    });
  });
});

describe('row kinds (Loopy review)', () => {
  function withRow(edit) {
    const doc = new JSDOM(html).window.document;
    const reader = createReader(doc, SEL);
    const row = reader.findFeature('Extrude 1');
    const copy = row.cloneNode(true);
    edit(copy);
    row.after(copy);
    return reader;
  }

  it('keeps a user feature that happens to be called Default geometry', () => {
    const reader = withRow((r) => {
      r.querySelector(SEL.listItemName).textContent = SEL.defaultFolderName;
    });
    expect(reader.userFeatures().map((f) => f.name)).toContain(SEL.defaultFolderName);
    expect(reader.findFeature(SEL.defaultFolderName)).not.toBeNull();
  });

  it('does not count a row without the user-feature class as a modelling feature', () => {
    const reader = withRow((r) => {
      r.classList.remove(SEL.userFeatureClass);
      r.querySelector(SEL.listItemName).textContent = 'My folder';
    });
    expect(reader.features().find((f) => f.name === 'My folder').kind).toBe('other');
    expect(reader.userFeatures().map((f) => f.name)).not.toContain('My folder');
    expect(reader.snapshot().features).not.toContain('My folder');
  });

  it('says whether a missing findFeature result can be trusted', () => {
    expect(gd.featuresComplete()).toBe(true);
    const doc = new JSDOM(html.replace('Features (7)', 'Features (161)')).window.document;
    const reader = createReader(doc, SEL);
    expect(reader.findFeature('Extrude 99')).toBeNull();
    expect(reader.featuresComplete()).toBe(false);
  });
});

it('a folder cannot mask a virtualized feature and snapshots read the tree once per call', () => {
  const doc = new JSDOM(html).window.document;
  const reader = createReader(doc, SEL);
  const row = reader.findFeature('Extrude 1');
  row.classList.remove(SEL.userFeatureClass);
  expect(reader.featuresComplete()).toBe(false);
  const query = doc.querySelectorAll.bind(doc);
  let scans = 0;
  doc.querySelectorAll = (selector) => {
    if (selector === SEL.listItem) scans++;
    return query(selector);
  };
  expect(reader.snapshot().complete).toBe(false);
  row.classList.add(SEL.userFeatureClass);
  expect(reader.snapshot().complete).toBe(true);
  expect(scans).toBe(2);
});

it('rejects a sparse tree before scanning rows and sees later renders', () => {
  const doc = new JSDOM(html).window.document;
  const reader = createReader(doc, SEL);
  const title = doc.querySelector(SEL.featuresTitle);
  title.textContent = 'Features (161)';
  const query = doc.querySelectorAll.bind(doc);
  doc.querySelectorAll = () => { throw new Error('Unexpected scan'); };
  expect(reader.featuresComplete()).toBe(false);
  doc.querySelectorAll = query;
  title.textContent = 'Features (7)';
  expect(reader.featuresComplete()).toBe(true);
});

it('checks nested SVG and root suppression tokens without leaking across rows', () => {
  const doc = new JSDOM(html).window.document;
  const reader = createReader(doc, { ...SEL, suppressedClassPattern: /^suppressed$/ });
  const first = reader.findFeature('Extrude 1');
  const adjacent = reader.findFeature('Sketch 1');
  const extrude = () => reader.features().find((row) => row.name === 'Extrude 1');
  adjacent.classList.add('suppressed');
  expect(extrude().suppressed).toBe(false);
  const use = first.querySelector('svg use');
  use.setAttribute('class', 'icon\tsuppressed\nstate');
  expect(extrude().suppressed).toBe(true);
  use.setAttribute('class', 'icon\u00a0suppressed');
  expect(extrude().suppressed).toBe(false);
  first.classList.add('suppressed');
  expect(extrude().suppressed).toBe(true);
});

it('counts only exact feature tokens before the parts heading across DOM changes', () => {
  const doc = new JSDOM(html).window.document;
  const reader = createReader(doc, SEL);
  const row = reader.findFeature('Extrude 1');
  const heading = doc.querySelector('.' + SEL.partsHeadingClass);
  const original = row.getAttribute('class');
  row.setAttribute('class', original.replace(SEL.userFeatureClass, SEL.userFeatureClass + '-other'));
  expect(reader.featuresComplete()).toBe(false);
  row.setAttribute('class', original.split(' ').join('\f\t'));
  expect(reader.featuresComplete()).toBe(true);
  heading.after(row);
  expect(reader.featuresComplete()).toBe(false);
  expect(reader.readTree().complete).toBe(false);
  expect(reader.parts()).toContain('Extrude 1');
  heading.before(row);
  expect(reader.readTree().complete).toBe(true);
});

describe('body groups below the parts (0.32.0)', () => {
  // Read live 2026-12-21: a surface extrude adds a "Surfaces (1)" heading after the parts; the reader
  // used to list it (and any surface rows) as a part.
  const row = (name, heading) => '<div class="os-list-item' + (heading ? ' ns-list-item-not-selectable' : '') +
    '"><div class="os-list-item-inner"><div class="os-list-item-label"><div class="os-col ellipseOverflowText">' +
    '<span class="os-part-list-name os-list-item-name">' + name + '</span></div></div></div></div>';
  const withGroup = (extra) => {
    const at = html.indexOf('</span></div></div></div></div>', html.indexOf('>Part 1<')) + '</span></div></div></div></div>'.length;
    return html.slice(0, at) + extra + html.slice(at);
  };

  it('keeps a collapsed Surfaces group out of the parts and counts it', () => {
    const reader = createReader(new JSDOM(withGroup(row('Surfaces (1)', true))).window.document, SEL);
    expect(reader.parts()).toEqual(['Part 1']);
    expect(reader.partCount()).toBe(1);
    expect(reader.surfaceCount()).toBe(1);
    expect(reader.snapshot()).toMatchObject({ parts: ['Part 1'], partCount: 1, surfaceCount: 1 });
  });

  it('keeps the rows of an open Surfaces group out of the parts too', () => {
    const reader = createReader(new JSDOM(withGroup(row('Surfaces (2)', true) + row('Surface 1') + row('Surface 2'))).window.document, SEL);
    expect(reader.parts()).toEqual(['Part 1']);
    expect(reader.surfaceCount()).toBe(2);
  });

  it('does not guess 0 when no Surfaces heading is in the page: it may be scrolled out', () => {
    // Seen live: every part row rendered and the Surfaces heading after them not.
    const reader = createReader(new JSDOM(html).window.document, SEL);
    expect(reader.surfaceCount()).toBe(null);
    expect(reader.snapshot().surfaceCount).toBe(null);
  });

  it('does not take a part named like a heading for one: only a not-selectable row starts a group', () => {
    const reader = createReader(new JSDOM(withGroup(row('Bracket (2)'))).window.document, SEL);
    expect(reader.parts()).toEqual(['Part 1', 'Bracket (2)']);
  });
});
