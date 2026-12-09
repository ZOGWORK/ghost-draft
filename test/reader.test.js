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

  it('is not complete when the feature count cannot be read', () => {
    const doc = new JSDOM(html.replace('features-title', 'renamed-title')).window.document;
    const s = createReader(doc, SEL).snapshot();
    expect(s.featureCount).toBeNull();
    expect(s.complete).toBe(false);
  });
});

describe('selectors file', () => {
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
      features: ['Sketch 1', 'Extrude 1', 'Fillet 1 [error]'],
      partCount: 1,
      parts: ['Part 1'],
    });
  });
});
