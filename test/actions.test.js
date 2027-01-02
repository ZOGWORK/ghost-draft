import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SEL = require('../src/selectors.js');
const createReader = require('../src/reader.js');
const createActions = require('../src/actions.js');

const html = readFileSync(new URL('./fixtures/part-studio.html', import.meta.url), 'utf8');

function setup(extra = '') {
  const dom = new JSDOM(html.replace('</div>\n', '</div>\n' + extra), { pretendToBeVisual: true });
  const { window } = dom;
  const doc = window.document;
  // jsdom has no layout: treat every element as visible
  Object.defineProperty(window.HTMLElement.prototype, 'offsetParent', { get() { return this.parentNode; } });
  const reader = createReader(doc, SEL);
  const gd = Object.assign(reader, createActions(doc, window, SEL, reader));
  return { window, doc, gd, dom };
}

/** Waits of the page take no time, and the clock moves on by them: a wait for something that never comes is over at once. */
let clockNow = 0;
function instant(window) {
  clockNow = Math.max(clockNow, Date.now());
  vi.spyOn(Date, 'now').mockImplementation(() => clockNow);
  window.setTimeout = (fn, ms) => { clockNow += ms || 0; fn(); };
}
afterEach(() => vi.restoreAllMocks());

/** Onshape-like list rows: a press on a row label toggles its "selected" class. */
function selectableRows(doc) {
  for (const label of doc.querySelectorAll(SEL.listItemLabel)) {
    label.addEventListener('click', () => label.closest(SEL.listItem).classList.toggle('selected'));
  }
}

describe('press', () => {
  it('dispatches on the element itself, not on an SVG child under the point', () => {
    const { doc, gd } = setup();
    const tool = gd.findTool('Boolean');
    tool.innerHTML = '<svg><use href="#x"></use></svg>';
    const seen = [];
    tool.addEventListener('mousedown', (e) => seen.push(e.target === tool));
    doc.elementFromPoint = () => tool.querySelector('use');
    gd.press(tool);
    expect(seen).toEqual([true]);
  });

  it('sends a right-button press with a contextmenu event', () => {
    const { gd } = setup();
    const tab = gd.findTab('Agent sandbox');
    const kinds = [];
    tab.addEventListener('contextmenu', (e) => kinds.push(e.button));
    gd.press(tab, { button: 2 });
    expect(kinds).toEqual([2]);
  });
});

describe('clearSelection', () => {
  it('toggles selected rows off until none is selected', async () => {
    const { doc, gd } = setup();
    selectableRows(doc);
    doc.querySelectorAll(SEL.listItem)[2].classList.add('selected');
    doc.querySelectorAll(SEL.listItem)[9].classList.add('selected');
    expect(await gd.clearSelection()).toBe(true);
    expect(doc.querySelectorAll('.os-list-item.selected')).toHaveLength(0);
  });
});

const mirrorDialog = `
<div class="feature-dialog">
  <div class="os-parameter-list-item"><label class="os-param-query-list-label">Entities to mirror</label>
    <div class="os-param-query-list os-param-selection-list">
      <li class="os-param-selection-list-entry">Part 2<span class="os-param-selection-list-entry-delete">×</span></li>
    </div></div>
  <div class="os-parameter-list-item"><label class="os-param-query-list-label">Mirror plane</label>
    <div class="os-param-query-list os-param-selection-list"></div></div>
  <div class="ns-dialog-button-ok"></div>
</div>`;

/** Onshape-like selection fields: pressing a field focuses it; pressing a row adds an entry there. */
function selectionFields(doc) {
  const fields = Array.from(doc.querySelectorAll('.os-param-selection-list'));
  for (const f of fields) {
    f.addEventListener('click', () => {
      fields.forEach((x) => x.classList.remove(SEL.selectionFocusClass));
      f.classList.add(SEL.selectionFocusClass);
    });
  }
  doc.addEventListener('click', (e) => {
    const del = e.target.closest && e.target.closest(SEL.selectionEntryDelete);
    if (del) del.closest(SEL.selectionEntry).remove();
  });
  for (const label of doc.querySelectorAll(SEL.listItemLabel)) {
    label.addEventListener('click', () => {
      const f = doc.querySelector('.' + SEL.selectionFocusClass);
      if (!f) return;
      const name = label.textContent.trim();
      const isPlane = ['Top', 'Front', 'Right'].includes(name);
      f.insertAdjacentHTML('beforeend',
        `<li class="os-param-selection-list-entry">${isPlane ? name + ' plane' : name}<span class="os-param-selection-list-entry-delete">×</span></li>`);
    });
  }
}

describe('dialog picks', () => {
  it('fills a selection field with exactly the rows asked for', async () => {
    const { doc, gd } = setup(mirrorDialog);
    selectionFields(doc);
    // Part 2 was pre-filled from an old selection and must go; Part 1 must land
    gd.press(doc.querySelector('.ns-dialog-button-ok')); // no-op handler, just proves nothing throws
    const picked = await gd.pickInto('Entities to mirror', 'Part 1');
    expect(picked).toEqual(['Part 1']);
    const plane = await gd.pickInto('Mirror plane', 'Right');
    expect(plane).toEqual(['Right plane']);
  });

  it('waits for a pick that shows late, and for one that is gone for a while (0.87.0)', async () => {
    const { window, doc, gd } = setup(mirrorDialog);
    const field = Array.from(doc.querySelectorAll('.os-param-selection-list'))[0];
    field.querySelectorAll('li').forEach((e) => e.remove());
    field.addEventListener('click', () => field.classList.add(SEL.selectionFocusClass));
    let clock = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    const other = Array.from(doc.querySelectorAll(SEL.listItem)).find((e) => e.querySelector(SEL.listItemName)?.textContent === 'Part 1');
    const second = other.cloneNode(true);
    second.querySelector(SEL.listItemName).textContent = 'Part 2';
    other.after(second);
    const pressed = {};
    window.setTimeout = (fn, ms) => {
      clock += ms || 0;
      // The first lands after 5 s and is gone from 5.2 to 8 s, as read live 2026-12-26; the second lands at once.
      const first = clock - pressed['Part 1'];
      const shown = [...((first >= 5000 && first < 5200) || first >= 8000 ? ['Part 1'] : []), ...(pressed['Part 2'] ? ['Part 2'] : [])];
      field.querySelectorAll('li').forEach((e) => e.remove());
      for (const n of shown) field.insertAdjacentHTML('beforeend', '<li class="os-param-selection-list-entry">' + n + '</li>');
      fn();
    };
    for (const row of doc.querySelectorAll(SEL.listItemLabel)) {
      row.addEventListener('click', () => { pressed[row.textContent.trim()] = clock; });
    }
    expect(await gd.pickInto('Entities to mirror', ['Part 1', 'Part 2'])).toEqual(['Part 1', 'Part 2']);
    expect(clock - pressed['Part 1']).toBeGreaterThanOrEqual(8000);
  });

  it('finds a field by a pattern when Onshape words its label differently', () => {
    const { gd } = setup(mirrorDialog.replace('Entities to mirror', 'Parts, surfaces, or curves to split'));
    expect(() => gd.dialogParam([/^Parts.* to split$/])).not.toThrow();
    expect(() => gd.dialogParam('Nope')).toThrow(/No field labelled Nope/);
  });
});

describe('massProperties', () => {
  it('reads Onshape automation attributes and closes the panel', async () => {
    const panel = `
      <button class="mass-properties" data-bs-original-title="Display mass and section properties"></button>
      <div class="feature-dialog mass-property-dialog" style="display:none">
        <li class="os-param-selection-list-entry">Part 1<span class="os-param-selection-list-entry-delete">×</span></li>
        <input class="os-param-number" data-automation-tooltip-text="Mass: ">
        <input class="os-param-number" data-automation-tooltip-text="Volume: 7999.99929 mm³">
        <input class="os-param-number" data-automation-tooltip-text="Surface area: 2799.99982 mm²">
        <input class="os-param-number" data-automation-tooltip-text="Center of mass x coordinate: 0 mm">
        <input class="os-param-number" data-automation-tooltip-text="Center of mass y coordinate: -12.5 mm">
        <input class="os-param-number" data-automation-tooltip-text="Center of mass z coordinate: 1 cm">
        <div class="ns-dialog-button-cancel"></div>
      </div>`;
    const { doc, window, gd } = setup(panel);
    selectableRows(doc);
    const dlg = doc.querySelector('.mass-property-dialog');
    let shown = false;
    Object.defineProperty(dlg, 'offsetParent', { get: () => (shown ? doc.body : null) });
    dlg.getClientRects = () => (shown ? [1] : []);
    doc.querySelector('.mass-properties').addEventListener('click', () => { shown = true; });
    dlg.querySelector('.ns-dialog-button-cancel').addEventListener('click', () => { shown = false; });
    const r = await gd.massProperties('Part 1');
    expect(r).toEqual({ ok: true, part: 'Part 1', volume: '7999.99929 mm³', area: '2799.99982 mm²', centre: [0, -12.5, 10] });
    expect(shown).toBe(false);
    expect(gd.quantity(r.volume)).toBeCloseTo(7999.99929, 5);
    expect(window).toBeTruthy();
  });
});

describe('constrain', () => {
  it('refuses a name that is not a constraint tool', async () => {
    const { doc, gd } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Front plane</div>');
    doc.querySelector('canvas') || doc.body.insertAdjacentHTML('beforeend', '<canvas></canvas>');
    const r = await gd.constrain('Extrude', [[0, 0]]);
    expect(r).toEqual({ ok: false, reason: 'Unknown constraint "Extrude"' });
  });
});

describe('notices', () => {
  it('reads the preview notice bubbles that are showing', () => {
    const { gd } = setup('<span class="osx-bubble-message">Selected tools and targets do not intersect.</span>');
    expect(gd.notices()).toEqual(['Selected tools and targets do not intersect.']);
    expect(SEL.noIntersectPattern.test(gd.notices()[0])).toBe(true);
  });
});

describe('pointAt', () => {
  // A canvas whose presses set the readout with take(x, y), and Space clears it when spaceDrops. The clock runs on by
  // what is slept, so that waits can be read off it.
  const canvasPage = (take, spaceDrops = true) => {
    const page = setup('<canvas></canvas><div class="primary-measurements"></div>');
    const { window, doc } = page;
    const canvas = doc.querySelector('canvas');
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 400 });
    const out = doc.querySelector('.primary-measurements');
    let now = 1e6;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    window.setTimeout = (fn, ms) => { now += ms || 0; Promise.resolve().then(fn); };
    const presses = [];
    canvas.addEventListener('click', (e) => {
      presses.push({ x: e.clientX, y: e.clientY, at: now });
      out.textContent = take(e.clientX, e.clientY, presses);
    });
    const keys = [];
    doc.addEventListener('keydown', (e) => {
      keys.push(e.key);
      if (e.key === ' ' && spaceDrops) out.textContent = '';
    });
    return { ...page, presses, keys, vp: { el: canvas, cx: 500, cy: 200 }, clock: () => now };
  };
  afterEach(() => vi.restoreAllMocks());

  it('lets go with Space, without a second press', async () => {
    const { gd, vp, presses, keys } = canvasPage(() => 'Point:1.000mm2.000mm0.000mm');
    expect(await gd.pointAt(vp, 10, 10)).toEqual([1, 2, 0]);
    expect(presses.length).toBe(1);
    expect(keys).toEqual([' ', 'Escape']);
  });

  it('waits for an answer by how fast the last ones came, and the whole time again after several without (0.84.0)', async () => {
    let answer = true;
    const { gd, vp, clock } = canvasPage(() => (answer ? 'Point:1.000mm2.000mm0.000mm' : ''));
    const silent = async () => {
      answer = false;
      const from = clock();
      expect(await gd.pointAt(vp, 10, 10)).toBe(null);
      answer = true;
      return clock() - from;
    };
    // Nothing known of this tab yet.
    expect(await silent()).toBeGreaterThan(2500);
    for (let i = 0; i < 8; i++) expect(await gd.pointAt(vp, 10, 10)).toEqual([1, 2, 0]);
    expect(await silent()).toBeLessThan(2000);
    for (let i = 0; i < 4; i++) await silent();
    expect(await silent()).toBeGreaterThan(2500);
  });

  it('keeps a constraint press off the icons of the point read just before (0.84.0)', async () => {
    const { doc, gd, vp, presses } = canvasPage((x) => (x === 510 ? 'Point:1.000mm2.000mm0.000mm' : ''));
    doc.body.insertAdjacentHTML('beforeend', '<div class="feature-dialog">Sketch 1 Sketch plane Front plane</div>');
    const tool = gd.findTool('Boolean');
    tool.setAttribute('data-bs-original-title', 'Vertical (v)');
    await gd.pointAt(vp, 10, 10);
    await gd.constrain('Vertical', [[10, -30]]);
    expect(presses.map((p) => [p.x, p.y])).toEqual([[510, 210], [510, 170]]);
    expect(presses[1].at - presses[0].at).toBeGreaterThanOrEqual(1300);
  });

  it('lets go of what is still selected before it presses, so an earlier point is not read again (0.76.0)', async () => {
    // As Onshape does: the readout changes some time after the press, and shows the earlier selection until then.
    const { window, doc, gd, vp } = canvasPage(() => out.textContent);
    const out = doc.querySelector('.primary-measurements');
    out.textContent = 'Point:60.000mm30.000mm0.000mm';
    vp.el.addEventListener('click', () => window.setTimeout(() => { out.textContent = 'Point:30.000mm30.000mm0.000mm'; }, 230));
    expect(await gd.pointAt(vp, 10, 10)).toEqual([30, 30, 0]);
  });

  it('reads nothing when what is selected stays selected (0.76.0)', async () => {
    const { doc, gd, vp, presses } = canvasPage(() => 'Point:1.000mm2.000mm0.000mm', false);
    doc.querySelector('.primary-measurements').textContent = 'Point:60.000mm30.000mm0.000mm';
    expect(await gd.pointAt(vp, 10, 10)).toBe(null);
    expect(presses.length).toBe(0);
  });

  it('presses once more, not as a double press, where Space leaves the selection', async () => {
    const { gd, vp, presses } = canvasPage((x, y, all) => (all.length % 2 ? 'Point:1.000mm2.000mm0.000mm' : ''), false);
    expect(await gd.pointAt(vp, 10, 10)).toEqual([1, 2, 0]);
    expect(presses.length).toBe(2);
    expect(presses[1].at - presses[0].at).toBeGreaterThanOrEqual(550);
  });

  it('gives up early when the press took something else, and waits in full for a readout that never comes', async () => {
    const line = canvasPage(() => 'Length:20.000mm');
    let from = line.clock();
    expect(await line.gd.pointAt(line.vp, 10, 10)).toBe(null);
    expect(line.clock() - from).toBeLessThan(1500);
    vi.restoreAllMocks();
    const none = canvasPage(() => '');
    from = none.clock();
    expect(await none.gd.pointAt(none.vp, 10, 10)).toBe(null);
    expect(none.clock() - from).toBeGreaterThanOrEqual(2500);
  });

  it('waits for the constraint icons of a press close by, not of one further away (0.64.0)', async () => {
    const { gd, vp, presses } = canvasPage(() => 'Point:1.000mm2.000mm0.000mm');
    await gd.pointAt(vp, 0, 0);
    await gd.pointAt(vp, 0, -30);
    await gd.pointAt(vp, 200, -30);
    expect(presses[1].at - presses[0].at).toBeGreaterThanOrEqual(1300);
    expect(presses[2].at - presses[1].at).toBeLessThan(1000);
  });

  it('parses the selection readout and presses the point again to deselect it', async () => {
    const { window, doc, gd } = setup('<canvas></canvas><div class="primary-measurements"></div>');
    const canvas = doc.querySelector('canvas');
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 400 });
    const out = doc.querySelector('.primary-measurements');
    let presses = 0;
    canvas.addEventListener('click', () => {
      presses += 1;
      out.textContent = presses % 2 ? 'Point:0.000mm-51.462mm-31.187mm' : '';
    });
    const vp = { el: canvas, cx: 500, cy: 200 };
    instant(window);
    expect(await gd.pointAt(vp, 10, 10)).toEqual([0, -51.462, -31.187]);
    expect(presses).toBe(2);
    // On the view cube, upper right, nothing is pressed: that would turn the view.
    expect(await gd.pointAt(vp, 420, -150)).toBe(null);
    expect(presses).toBe(2);
  });
});

const dialogHtml = `<div class="feature-dialog">Fillet 1
  <div class="os-parameter-list-item"><div class="os-param-tabs"><div class="option">Edge</div><div class="option">Full round</div></div></div>
  <div class="os-parameter-list-item"><label class="os-param-query-list-label">Entities to fillet</label><div class="os-param-selection-list"></div></div>
  <div class="os-parameter-list-item"><span class="os-param-label">Radius</span><input class="os-param-number" value="0.2 in"></div>
  <div class="os-parameter-list-item"><label><input type="checkbox"><span class="os-param-checkbox-label">Tangent propagation</span></label></div>
</div>`;

describe('describeDialog and fill', () => {
  it('lists any dialog\'s fields with their kinds', () => {
    const { gd } = setup(dialogHtml);
    expect(gd.describeDialog()).toEqual([
      { label: '', kind: 'choice', options: ['Edge', 'Full round'] },
      { label: 'Entities to fillet', kind: 'selection', value: [] },
      { label: 'Radius', kind: 'number', value: '0.2 in' },
      { label: 'Tangent propagation', kind: 'checkbox', value: false },
    ]);
  });

  it('fills a number, a checkbox and an unlabelled choice', async () => {
    const { window, doc, gd } = setup(dialogHtml);
    instant(window);
    // A dispatched click toggles a checkbox by itself, as in a browser
    const chosen = [];
    for (const o of doc.querySelectorAll('.option')) o.addEventListener('click', () => {
      o.classList.add(SEL.activeOptionClass);
      chosen.push(o.textContent);
    });
    expect(await gd.fill('Radius', 2)).toBe('2 mm');
    expect(await gd.fill('Tangent propagation', true)).toBe(true);
    expect(await gd.fill('type', 'Full round')).toBe('Full round');
    expect(chosen).toEqual(['Full round']);
  });
});

describe('notices', () => {
  it('ignores a bubble that was already showing with the same text', () => {
    const { doc, gd } = setup('<span class="osx-bubble-message">Selected tools and targets do not intersect.</span>');
    const old = doc.querySelector('.osx-bubble-message');
    expect(gd.notices(new Map([[old, old.textContent]]))).toEqual([]);
    old.textContent = 'Something new';
    expect(gd.notices(new Map([[old, 'Selected tools and targets do not intersect.']]))).toEqual(['Something new']);
  });
});

describe('sketch names', () => {
  it('reads the open sketch name even when it was renamed', () => {
    expect(SEL.sketchDialogPattern.exec('Base profile Sketch plane Top plane ×')[1]).toBe('Base profile');
    expect(SEL.sketchDialogPattern.exec('Sketch 12 Sketch plane Front plane')[1]).toBe('Sketch 12');
  });
});

describe('feature actions on failure (Loopy review)', () => {
  it('cancel the dialog they opened when a field is missing, and report ok: false', async () => {
    const { window, doc, gd } = setup();
    instant(window);
    // Pressing Boolean opens a dialog that has no "Tools" field; its Cancel closes it
    gd.findTool('Boolean').addEventListener('click', () => {
      doc.body.insertAdjacentHTML('beforeend', '<div class="feature-dialog">Boolean 1'
        + '<div class="os-parameter-list-item"><span class="os-param-label">Radius</span></div>'
        + '<button class="ns-dialog-button-cancel"></button></div>');
      doc.querySelector('.ns-dialog-button-cancel').addEventListener('click', () => doc.querySelector('.feature-dialog').remove());
    });
    const r = await gd.boolean({ parts: ['Part 1'] });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/Tools/);
    expect(r.cancelled).toBe(true);
    expect(gd.openDialog()).toBeFalsy();
  });

  it('cancel the dialog when Onshape keeps it open after OK', async () => {
    const { window, doc, gd } = setup();
    let elapsed = 0;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => elapsed);
    window.setTimeout = (fn, ms) => { elapsed += ms; fn(); };
    // OK does nothing (a rejected feature); Cancel closes the dialog
    gd.findTool('Boolean').addEventListener('click', () => {
      doc.body.insertAdjacentHTML('beforeend', '<div class="feature-dialog">Boolean 1'
        + '<div class="os-parameter-list-item"><label class="os-param-query-list-label">Tools</label>'
        + '<div class="os-param-selection-list"><div class="os-param-selection-list-entry">Part 1</div></div></div>'
        + '<button class="ns-dialog-button-ok"></button><button class="ns-dialog-button-cancel"></button></div>');
      doc.querySelector('.ns-dialog-button-cancel').addEventListener('click', () => doc.querySelector('.feature-dialog').remove());
    });
    const r = await gd.boolean({ parts: ['Part 1'] }).finally(() => clock.mockRestore());
    expect(elapsed).toBeLessThan(12000);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/did not accept/);
    expect(r.cancelled).toBe(true);
    expect(gd.openDialog()).toBeFalsy();
  });
});

describe('drop-down fields', () => {
  it('are named by their data-display-tooltip and filled by pressing the choice row', async () => {
    const { window, doc, gd } = setup('<div class="feature-dialog">Plane 1'
      + '<div class="os-parameter-list-item"><osx-select data-display-tooltip="Plane type">'
      + '<span class="os-select-toggle"><span class="os-select-match-text">Offset</span></span></osx-select></div>'
      + '<ul><li class="os-select-choices-row">Offset</li><li class="os-select-choices-row">Mid plane</li></ul></div>');
    instant(window);
    for (const li of doc.querySelectorAll('li')) {
      li.addEventListener('click', () => { doc.querySelector('.os-select-match-text').textContent = li.textContent; });
    }
    expect(gd.describeDialog()).toEqual([{ label: 'Plane type', kind: 'list', value: 'Offset' }]);
    expect(await gd.fill('Plane type', 'Mid plane')).toBe('Mid plane');
  });
});

describe('constraint icons (Loopy review)', () => {
  it('a failed restore does not replace the drawing step\'s own error', async () => {
    const { window, doc, gd } = setup('<div class="feature-dialog">Sketch 3 Sketch plane Top plane'
      + '<div class="os-parameter-list-item"><label><input type="checkbox" checked>'
      + '<span class="os-param-checkbox-label">Show constraints</span></label></div></div>');
    instant(window);
    // Unchecking re-renders the row without its label, so restoring cannot find it
    doc.querySelector('input[type="checkbox"]').addEventListener('click', () => {
      doc.querySelector('.os-param-checkbox-label').remove();
    });
    await expect(gd.rectangle({ width: 10, height: 5 })).rejects.toThrow(/No 3D viewport/);
  });
});

describe('chooseOption (Loopy review)', () => {
  it('fails when the choice is never seen active', async () => {
    const { window, gd } = setup('<div class="feature-dialog">Extrude 1<div class="os-param-tabs">'
      + '<div class="option os-active">Add</div><div class="option">New</div></div></div>');
    instant(window);
    await expect(gd.chooseOption('New')).rejects.toThrow(/did not stay chosen/);
  });
  it('succeeds once the option is active', async () => {
    const { window, doc, gd } = setup('<div class="feature-dialog">Extrude 1<div class="os-param-tabs">'
      + '<div class="option os-active">Add</div><div class="option">New</div></div></div>');
    instant(window);
    const [add, nw] = doc.querySelectorAll('.option');
    nw.addEventListener('click', () => { add.classList.remove('os-active'); nw.classList.add('os-active'); });
    expect(await gd.chooseOption('New')).toBe('New');
  });
});

it('does not treat two missing part counts as proof the count stayed the same', async () => {
  const { window, doc, gd } = setup();
  instant(window);
  doc.querySelector('.os-parts-heading-item').remove();
  gd.findTool('Extrude').addEventListener('click', () => {
    doc.body.insertAdjacentHTML('beforeend', '<div class="feature-dialog"><button class="ns-dialog-button-ok"></button></div>');
    doc.querySelector('.ns-dialog-button-ok').addEventListener('click', () => {
      gd.openDialog().remove();
      doc.querySelector(SEL.featuresTitle).textContent = 'Features (8)';
      doc.body.insertAdjacentHTML('beforeend', '<div class="os-list-item ns-user-feature"><span class="os-list-item-name">Extrude 2</span></div>');
    });
  });
  const result = await gd.feature('Extrude', {}, { parts: 'same' });
  expect(result.made).toEqual(['Extrude 2']);
  expect(result.ok).toBe(false);
});

describe('selection integrity', () => {
  it('rejects duplicate rendered names before pressing either one', async () => {
    const { doc, gd } = setup();
    const row = gd.findFeature('Top');
    row.after(row.cloneNode(true));
    await expect(gd.revealRow('Top')).rejects.toThrow(/Multiple rendered/);
    expect(doc.querySelector('.selected')).toBeNull();
  });

  it('refuses an unfocused field without selecting a row', async () => {
    const { window, gd } = setup(mirrorDialog);
    instant(window);
    const click = vi.fn();
    gd.rowLabel('Top').addEventListener('click', click);
    await expect(gd.pickInto('Mirror plane', 'Top')).rejects.toThrow(/focus/);
    expect(click).not.toHaveBeenCalled();
  });

  it('detects an unwanted selection that survived removal', async () => {
    const { window, doc, gd } = setup(mirrorDialog);
    instant(window);
    selectionFields(doc);
    doc.querySelector(SEL.selectionEntryDelete).addEventListener('click', (e) => e.stopPropagation());
    await expect(gd.pickInto('Entities to mirror', 'Part 1')).rejects.toThrow(/Unexpected selections: Part 2/);
  });

  it('detects a previous pick displaced by a later one', async () => {
    const { window, doc, gd } = setup(mirrorDialog);
    instant(window);
    selectionFields(doc);
    gd.rowLabel('Right').addEventListener('click', () => {
      gd.dialogParam('Mirror plane').querySelector(SEL.selectionEntry).remove();
    });
    await expect(gd.pickInto('Mirror plane', ['Top', 'Right'])).rejects.toThrow(/lost "Top"/);
  });
});

describe('generic dialog read-back', () => {
  it('rejects inactive choices, ignored checkbox changes and nonboolean input', async () => {
    const { window, doc, gd } = setup(dialogHtml);
    instant(window);
    await expect(gd.fill('type', 'Edge')).rejects.toThrow(/did not retain/);
    doc.querySelector(SEL.checkboxInput).addEventListener('click', (e) => e.preventDefault());
    await expect(gd.fill('Tangent propagation', true)).rejects.toThrow(/did not retain/);
    await expect(gd.fill('Tangent propagation', 'false')).rejects.toThrow(/boolean/);
  });

  it('cancels before OK if a later update resets a verified control', async () => {
    const { window, doc, gd } = setup();
    const ok = vi.fn();
    gd.findTool('Fillet').addEventListener('click', () => {
      doc.body.insertAdjacentHTML('beforeend', dialogHtml);
      const dialog = gd.openDialog();
      dialog.insertAdjacentHTML('beforeend', '<button class="ns-dialog-button-ok"></button><button class="ns-dialog-button-cancel"></button>');
      dialog.querySelector(SEL.dialogOk).addEventListener('click', ok);
      dialog.querySelector(SEL.dialogCancel).addEventListener('click', () => dialog.remove());
    });
    window.setTimeout = (fn, ms) => {
      if (ms === 800) doc.querySelector(SEL.checkboxInput).checked = false;
      fn();
    };
    const result = await gd.feature('Fillet', { 'Tangent propagation': true });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/did not retain/);
    expect(ok).not.toHaveBeenCalled();
    expect(gd.openDialog()).toBeFalsy();
  });
});

describe('numeric dialog read-back', () => {
  it.each([
    [25.4, 'Radius: 1 in'], ['2 ft', '609.6 mm'], ['.5 m', '50 cm'],
    ['180 deg', Math.PI + ' rad'], ['-45 deg', '-45\u00b0'], ['8', '8.0'],
    ['#thickness / 2', 'Radius: #thickness / 2'], ['2', '2 mm'], ['2', 'Radius: 2 in'],
  ])('accepts %s when the committed value is %s', async (requested, actual) => {
    const { doc, window, gd } = setup(dialogHtml);
    instant(window);
    doc.querySelector(SEL.numberField).setAttribute(SEL.automationText, actual);
    expect(await gd.setNumber('Radius', requested)).toBe(actual);
  });

  it.each([
    [2, 'Radius: 3 mm'], [2, '2 deg'], ['2', '3 mm'], ['2', '2.5 in'], [0, '0.00001 mm'],
    [2, 'Other: 2 mm'], [1, '1 mm extra'], ['#width', '#height'],
  ])('refuses %s when the page shows %s', async (requested, actual) => {
    const { doc, window, gd } = setup(dialogHtml);
    instant(window);
    doc.querySelector(SEL.numberField).setAttribute(SEL.automationText, actual);
    await expect(gd.fill('Radius', requested)).rejects.toThrow(/did not retain/);
  });

  it('rejects nonfinite and missing inputs before typing', async () => {
    const { doc, gd } = setup(dialogHtml);
    for (const value of [Infinity, NaN, null, undefined, '', '1e999 mm', '1e-999 mm', 'Infinity mm', 'NaN']) {
      await expect(gd.setNumber('Radius', value)).rejects.toThrow();
    }
    expect(doc.querySelector(SEL.numberField).value).toBe('0.2 in');
  });

  it('reads a replacement input instead of the detached original', async () => {
    const { doc, window, gd } = setup(dialogHtml);
    instant(window);
    const input = doc.querySelector(SEL.numberField);
    input.addEventListener('change', () => {
      const copy = input.cloneNode();
      copy.value = '12 mm';
      input.replaceWith(copy);
    });
    await expect(gd.setNumber('Radius', 2)).rejects.toThrow(/saw 12 mm/);
  });

  it.each([['focused', true], ['not the active window', false]])('focuses and blurs the box once when the page is %s', async (_, active) => {
    const { doc, window, gd } = setup(dialogHtml);
    instant(window);
    const input = doc.querySelector(SEL.numberField);
    // A browser sends no focus or blur event while another window is active.
    if (!active) input.focus = input.blur = () => {};
    const seen = [];
    for (const type of ['focus', 'blur']) input.addEventListener(type, () => seen.push(type));
    await gd.setNumber('Radius', 2);
    expect(seen).toEqual(['focus', 'blur']);
  });

  it.each(['Extrude', 'Fillet'])('cancels %s if the size changes during preview', async (tool) => {
    const { doc, window, gd } = setup();
    const ok = vi.fn();
    const extrude = tool === 'Extrude';
    if (extrude) selectableRows(doc);
    gd.findTool(tool).addEventListener('click', () => {
      doc.body.insertAdjacentHTML('beforeend', extrude ? dialogHtml.replace('Radius', 'Depth') : dialogHtml);
      const dialog = gd.openDialog();
      dialog.insertAdjacentHTML('beforeend', '<button class="ns-dialog-button-ok"></button><button class="ns-dialog-button-cancel"></button>');
      dialog.querySelector(SEL.dialogOk).addEventListener('click', ok);
      dialog.querySelector(SEL.dialogCancel).addEventListener('click', () => dialog.remove());
    });
    window.setTimeout = (fn, ms) => {
      if (ms === (extrude ? 1200 : 800)) doc.querySelector(SEL.numberField).value = '42 mm';
      fn();
    };
    const result = extrude ? await gd.extrude({ sketch: 'Sketch 1', depth: 2 }) : await gd.feature(tool, { Radius: 2 });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/saw 42 mm/);
    expect(ok).not.toHaveBeenCalled();
    expect(gd.openDialog()).toBeFalsy();
  });
});

describe('stale selection preflight', () => {
  it.each([
    ['newSketch', 'Top'], ['extrude', { sketch: 'Sketch 1', depth: 3 }],
    ['revolve', { sketch: 'Sketch 1', axisAt: [0, 15] }], ['mirror', { parts: 'Part 1', plane: 'Top' }],
    ['split', { parts: 'Part 1', plane: 'Top' }], ['boolean', { parts: ['Part 1'] }],
    ['fillet', { edgesAt: [[0, 10]], radius: 1 }], ['shell', { parts: 'Part 1', thickness: 1 }],
    ['feature', 'Extrude'], ['editFeature', 'Sketch 1'], ['massProperties', 'Part 1'],
  ])('stops %s when a previous row stays selected', async (action, arg) => {
    const { doc, window, gd } = setup();
    instant(window);
    const stale = gd.findFeature('Right');
    stale.classList.add('selected');
    const clicks = [];
    doc.addEventListener('click', (e) => clicks.push(e.target.closest(SEL.listItem)));
    const result = await gd[action](arg);
    expect(result).toMatchObject({ ok: false, selectionBlocked: true });
    expect(clicks).toHaveLength(3);
    expect(clicks.every((r) => r === stale)).toBe(true);
    expect(gd.openDialog()).toBeFalsy();
  });

  it('does not measure a combined volume if a viewport selection survives Escape', async () => {
    const { doc, window, gd } = setup('<div class="primary-measurements">Edge selected</div>');
    instant(window);
    const click = vi.fn();
    doc.addEventListener('click', click);
    const result = await gd.massProperties('Part 1');
    expect(result).toMatchObject({ part: 'Part 1', ok: false, selectionBlocked: true });
    expect(click).not.toHaveBeenCalled();
  });
});

describe('read-only dialog diagnostics', () => {
  it('returns null without a visible feature dialog and ignores mass panels', () => {
    const { gd } = setup('<div class="feature-dialog mass-property-dialog"></div>');
    expect(gd.inspectDialog()).toBeNull();
  });

  it('reports active choices, ambiguity, duplicates and notices without dispatching input', () => {
    const { doc, gd } = setup(dialogHtml + '<div class="osx-bubble-message">Preview warning</div>');
    const click = vi.fn();
    doc.addEventListener('click', click);
    const dialog = gd.openDialog();
    dialog.querySelector('.option').classList.add('os-active');
    dialog.insertAdjacentHTML('beforeend', '<div class="os-param-tabs">' +
      '<div class="option os-active">New</div><div class="option os-active">Add</div></div>' +
      '<div class="os-parameter-list-item"><span class="os-param-label">Radius</span></div>');
    const before = doc.body.innerHTML;
    const report = gd.inspectDialog();
    expect(report.fields).toEqual(gd.describeDialog());
    expect(report.choices).toEqual([
      { options: ['Edge', 'Full round'], active: ['Edge'] },
      { options: ['New', 'Add'], active: ['New', 'Add'] },
    ]);
    expect(report.duplicateLabels).toEqual(['Radius']);
    expect(report.notices).toEqual(['Preview warning']);
    expect(JSON.parse(JSON.stringify(report))).toEqual(report);
    expect(doc.body.innerHTML).toBe(before);
    expect(click).not.toHaveBeenCalled();
    dialog.querySelector('.option').classList.remove('os-active');
    expect(gd.inspectDialog().choices[0].active).toEqual([]);
    expect(report.choices[0].active).toEqual(['Edge']);
  });

  it.each(['missing', 'ignored'])('retains the original failure if Cancel is %s', async (mode) => {
    const { window, doc, gd } = setup();
    let elapsed = 0;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => elapsed);
    window.setTimeout = (fn, ms) => { elapsed += ms; fn(); };
    gd.findTool('Boolean').addEventListener('click', () => {
      doc.body.insertAdjacentHTML('beforeend', dialogHtml);
      if (mode === 'ignored') gd.openDialog().insertAdjacentHTML('beforeend', '<button class="ns-dialog-button-cancel"></button>');
    });
    const result = await gd.boolean({ parts: ['Part 1'] }).finally(() => clock.mockRestore());
    expect(result.reason).toMatch(/Tools/);
    expect(result.cancelled).toBe(false);
    expect(result.cleanupError).toMatch(/Cancel/);
    expect(result.diagnostics.fields).toEqual(gd.describeDialog());
    expect(gd.openDialog()).toBeTruthy();
  });
});

describe('standalone action ownership', () => {
  it.each([
    ['newSketch', 'Top'], ['extrude', { sketch: 'Sketch 1', depth: 5 }], ['revolve', {}],
    ['mirror', {}], ['split', {}], ['boolean', {}], ['fillet', {}], ['shell', {}],
    ['feature', 'Extrude'], ['editFeature', 'Sketch 1'], ['renameFeature', 'Sketch 1', 'Test'],
    ['createPartStudio', 'Test'], ['setUnits'], ['renameTab', 'Agent sandbox', 'Test'], ['massProperties', 'Part 1'],
  ])('leaves a pre-existing sketch untouched before %s', async (action, ...args) => {
    const { doc, gd } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane' +
      '<button class="ns-dialog-button-cancel"></button></div>');
    const prior = gd.openDialog();
    const input = vi.fn();
    for (const event of ['pointerdown', 'keydown', 'click', 'contextmenu']) doc.addEventListener(event, input);
    const result = await gd[action](...args);
    expect(result).toMatchObject({ ok: false, dialogBlocked: true, cancelled: false });
    expect(input).not.toHaveBeenCalled();
    expect(gd.openDialog()).toBe(prior);
    expect(gd.actionInProgress()).toBeNull();
    expect(await gd.sketchState()).toBe('underdefined');
  });

  it('releases the lock on a thrown exception and never queues an overlapping request', async () => {
    const { gd } = setup();
    const first = gd.renameFeature('Absent row', 'Test');
    expect(gd.actionInProgress()).toBe('renameFeature');
    const second = gd.massProperties('Part 1');
    await expect(first).rejects.toThrow(/No row/);
    expect(await second).toMatchObject({ ok: false, busy: true });
    expect(gd.actionInProgress()).toBeNull();
    const later = await gd.createPartStudio('Agent sandbox');
    expect(later.reason).toMatch(/already exists/);
  });
});

describe('ambiguous dialog controls', () => {
  it('rejects duplicate fields even if an unlabelled option matches the submitted value', async () => {
    const { doc, gd } = setup(dialogHtml);
    const field = gd.dialogParam('Radius');
    field.after(field.cloneNode(true));
    const click = vi.fn();
    doc.addEventListener('click', click);
    await expect(gd.fill('Radius', 'Edge')).rejects.toThrow(/Multiple visible fields/);
    const re = /^Radius$/g;
    re.lastIndex = 2;
    expect(() => gd.dialogParam(re)).toThrow(/Multiple visible fields/);
    expect(re.lastIndex).toBe(2);
    expect(click).not.toHaveBeenCalled();
  });

  it('deduplicates equivalent labels on one row and excludes a hidden second row', () => {
    const { gd } = setup(dialogHtml);
    const field = gd.dialogParam('Radius');
    field.querySelector('input').setAttribute('data-display-tooltip', 'Radius');
    const copy = field.cloneNode(true);
    Object.defineProperty(copy, 'offsetParent', { get: () => null });
    field.after(copy);
    expect(gd.dialogParam(['Radius', /^Rad/])).toBe(field);
  });

  it('rejects competing option groups and duplicate options before pressing either one', async () => {
    const { doc, gd } = setup(dialogHtml);
    const group = doc.querySelector(SEL.paramTabs);
    const extra = group.cloneNode(true);
    gd.openDialog().append(extra);
    const click = vi.fn();
    doc.addEventListener('click', click);
    await expect(gd.fill('type', 'Edge')).rejects.toThrow(/Multiple choice groups/);
    extra.remove();
    group.append(group.firstElementChild.cloneNode(true));
    await expect(gd.fill('type', 'Edge')).rejects.toThrow(/Multiple visible options/);
    expect(click).not.toHaveBeenCalled();
  });

  it('does not substitute a separately labelled option group for a misspelled label', async () => {
    const { doc, gd } = setup(dialogHtml);
    doc.querySelector(SEL.dialogParamItem).insertAdjacentHTML('afterbegin', '<span class="os-param-label">Style</span>');
    await expect(gd.fill('typo', 'Edge')).rejects.toThrow(/No field labelled/);
  });

  it('fills an unlabelled option group outside a parameter row', async () => {
    const { doc, gd, window } = setup('<div class="feature-dialog"><div class="os-param-tabs">' +
      '<div class="option">New</div></div></div>');
    instant(window);
    const option = doc.querySelector(SEL.paramOption);
    option.onclick = () => option.classList.add(SEL.activeOptionClass);
    expect(await gd.fill('operation', 'New')).toBe('New');
  });
});

describe('generic viewport selection checks', () => {
  function page() {
    const { doc, window, gd } = setup(mirrorDialog + '<canvas></canvas>');
    selectionFields(doc);
    instant(window);
    const canvas = doc.querySelector('canvas');
    canvas.getBoundingClientRect = () => ({ left: 10, top: 20, width: 400, height: 200 });
    const list = gd.dialogParam('Entities to mirror').querySelector(SEL.selectionList);
    const add = (name) => {
      const entry = doc.createElement('li');
      entry.className = 'os-param-selection-list-entry';
      entry.textContent = name;
      list.append(entry);
    };
    return { doc, window, gd, canvas, list, add };
  }

  it('clears a stale point-only field, checks the new name and resolves coordinates from the canvas', async () => {
    const { gd, canvas, add } = page();
    const clicks = [];
    canvas.onclick = (event) => {
      clicks.push([event.clientX, event.clientY]);
      add('Edge of Axle');
    };
    expect(await gd.fill('Entities to mirror', { at: [-5, 12], expect: 'Edge of Axle' })).toEqual(['Edge of Axle']);
    expect(clicks).toEqual([[205, 132]]);
  });

  it('keeps named rows and multiple equal labels with separate picks', async () => {
    const { gd, canvas, add } = page();
    canvas.onclick = () => add('Edge');
    const result = await gd.fill('Entities to mirror', ['Part 1', { at: [0, 2] }, { at: [2, 0] }]);
    expect(result).toEqual(['Part 1', 'Edge', 'Edge']);
  });

  it.each([null, 4, { at: [0] }, { at: [NaN, 2] }, { at: [200, 0] }, { at: [0, -100] },
    { at: [0, 0], expect: '' }])('validates all picks before changing the field for %j', async (bad) => {
    const { gd, doc, list } = page();
    const click = vi.fn();
    doc.addEventListener('click', click);
    await expect(gd.fill('Entities to mirror', ['Part 1', bad])).rejects.toThrow(/selection/i);
    expect(click).not.toHaveBeenCalled();
    expect(list.textContent).toContain('Part 2');
  });

  it.each(['miss', 'wrong', 'multiple', 'displaced'])('refuses a %s pick', async (fault) => {
    const { gd, canvas, list, add } = page();
    canvas.onclick = () => {
      if (fault === 'displaced') list.replaceChildren();
      if (fault === 'multiple') add('Extra');
      if (fault !== 'miss') add(fault === 'wrong' ? 'Wrong' : 'Edge');
    };
    await expect(gd.fill('Entities to mirror', ['Part 1', { at: [10, 10], expect: 'Edge' }]))
      .rejects.toThrow(fault === 'miss' ? /selection in Entities to mirror: nothing was picked/ : /selection/);
  });

  it.each(['resize', 'focus'])('stops before clicking if %s changes during hover', async (fault) => {
    const { gd, canvas, list } = page();
    const click = vi.fn();
    canvas.onclick = click;
    canvas.onmousemove = () => {
      if (fault === 'focus') list.classList.remove(SEL.selectionFocusClass);
      else canvas.getBoundingClientRect = () => ({ left: 20, top: 20, width: 380, height: 200 });
    };
    await expect(gd.fill('Entities to mirror', { at: [0, 0] })).rejects.toThrow(/focus|Viewport/);
    expect(click).not.toHaveBeenCalled();
  });

  it('cancels a generic feature when a previously accepted row changes during preview', async () => {
    const { doc, window, gd } = setup();
    const ok = vi.fn();
    gd.findTool('Mirror').onclick = () => {
      doc.body.insertAdjacentHTML('beforeend', mirrorDialog);
      selectionFields(doc);
      const dialog = gd.openDialog();
      dialog.querySelector(SEL.dialogOk).onclick = ok;
      dialog.insertAdjacentHTML('beforeend', '<button class="ns-dialog-button-cancel"></button>');
      dialog.querySelector(SEL.dialogCancel).onclick = () => dialog.remove();
    };
    window.setTimeout = (fn, ms) => {
      if (ms === 800) doc.querySelector(SEL.selectionEntry).textContent = 'Part 3';
      fn();
    };
    const result = await gd.feature('Mirror', { 'Entities to mirror': 'Part 1', 'Mirror plane': 'Top' });
    expect(result.reason).toMatch(/Selection changed/);
    expect(result.cancelled).toBe(true);
    expect(result.set['Entities to mirror']).toEqual(['Part 1']);
    expect(result.diagnostics.fields[0].value).toEqual(['Part 3']);
    expect(ok).not.toHaveBeenCalled();
  });
});

describe('dialog numbers and placement (0.18.0)', () => {
  const translate = `<div class="feature-dialog">Transform 1
  <div class="os-parameter-list-item"><span class="os-param-label">X translation: 0 mm</span><input class="os-param-number" value="0 mm"></div>
  </div>`;

  it('finds and reports a number field whose label shows its value', () => {
    const { gd } = setup(translate);
    expect(gd.describeDialog()).toEqual([{ label: 'X translation', kind: 'number', value: '0 mm' }]);
    expect(gd.dialogParam('X translation')).toBeTruthy();
  });

  it('commits a dialog number by leaving the field, never with Enter', async () => {
    const { doc, window, gd } = setup(dialogHtml);
    instant(window);
    const input = doc.querySelector(SEL.numberField);
    const keys = [];
    input.addEventListener('keydown', (e) => keys.push(e.key));
    input.setAttribute(SEL.automationText, '5 mm');
    expect(await gd.setNumber('Radius', 5)).toBe('5 mm');
    expect(keys).toEqual([]);
  });

  it('refuses a placement without a full center or numeric sizes, before touching the canvas', async () => {
    const sketch = '<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>';
    const { doc, gd } = setup(sketch);
    const pressed = [];
    doc.addEventListener('mousedown', () => pressed.push(1));
    for (const bad of [{ width: 2, height: 3, center: [1] }, { width: '2 mm', height: 3, center: [0, 0] }, { width: 0, height: 3, center: [0, 0] }]) {
      expect((await gd.rectangle(bad)).reason).toMatch(/center needs/);
    }
    expect((await gd.circle({ diameter: -1, center: [0, 0] })).reason).toMatch(/center needs/);
    expect(pressed).toEqual([]);
  });

  it('needs an open sketch to measure the view', async () => {
    const { gd } = setup();
    expect(await gd.sketchFrame()).toMatchObject({ ok: false, reason: expect.stringMatching(/Open a sketch/) });
  });
});

describe('value boxes (Loopy review)', () => {
  it('never types into a value box that keeps changing, and undoes the dimension it opened', async () => {
    const page = '<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>' +
      '<div class="tool" data-bs-original-title="Dimension (d)"></div><canvas></canvas>';
    const { doc, window, gd } = setup(page);
    instant(window);
    const undone = [];
    gd.findTool('Undo').addEventListener('click', () => undone.push(1));
    const typed = [];
    let reads = 0;
    doc.querySelector('canvas').addEventListener('click', () => {
      if (doc.querySelector(SEL.canvasValueBox)) return;
      const box = doc.createElement('input');
      box.className = 'os-canvas-text-edit';
      // Onshape keeps swapping in a new value: no two reads agree.
      Object.defineProperty(box, 'value', { get: () => (49.9 + (reads++) / 1000).toFixed(3) + ' mm', set: (v) => { typed.push(v); } });
      doc.body.append(box);
    });
    const result = await gd.dimensionAt([0, 0], [10, 10], 50);
    expect(result).toMatchObject({ ok: false, reason: expect.stringMatching(/never settled: the dimension was undone/) });
    expect(typed).toEqual([]);
    expect(undone).toEqual([1]);
  }, 20000);

  it('undoes nothing when the value box closes by itself before settling', async () => {
    const page = '<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>' +
      '<div class="tool" data-bs-original-title="Dimension (d)"></div><canvas></canvas>';
    const { doc, window, gd } = setup(page);
    instant(window);
    const undone = [];
    gd.findTool('Undo').addEventListener('click', () => undone.push(1));
    let reads = 0;
    doc.querySelector('canvas').addEventListener('click', () => {
      if (doc.querySelector(SEL.canvasValueBox)) return;
      const box = doc.createElement('input');
      box.className = 'os-canvas-text-edit';
      // Changes once, then Onshape closes it.
      Object.defineProperty(box, 'value', { get: () => { if (++reads > 1) box.remove(); return reads + ' mm'; } });
      doc.body.append(box);
    });
    const result = await gd.dimensionAt([0, 0], [10, 10], 50);
    expect(result).toMatchObject({ ok: false, reason: expect.stringMatching(/No value box opened/) });
    expect(undone).toEqual([]);
  }, 20000);

  it('sends a double press as two presses and a dblclick', () => {
    const { doc, gd } = setup('<canvas></canvas>');
    const canvas = doc.querySelector('canvas');
    const seen = [];
    for (const t of ['click', 'dblclick']) canvas.addEventListener(t, (e) => seen.push(t + ':' + e.detail));
    gd.press(canvas, { x: 5, y: 5, double: true });
    expect(seen).toEqual(['click:0', 'click:2', 'dblclick:2']);
  });
});

describe('sketchFrame calibration', () => {
  it('presses Undo only for a calibration line that read back, never for the user\'s earlier edit', async () => {
    const page = '<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>' +
      '<div class="tool" data-bs-original-title="Line (l)"></div><canvas></canvas>';
    const { doc, window, gd } = setup(page);
    instant(window);
    const undo = gd.findTool('Undo');
    const undone = [];
    undo.addEventListener('click', () => undone.push(1));
    // No point readout ever appears: the line cannot be confirmed as drawn.
    const result = await gd.sketchFrame();
    expect(result).toMatchObject({ ok: false, reason: expect.stringMatching(/nothing was undone/) });
    expect(undone).toEqual([]);
    expect(doc.querySelector('canvas')).toBeTruthy();
  }, 20000);

  it('waits for a slow Undo of the calibration line (0.88.0)', async () => {
    // Seen live with 315 features: the line still read some seconds after Undo, and was gone after that.
    const page = '<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>' +
      '<div class="tool" data-bs-original-title="Line (l)"></div><canvas></canvas><div class="primary-measurements"></div>';
    const run = async (slow, covered = false) => {
      const { doc, window, gd } = setup(page);
      instant(window);
      const canvas = doc.querySelector('canvas');
      canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 500, right: 1000, bottom: 500 });
      const readout = doc.querySelector('.primary-measurements');
      const ends = [];
      let tool = false;
      let undone = Infinity;
      gd.findTool('Line').addEventListener('click', () => { tool = true; });
      gd.findTool('Undo').addEventListener('click', () => {
        if (covered === 'ends' && slow === 0) ends.length = 0;
        else undone = Date.now();
      });
      doc.addEventListener('keydown', (e) => { if (e.key === 'Escape') { tool = false; readout.textContent = ''; } });
      canvas.addEventListener('mousedown', (e) => {
        readout.textContent = '';
        if (Date.now() - undone > slow) return;
        const at = [e.clientX, e.clientY];
        // The first line's upper end lies under something else, so it cannot be read.
        if (covered && !tool && Math.hypot(at[0] - 630, at[1] - 175) < 8) return;
        if (covered === 'ends' && !tool && Math.hypot(at[0] - 330, at[1] - 305) < 8) return;
        const near = ends.some((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) < 3);
        if (tool && ends.length < 2 && !near) ends.push(at);
        else if (near) readout.textContent = `Point:${((at[0] - 500) / 4).toFixed(3)} mm ${(-(at[1] - 250) / 4).toFixed(3)} mm 0.000 mm`;
        else if (ends.length === 2 && covered !== 'whole') readout.textContent = `Length:${(Math.hypot(ends[0][0] - ends[1][0], ends[0][1] - ends[1][1]) / 4).toFixed(3)}mm`;
      });
      return gd.sketchFrame();
    };
    for (const slow of [1500, 5000, 8000]) expect(await run(slow)).toMatchObject({ ok: true, axes: [0, 1] });
    expect((await run(Infinity)).reason).toMatch(/calibration line was not undone/);
    // Neither end reads, and the line itself does: undone, and drawn at another spot (0.90.0).
    expect(await run(0, 'ends')).toMatchObject({ ok: true, axes: [0, 1] });
    expect((await run(Infinity, 'ends')).reason).toMatch(/not undone/);
    // One end read: the line's own length says whether it is still there. Gone at last, another spot is tried.
    expect((await run(5000, true)).reason).not.toMatch(/not undone/);
    expect((await run(Infinity, true)).reason).toMatch(/not undone/);
    // Neither the other end nor the length: the one end tells.
    expect((await run(5000, 'whole')).reason).not.toMatch(/not undone/);
    expect((await run(Infinity, 'whole')).reason).toMatch(/not undone/);
  }, 20000);

  it('tries other spots when a line end snaps to drawn geometry (0.28.0)', async () => {
    // Seen live: the first spot sat on a hole's centre, the end snapped to it and the scales across
    // and up differed. A fake Top view at 4 px/mm, origin at the canvas centre (500, 250).
    const page = '<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>' +
      '<div class="tool" data-bs-original-title="Line (l)"></div><canvas></canvas>' +
      '<div class="primary-measurements"></div>';
    const { doc, window, gd } = setup(page);
    instant(window);
    const canvas = doc.querySelector('canvas');
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 500, right: 1000, bottom: 500 });
    const readout = doc.querySelector('.primary-measurements');
    let drawn = false;
    let lines = 0;
    gd.findTool('Line').addEventListener('click', () => { drawn = true; lines++; });
    gd.findTool('Undo').addEventListener('click', () => { drawn = false; });
    doc.addEventListener('keydown', (e) => { if (e.key === 'Escape') readout.textContent = ''; });
    canvas.addEventListener('mousedown', (e) => {
      if (!drawn) { readout.textContent = ''; return; }
      let x = (e.clientX - 500) / 4;
      const y = -(e.clientY - 250) / 4;
      // The first spot pair's lower-left end, (330, 305), snaps 3 mm to the right.
      if (Math.abs(e.clientX - 330) < 1 && Math.abs(e.clientY - 305) < 1) x += 3;
      readout.textContent = `Point:${x.toFixed(3)} mm ${y.toFixed(3)} mm 0.000 mm`;
    });
    const frame = await gd.sketchFrame();
    expect(frame).toMatchObject({ ok: true, axes: [0, 1] });
    expect(frame.pxPerMm).toBeCloseTo(4, 6);
    expect(frame.origin[0]).toBeCloseTo(0, 6);
    expect(frame.origin[1]).toBeCloseTo(0, 6);
    expect(lines).toBe(2);
  }, 20000);
});

describe('planProfile', () => {
  const { gd } = setup();

  it('works out a tangent arc and the enclosed area', () => {
    // A 40 x 20 slot with a half-round end: 40*20 + pi*10^2/2.
    const p = gd.planProfile({ points: [[20, 20], [60, 20], { to: [60, 40], arc: 'tangent' }, [20, 40]] });
    expect(p.ok).toBe(true);
    expect(p.area).toBeCloseTo(800 + Math.PI * 50, 9);
    expect(p.segments[1]).toMatchObject({ kind: 'tangent', center: [60, 30], radius: 10 });
    expect(p.segments[1].sweep).toBeCloseTo(Math.PI, 9);
  });

  it('turns clockwise when the arc bends right, and keeps the area positive', () => {
    const p = gd.planProfile({ points: [[20, 15], [90, 15], [90, 25], { to: [80, 35], arc: 'tangent' }, [60, 35], { to: [40, 45], arc: 'tangent' }, [20, 30]] });
    expect(p.ok).toBe(true);
    expect(p.segments[2]).toMatchObject({ center: [80, 25], radius: 10 });
    expect(p.segments[4].center[0]).toBeCloseTo(60, 9);
    expect(p.segments[4].center[1]).toBeCloseTo(60, 9);
    expect(p.segments[4].sweep).toBeLessThan(0);
    expect(p.area).toBeCloseTo(1488.760060714241, 6);
  });

  it('refuses profiles that cannot be drawn', () => {
    expect(gd.planProfile({ points: [[0, 0], [1, 0]] }).reason).toMatch(/at least 3/);
    expect(gd.planProfile({ points: [[0, 0], { to: [1, 1], arc: 'tangent' }, [0, 1]] }).reason).toMatch(/segment before it|first point/);
    expect(gd.planProfile({ points: [[0, 0], [10, 0], { to: [20, 0], arc: 'tangent' }, [0, 5]] }).reason).toMatch(/straight ahead/);
    expect(gd.planProfile({ points: [[0, 0], [10, 0], [10, 0], [0, 5]] }).reason).toMatch(/the same/);
    expect(gd.planProfile({ points: [[0, 0], [10, 0], { to: [10, 5], arc: 'big' }] }).reason).toMatch(/must be "tangent"/);
    expect(gd.planProfile({ points: [[0, 0], [10, 'a'], [0, 5]] }).reason).toMatch(/Point 1/);
  });

  it('needs an open sketch before drawing anything', async () => {
    const { gd: g } = setup();
    expect((await g.profile({ points: [[0, 0], [10, 0], [0, 10]] })).reason).toMatch(/Open a sketch/);
  });
});

describe('sketch on faces and offset planes (0.20.0)', () => {
  it('refuses an offset plane it cannot make before opening any dialog', async () => {
    const { gd } = setup();
    expect((await gd.offsetPlane({ from: 'Top', offset: 10 })).reason).toMatch(/plane name/);
    expect((await gd.offsetPlane({ name: 'Roof', offset: 10 })).reason).toMatch(/from/);
    expect((await gd.offsetPlane({ name: 'Roof', from: 'Top', offset: -5 })).reason).toMatch(/positive offset/);
    expect((await gd.offsetPlane({ name: 'Roof', from: 'Top', offset: 5, flip: 'yes' })).reason).toMatch(/flip/);
    expect(gd.openDialog()).toBeFalsy();
  });

  it('refuses a face sketch without a named view or a point in mm', async () => {
    const { gd } = setup();
    expect((await gd.sketchOnFace({ view: 'Iso', at: [0, 0] })).reason).toMatch(/view must be/);
    expect((await gd.sketchOnFace({ view: 'Top', at: [0] })).reason).toMatch(/at: \[u, v\]/);
    expect((await gd.sketchOnFace({ view: 'Top', at: [0, NaN] })).reason).toMatch(/at: \[u, v\]/);
  });

  it('refuses a sketch view that is not a default plane', async () => {
    const { gd } = setup();
    expect((await gd.newSketch('Roof', { view: 'Iso' })).reason).toMatch(/view must be/);
    expect((await gd.newSketch('')).reason).toMatch(/plane name/);
  });

  it('cancels the calibration sketch when reading the view throws (Loopy review)', async () => {
    // No canvas: sketchFrame throws "No 3D viewport found" inside the throwaway sketch.
    const { doc, window, gd } = setup('<div class="tool" data-bs-original-title="Create new sketch"></div>');
    instant(window);
    for (const c of doc.querySelectorAll('canvas')) c.remove();
    doc.querySelector('[data-bs-original-title="Create new sketch"]').addEventListener('click', () => {
      const d = doc.createElement('div');
      d.className = 'feature-dialog';
      d.innerHTML = 'Sketch 1 Sketch plane Top plane <button class="ns-dialog-button-cancel">Cancel</button>';
      d.querySelector('button').addEventListener('click', () => d.remove());
      doc.body.appendChild(d);
    });
    const result = await gd.sketchOnFace({ view: 'Top', at: [10, 10] });
    expect(result).toMatchObject({ ok: false, reason: expect.stringMatching(/viewport/) });
    expect(gd.openDialog()).toBeFalsy();
  }, 20000);

  it('cancelSketch waits until the cancelled sketch leaves the feature count (Loopy review)', async () => {
    const page = '<div class="feature-dialog">Sketch 8 Sketch plane Face of Extrude 3 ' +
      '<button class="ns-dialog-button-cancel">Cancel</button></div>';
    const { doc, gd } = setup(page);
    const title = doc.querySelector('.features-title');
    title.textContent = 'Features (8)';
    // Onshape drops the cancelled sketch from the count a moment after the dialog closes.
    doc.querySelector('.ns-dialog-button-cancel').addEventListener('click', (e) => {
      e.target.closest('.feature-dialog').remove();
      setTimeout(() => { title.textContent = 'Features (7)'; }, 300);
    });
    expect(await gd.cancelSketch(7)).toBe(true);
    expect(gd.featureCount()).toBe(7);
  });

  it("presses the Plane dialog's Opposite direction arrow", async () => {
    const page = '<div class="feature-dialog"><span class="os-icon-button" id="arrow"><svg><use href="' +
      SEL.oppositeDirectionIcon + '"></use></svg></span></div>';
    const { doc, window, gd } = setup(page);
    instant(window);
    const pressed = [];
    doc.getElementById('arrow').addEventListener('click', () => pressed.push(1));
    await gd.flipDirection();
    expect(pressed.length).toBeGreaterThan(0);
  });
});

describe('extrude end types (0.21.0)', () => {
  it('refuses end options that do not fit together before touching the page', async () => {
    const { gd } = setup();
    const r = (o) => gd.extrude({ sketch: 'Sketch 1', ...o }).then((x) => x.reason);
    expect(await r({ depth: 5, end: 'Up to vertex' })).toMatch(/end must be one of/);
    expect(await r({})).toMatch(/needs a depth/);
    expect(await r({ end: 'Through all', depth: 5 })).toMatch(/Only a Blind/);
    expect(await r({ end: 'Up to part' })).toMatch(/Up to part needs upTo/);
    expect(await r({ end: 'Up to face', upTo: { view: 'Iso', at: [0, 0] } })).toMatch(/Up to face needs upTo/);
    expect(await r({ end: 'Through all', upTo: 'Part 1' })).toMatch(/upTo is only/);
    expect(await r({ end: 'Up to next', symmetric: true })).toMatch(/symmetric needs/);
    expect(await r({ depth: 5, symmetric: true, flip: true })).toMatch(/no direction to flip/);
    expect(await r({ depth: 5, symmetric: 'yes' })).toMatch(/symmetric must be/);
    expect(gd.openDialog()).toBeFalsy();
  });
});

describe('session timeout guard (0.28.0)', () => {
  it('stops every action while Onshape shows its session-timed-out banner', async () => {
    const { gd } = setup('<div class="banner">Your Onshape session has timed out. Your document is saved. ' +
      '<a>Click here to reconnect.</a></div>');
    expect(gd.sessionTimedOut()).toBe(true);
    for (const r of [await gd.newSketch('Top'), await gd.extrude({ sketch: 'Sketch 1', depth: 3 }),
      await gd.massProperties('Part 1')]) {
      expect(r.ok).toBe(false);
      expect(r.sessionTimedOut).toBe(true);
      expect(r.reason).toMatch(/timed out/);
    }
    expect(gd.actionInProgress()).toBeFalsy();
  });

  it('says that Onshape has signed out, before an action and in the middle of one (0.90.0)', async () => {
    const { dom, doc, gd } = setup();
    const running = gd.newSketch('Top');
    // Onshape swaps the page for its sign-in form without a reload.
    dom.reconfigure({ url: 'https://cad.onshape.com/signin' });
    doc.querySelectorAll(SEL.tab).forEach((t) => t.remove());
    const during = await running;
    const after = await gd.extrude({ sketch: 'Sketch 1', depth: 3 });
    for (const r of [during, after]) expect(r).toMatchObject({ ok: false, signedOut: true, tabLost: true, reason: expect.stringMatching(/ask the user to sign in/) });
    expect(gd.actionInProgress()).toBeFalsy();
  });

  it('says that a document is view only, and whether the user is signed out (0.93.0)', async () => {
    const bar = '<div class="os-view-only-toolbar">This document was shared via a link and is view only.</div>';
    const out = setup(bar + '<button>Create account</button><button> Sign in </button>').gd;
    for (const r of [await out.newSketch('Top'), await out.massProperties('Part 1'), await out.setUnits()]) {
      expect(r).toMatchObject({ ok: false, viewOnly: true, signedOut: true, reason: expect.stringMatching(/ask the user to sign in/) });
    }
    const viewer = setup(bar).gd;
    expect(await viewer.newSketch('Top')).toMatchObject({ ok: false, viewOnly: true, signedOut: false, reason: expect.stringMatching(/they can edit/) });
    expect(await viewer.massProperties('Part 1')).toMatchObject({ ok: false, viewOnly: true });
    // Looking is still possible for someone signed in: it gets past the refusal.
    expect((await viewer.showOnly([]).catch((e) => e)).viewOnly).toBeUndefined();
    expect(viewer.actionInProgress()).toBeFalsy();
  });

  it('does not see a timeout on an ordinary page', () => {
    const { gd } = setup();
    expect(gd.sessionTimedOut()).toBe(false);
  });
});

describe('document units (0.93.0)', () => {
  // The menu, the list and its options as read live; the frame with the two buttons is made up.
  function units({ start = 'Inch', deaf = false, menu = true, forget = false } = {}) {
    const all = setup('<div class="nav-hamburger-menu"></div>');
    const { doc, window } = all;
    instant(window);
    const seen = { unit: start, saved: 0, cancelled: 0 };
    const open = () => {
      doc.body.insertAdjacentHTML('beforeend', '<div id="frame"><button class="ns-dialog-button-ok"></button>' +
        '<button class="ns-dialog-button-cancel"></button><osx-unit-options><div class="os-unit-length">' +
        '<div class="osx-default-unit"><select>' + ['Inch', 'Meter', 'Millimeter'].map((u, i) => '<option value="' + i + '">' + u + '</option>').join('') +
        '</select></div></div></osx-unit-options></div>');
      const frame = doc.getElementById('frame');
      const list = frame.querySelector('select');
      const set = (u) => { list.selectedIndex = Array.from(list.options).findIndex((o) => o.text === u); };
      set(seen.unit);
      if (deaf) list.addEventListener('change', () => set(seen.unit));
      frame.querySelector('.ns-dialog-button-ok').addEventListener('click', () => {
        seen.saved++;
        if (!forget) seen.unit = list.selectedOptions[0].text;
        frame.remove();
      });
      frame.querySelector('.ns-dialog-button-cancel').addEventListener('click', () => { seen.cancelled++; frame.remove(); });
    };
    doc.querySelector('.nav-hamburger-menu').addEventListener('click', () => {
      doc.body.insertAdjacentHTML('beforeend', '<ul id="menu"><a class="dropdown-item">Close document</a>' +
        (menu ? '<a class="dropdown-item">Workspace units...</a>' : '') + '</ul>');
      doc.querySelectorAll('#menu a').forEach((e) => e.addEventListener('click', () => {
        seen.pressed = e.textContent;
        doc.getElementById('menu').remove();
        if (/units/.test(e.textContent)) open();
      }));
    });
    return Object.assign(all, { seen });
  }

  it('sets millimetres, reads them back in the dialog opened again, and says what was there', async () => {
    const { gd, doc, seen } = units();
    expect(await gd.setUnits()).toEqual({ ok: true, units: 'Millimeter', was: 'Inch', changed: true });
    expect(seen).toMatchObject({ unit: 'Millimeter', saved: 1, cancelled: 1 });
    expect(await gd.setUnits('Inch')).toMatchObject({ ok: true, units: 'Inch', was: 'Millimeter' });
    expect(doc.getElementById('frame')).toBe(null);
  });

  it('saves nothing when the unit is there already, is not in the list, or does not take', async () => {
    const same = units({ start: 'Millimeter' });
    expect(await same.gd.setUnits()).toMatchObject({ ok: true, changed: false });
    const wrong = units();
    expect(await wrong.gd.setUnits('mm')).toMatchObject({ ok: false, cancelled: true, reason: expect.stringMatching(/Inch, Meter, Millimeter/) });
    const deaf = units({ deaf: true });
    expect(await deaf.gd.setUnits()).toMatchObject({ ok: false, cancelled: true, reason: expect.stringMatching(/stayed at Inch/) });
    for (const { seen, doc } of [same, wrong, deaf]) {
      expect(seen).toMatchObject({ saved: 0, cancelled: 1 });
      expect(doc.getElementById('frame')).toBe(null);
    }
  });

  it('is not ok when Onshape kept the old unit after OK', async () => {
    const { gd, seen } = units({ forget: true });
    expect(await gd.setUnits()).toMatchObject({ ok: false, units: 'Inch', reason: expect.stringMatching(/reads Inch/) });
    expect(seen).toMatchObject({ saved: 1, cancelled: 1 });
  });

  it('presses no other item of a menu without units', async () => {
    const { gd, seen } = units({ menu: false });
    expect(await gd.setUnits()).toMatchObject({ ok: false, reason: expect.stringMatching(/edit rights/) });
    expect(seen.pressed).toBeUndefined();
  });
});

describe('linear and circular patterns (0.28.0)', () => {
  it('refuses patterns it cannot set up before touching the page', async () => {
    const { gd } = setup();
    const dir = { view: 'Top', at: [-45, 65] };
    const lin = (o) => gd.linearPattern({ of: 'Part 9', direction: dir, distance: 25, count: 2, ...o }).then((r) => r.reason);
    const circ = (o) => gd.circularPattern({ of: 'Part 7', axis: dir, count: 4, ...o }).then((r) => r.reason);
    expect(await lin({ of: [] })).toMatch(/of needs/);
    expect(await lin({ of: ['Part 9', ''] })).toMatch(/of needs/);
    expect(await lin({ type: 'face' })).toMatch(/type must be/);
    expect(await lin({ count: 1 })).toMatch(/count must be/);
    expect(await lin({ count: 2.5 })).toMatch(/count must be/);
    expect(await lin({ distance: 0 })).toMatch(/distance must be/);
    // A count from a variable is worked out first, and checked like a number (0.93.0).
    expect(await circ({ count: '#no_such_count' })).toMatch(/count: .*no_such_count/);
    expect(await lin({ direction: { view: 'Iso', at: [0, 0] } })).toMatch(/direction needs/);
    expect(await lin({ direction: { view: 'Top', at: [[0, 0], [1, 1]] } })).toMatch(/direction needs/);
    expect(await lin({ axis: dir })).toMatch(/takes direction, not axis/);
    expect(await circ({ angle: 0 })).toMatch(/angle must be/);
    expect(await circ({ angle: 400 })).toMatch(/angle must be/);
    expect(await circ({ axis: undefined })).toMatch(/axis needs/);
    expect(await circ({ direction: dir })).toMatch(/takes axis, not direction/);
    expect(gd.openDialog()).toBeFalsy();
    expect(gd.patternProblem({ of: ['Extrude 10'], type: 'feature', along: { view: 'Front', at: [[0, 0]] }, count: 4 }, 'axis')).toBe(null);
  });
});

describe('revolve about a line given in mm (0.90.0)', () => {
  it('refuses what it cannot set up before touching the page', async () => {
    const { gd } = setup();
    const axis = { view: 'Front', at: [0, 12] };
    const why = (o) => gd.revolve({ sketch: 'Section', axis, ...o }).then((r) => r.reason);
    expect(await why({ sketch: '' })).toMatch(/sketch needs/);
    for (const bad of [{}, { view: 'Iso', at: [0, 1] }, { view: 'Back', at: [0, 1] }, { view: 'Front', at: [[0, 1]] }, { view: 'Front', at: [0, NaN] }, [0, 12]]) {
      expect(await why({ axis: bad })).toMatch(/axis needs \{ view, at: \[u, v\] \}/);
    }
    expect(await why({ axisAt: [3, 4] })).toMatch(/not both/);
    expect(await why({ operation: 'Cut' })).toMatch(/operation must be one of/);
    expect(await why({ operation: 'Remove' })).toMatch(/Remove needs scope/);
    expect(await why({ scope: 'Part 1' })).toMatch(/scope is for/);
    expect(await why({ axis: undefined, axisAt: [3, 4], operation: 'Remove', scope: 'Part 1' })).toMatch(/give axis: \{ view, at \} in mm/);
    expect(gd.openDialog()).toBeFalsy();
    expect(gd.revolveProblem({ sketch: 'Section', axis })).toBe(null);
    expect(gd.revolveProblem({ sketch: 'Section', axis, operation: 'Remove', scope: ['Part 1'] })).toBe(null);
  });

  it('hides only the sketch whose line was taken instead, and picks again', async () => {
    const { gd } = setup();
    const lines = ['Edge of Sketch 5', 'Edge of Old layout', 'Edge of Sketch 95'];
    const away = [];
    const pick = async () => [lines.find((l) => !away.includes(l.slice(8)))];
    const hide = async (n) => !!away.push(n);
    expect(await gd.pickPast('Sketch 95', pick, hide)).toEqual({ picked: ['Edge of Sketch 95'], hidden: ['Sketch 5', 'Old layout'] });
    // Nothing in the way: nothing is hidden. Sketch 5 is not taken for Sketch 95.
    away.length = 0;
    expect(await gd.pickPast('Sketch 5', pick, hide)).toEqual({ picked: ['Edge of Sketch 5'], hidden: [] });
    expect(away).toEqual([]);
  });

  it('gives up on a pick that hiding a sketch cannot help', async () => {
    const { gd } = setup();
    const run = (picked, hide = async () => true) => gd.pickPast('Section', async () => picked, hide);
    await expect(run(['Edge of Sketch 5'])).rejects.toThrow(/line of Section, and the press took Edge of Sketch 5, with Sketch 5 hidden/);
    await expect(run(['Edge of Sketch 5'], async () => false)).rejects.toThrow(/took Edge of Sketch 5$/);
    const hide = vi.fn(async () => true);
    await expect(run(['Front plane'], hide)).rejects.toThrow(/took Front plane/);
    await expect(run([], hide)).rejects.toThrow(/line of Section/);
    expect(hide).not.toHaveBeenCalled();
    let n = 0;
    await expect(gd.pickPast('Section', async () => ['Edge of Sketch ' + ++n], hide)).rejects.toThrow(/took Edge of Sketch 6/);
  });

  it('hides and shows a sketch with exactly Hide and Show of its menu, and leaves other rows alone', async () => {
    const page = (sketch) => {
      const { doc, window, gd } = setup('<div class="os-list-item ns-user-feature" id="it"><div class="os-list-item-label"><span class="os-list-item-name">Layout</span></div></div>');
      instant(window);
      const row = doc.getElementById('it');
      const pressed = [];
      row.addEventListener('contextmenu', () => {
        const hidden = row.classList.contains(SEL.hiddenRowClass);
        for (const t of [hidden ? 'Show' : 'Hide', ...(sketch ? [hidden ? 'Show all sketches' : 'Hide other sketches'] : []), 'Delete']) {
          const li = doc.createElement('li');
          li.className = 'context-menu-item';
          li.textContent = t;
          li.addEventListener('click', () => {
            pressed.push(t);
            row.classList.toggle(SEL.hiddenRowClass, t === 'Hide');
            doc.querySelectorAll('li.context-menu-item').forEach((e) => e.remove());
          });
          doc.body.append(li);
        }
      });
      return { gd, row, pressed };
    };
    const { gd, row, pressed } = page(true);
    expect(await gd.setSketchShown('Layout', false)).toBe(true);
    expect(row.classList.contains(SEL.hiddenRowClass)).toBe(true);
    // Hidden already: no press.
    expect(await gd.setSketchShown('Layout', false)).toBe(true);
    expect(await gd.setSketchShown('Layout', true)).toBe(true);
    expect(pressed).toEqual(['Hide', 'Show']);
    const other = page(false);
    expect(await other.gd.setSketchShown('Layout', false)).toBe(false);
    expect(other.pressed).toEqual([]);
  });
});

describe('draft (0.29.0)', () => {
  it('refuses a draft it cannot set up before touching the page', async () => {
    const { gd } = setup();
    const front = { view: 'Front', at: [[115, 5]] };
    const r = (o) => gd.draft({ faces: front, angle: 5, ...o }).then((x) => x.reason);
    expect(await r({ faces: undefined })).toMatch(/faces needs/);
    expect(await r({ faces: { view: 'Iso', at: [[0, 0]] } })).toMatch(/faces needs/);
    expect(await r({ faces: { view: 'Front', at: [[1, 2], [1, 2]] } })).toMatch(/same point twice/);
    expect(await r({ neutral: '' })).toMatch(/neutral needs/);
    expect(await r({ neutral: 3 })).toMatch(/neutral needs/);
    expect(await r({ angle: 0 })).toMatch(/angle must be/);
    expect(await r({ angle: 90 })).toMatch(/angle must be/);
    expect(await r({ angle: undefined })).toMatch(/angle must be/);
    expect(gd.openDialog()).toBeFalsy();
    expect(gd.draftProblem({ faces: { view: 'Right', at: [[-50, 5], [-45, 5]] }, angle: 3 })).toBe(null);
  });

  it('recognises a face entry and nothing else', () => {
    expect(SEL.faceEntryPattern.test('Face of Extrude 11')).toBe(true);
    expect(SEL.faceEntryPattern.test('Edge of Extrude 11')).toBe(false);
    expect(SEL.faceEntryPattern.test('Top plane')).toBe(false);
  });

  it("presses the Draft dialog's Opposite direction and reports its icon before and after", async () => {
    // Read live: a boolean shown as an inline icon, flip-rotation-opposite when off, flip-rotation when on.
    const [off, on] = SEL.flipRotationIcons;
    const page = '<div class="feature-dialog"><osc-svg-icon class="os-param-icon-button" id="flip"><svg><use href="' +
      off + '"></use></svg></osc-svg-icon></div>';
    const { doc, window, gd } = setup(page);
    instant(window);
    doc.getElementById('flip').addEventListener('click', () => doc.querySelector('#flip use').setAttribute('href', on));
    expect(await gd.flipDirection()).toEqual({ from: off, to: on });
  });

  it('sets a direction whatever way the arrow points now, pressing only when it must', async () => {
    // Read live 2026-12-25: Thicken starts at the "opposite" icon for New and Add, and Onshape turns it
    // itself when Remove or Intersect is chosen.
    const [start, turned] = [SEL.oppositeDirectionIcon, SEL.flipDirectionIcon];
    const at = (icon, presses = true) => {
      const { doc, window, gd } = setup('<div class="feature-dialog"><osc-svg-icon class="os-param-icon-button" id="flip">' +
        '<svg><use href="' + icon + '"></use></svg></osc-svg-icon></div>');
      instant(window);
      const use = doc.querySelector('#flip use');
      if (presses) doc.getElementById('flip').addEventListener('click', () => use.setAttribute('href', use.getAttribute('href') === start ? turned : start));
      return { gd, now: () => use.getAttribute('href') };
    };
    for (const [from, opposite, pressed, to] of [
      [start, false, false, start], [start, true, true, turned], [turned, false, true, start], [turned, true, false, turned],
    ]) {
      const d = at(from);
      expect(await d.gd.setDirection(opposite)).toBe(pressed);
      expect(d.now()).toBe(to);
    }
    await expect(at(turned, false).gd.setDirection(false)).rejects.toThrow(/did not change/);
  });
});

describe('variables (0.33.0)', () => {
  it('refuses a variable it cannot make or change before touching the page', async () => {
    const { gd } = setup();
    for (const f of [gd.variable, gd.setVariable]) {
      expect((await f({ name: '#t', value: 6 })).reason).toMatch(/name must be/);
      expect((await f({ name: '2t', value: 6 })).reason).toMatch(/name must be/);
      expect((await f({ name: 'plate t', value: 6 })).reason).toMatch(/name must be/);
      expect((await f({ name: 't', value: 6, type: 'Other' })).reason).toMatch(/type must be Length, Angle, Number/);
      expect((await f({ name: 't' })).reason).toMatch(/value must be/);
      expect((await f({ name: 't', value: NaN })).reason).toMatch(/value must be/);
      expect((await f({ name: 't', value: '  ' })).reason).toMatch(/value must be/);
    }
    expect(gd.openDialog()).toBeFalsy();
    expect(gd.variableProblem({ name: 'plate_t2', value: '#a * 2' })).toBe(null);
    expect(gd.variableProblem({ name: '_n', value: 3, type: 'Number' })).toBe(null);
  });

  it('finds a row by a test of its name as well as by its exact name', () => {
    const { gd } = setup('<div class="os-list-item"><div class="os-list-item-label"><span class="os-list-item-name">#gd_t = 6 mm</span></div></div>');
    const test = Object.assign((t) => t.indexOf('#gd_t =') === 0, { label: '"#gd_t = …"' });
    expect(gd.rowLabel(test).textContent).toBe('#gd_t = 6 mm');
    expect(() => gd.rowLabel(Object.assign(() => false, { label: '"#nope = …"' }))).toThrow(/No row named "#nope = …"/);
  });
});

describe('feature budget (0.36.0)', () => {
  it('refuses every feature-making action once the budget is used, and nothing else', async () => {
    const { doc, gd } = setup();
    expect(gd.budget()).toEqual({ ok: true, max: null });
    expect(gd.budget(0).ok).toBe(false);
    expect(gd.budget(2.5).ok).toBe(false);
    expect(gd.budget(2)).toEqual({ ok: true, max: 2, start: 7, used: 0, left: 2 });
    doc.querySelector(SEL.featuresTitle).textContent = 'Features (9)';
    expect(gd.budget()).toMatchObject({ used: 2, left: 0 });
    for (const r of [await gd.newSketch('Top'), await gd.extrude({ sketch: 'Sketch 1', depth: 3 }),
      await gd.variable({ name: 't', value: 3 }), await gd.fillet({ edges: [], radius: 1 })]) {
      expect(r.ok).toBe(false);
      expect(r.overBudget).toBe(true);
      expect(r.reason).toMatch(/Feature budget reached: 2 of 2/);
    }
    // Reading and measuring are not features: they are never held back by the budget.
    expect((await gd.massProperties('Part 1')).overBudget).toBeUndefined();
    expect(gd.budget(null)).toEqual({ ok: true, max: null });
    expect((await gd.variable({ name: 't' })).overBudget).toBeUndefined();
    expect(gd.actionInProgress()).toBeFalsy();
  });
});

describe('sizes from variables (0.36.0)', () => {
  const rows = '<div class="os-list-item"><div class="os-list-item-label"><span class="os-list-item-name">#gd_w = 12 mm</span></div></div>' +
    '<div class="os-list-item"><div class="os-list-item-label"><span class="os-list-item-name">#gd_n = 3</span></div></div>';

  it('refuses a size that is neither a number nor a known length variable before drawing', async () => {
    const { gd } = setup(rows + '<div class="feature-dialog">Sketch 9 Sketch plane Top plane</div>');
    // Expressions are worked out since 0.51.0: only the missing canvas of this page stops a good one.
    await expect(gd.rectangle({ width: '#gd_w * 2', height: 8 })).rejects.toThrow(/No 3D viewport/);
    expect((await gd.rectangle({ width: '#gd_w - 12 mm', height: 8 })).reason).toMatch(/width: .* works out to 0 mm, and has to be more than 0/);
    expect((await gd.circle({ diameter: 5, center: ['#gd_w * #gd_n - 1', 0] })).reason).toMatch(/center: .*give the number a unit/);
    expect((await gd.circle({ diameter: 5, center: [3, '#gd_w - 12 mm'] })).reason).toMatch(/works out to 0: give 0/);
    expect((await gd.rectangle({ width: 'twelve', height: 8, center: [0, 0] })).reason).toMatch(/center needs/);
    expect((await gd.circle({ diameter: '#nope', center: [0, 0] })).reason).toMatch(/No length or number variable #nope/);
    expect((await gd.circle({ diameter: '#gd_n', center: [0, 0] })).reason).toMatch(/"#gd_n": it is not a length/);
    const r = await gd.shapes([{ circle: { diameter: 5, center: [0, 0] } }, { rectangle: { width: '#gd_x', height: 4, center: [9, 9] } }]);
    expect(r.reason).toMatch(/^Shape 1: width: No length or number variable #gd_x/);
    // Variables with rounded corners are taken since 0.48.0: only the missing canvas of this page stops it.
    await expect(gd.shapes([{ rectangle: { width: '#gd_w', height: 8, center: [0, 0], cornerRadius: 1 } }])).rejects.toThrow(/No 3D viewport/);
    expect((await gd.shapes([{ rectangle: { width: 9, height: 8, center: [0, 0], cornerRadius: '#nope' } }])).reason).toMatch(/No length or number variable #nope/);
  });
});

describe('dimensions between entities (0.37.0)', () => {
  it('works out what each kind should measure and where its label goes', () => {
    const { gd } = setup();
    const h = gd.dimensionPlan({ kind: 'horizontal', from: [-10, 85], to: [15, 92], value: 30 }, 8);
    expect(h).toMatchObject({ picks: [[-10, 85], [15, 92]], place: [2.5, 77], expected: 25, unit: 'length' });
    const v = gd.dimensionPlan({ kind: 'vertical', from: [-10, 85], to: [15, 92], value: 10 }, 8);
    expect(v).toMatchObject({ place: [23, 88.5], expected: 7 });
    // An aligned label stays inside the box the points span, or Onshape measures across or up instead.
    const a = gd.dimensionPlan({ kind: 'aligned', from: [-30, -40], to: [-15, -30], value: 20 }, 9);
    expect(a.expected).toBeCloseTo(Math.hypot(15, 10), 9);
    for (const p of [a.place, a.others[0]]) {
      expect(p[0]).toBeGreaterThan(-30);
      expect(p[0]).toBeLessThan(-15);
      expect(p[1]).toBeGreaterThan(-40);
      expect(p[1]).toBeLessThan(-30);
    }
    const p = gd.dimensionPlan({ kind: 'parallel', lines: [[[-40, 20], [-15, 20]], [[-40, 30], [-15, 30]]], value: 12 }, 8);
    expect(p).toMatchObject({ picks: [[-32.5, 20], [-32.5, 30]], place: [-48, 25], expected: 10 });
    // The lines read live in Sketch 33: L1 level, L2 rising at atan(15/25) = 30.96 degrees.
    const g = gd.dimensionPlan({ kind: 'angle', lines: [[[20, 60], [50, 60]], [[20, 66], [45, 81]]], value: 40 }, 8);
    expect(g.expected).toBeCloseTo((Math.atan2(15, 25) * 180) / Math.PI, 9);
    expect(g.unit).toBe('angle');
    // The label lies inside the angle: above L1 and below L2.
    expect(g.place[1]).toBeGreaterThan(60);
    expect((g.place[0] - 10) * 15 - (g.place[1] - 60) * 25).toBeGreaterThan(0);    const d = gd.dimensionPlan({ kind: 'diameter', center: [25, -25], size: 4, value: 8 }, 8);
    expect(d.expected).toBe(8);
    expect(d.tries).toHaveLength(8);
    expect(d.picks[0][0]).toBeCloseTo(25 + 4 * Math.SQRT1_2, 9);
    expect(d.place[1]).toBeCloseTo(-25 + 12 * Math.SQRT1_2, 9);
    const r = gd.dimensionPlan({ kind: 'radius', center: [0, 0], size: 5, angle: 90, value: 6 }, 8);
    expect(r).toMatchObject({ expected: 5, tries: [{ picks: [[expect.closeTo(0, 9), 5]], place: [expect.closeTo(0, 9), 13] }] });
  });

  it('refuses a dimension it cannot plan before touching the page', async () => {
    const { gd } = setup();
    const r = (o) => gd.dimensionPlan(o).problem;
    expect(r({ kind: 'diagonal', from: [0, 0], to: [1, 1], value: 1 })).toMatch(/kind must be one of/);
    expect(r({ kind: 'horizontal', from: [0, 0], to: [0, 5], value: 1 })).toMatch(/apart across/);
    expect(r({ kind: 'vertical', from: [0, 0], to: [5, 0], value: 1 })).toMatch(/apart up and down/);
    expect(r({ kind: 'aligned', from: [0, 0], to: [5, 0], value: 1 })).toMatch(/use horizontal or vertical/);
    expect(r({ kind: 'horizontal', from: [0, 0], to: [5, 0], value: 0 })).toMatch(/value must be/);
    expect(r({ kind: 'horizontal', from: [0, 0], value: 1 })).toMatch(/needs from and to/);
    expect(r({ kind: 'parallel', lines: [[[0, 0], [5, 0]], [[0, 1], [5, 2]]], value: 1 })).toMatch(/two parallel lines/);
    expect(r({ kind: 'parallel', lines: [[[0, 0], [5, 0]], [[1, 0], [3, 0]]], value: 1 })).toMatch(/lie on one another/);
    expect(r({ kind: 'angle', lines: [[[0, 0], [5, 0]], [[0, 1], [5, 1]]], value: 30 })).toMatch(/not parallel/);
    expect(r({ kind: 'angle', from: [0, 0], to: [1, 1], value: 30 })).toMatch(/takes lines/);
    expect(r({ kind: 'diameter', center: [0, 0], value: 8 })).toMatch(/needs size/);
    expect(r({ kind: 'diameter', size: 4, value: 8 })).toMatch(/needs center/);
    expect(r({ kind: 'horizontal', from: [0, 0], to: [5, 0], center: [0, 0], value: 5 })).toMatch(/takes no center or size/);
    expect((await gd.dimension({ kind: 'horizontal', from: [0, 0], to: [5, 0], value: 5 })).reason).toMatch(/Open a sketch first/);
    const e = (o) => gd.editDimension({ sketch: 'Sketch 1', view: 'Top', label: [0, 0], value: 5, ...o }).then((x) => x.reason);
    expect(await e({ sketch: '' })).toMatch(/sketch needs/);
    expect(await e({ view: 'Iso' })).toMatch(/view must be/);
    expect(await e({ label: [0] })).toMatch(/label needs/);
    expect(await e({ value: -1 })).toMatch(/value must be/);
    expect(gd.openDialog()).toBeFalsy();
  });
});

describe('expressions for sizes and positions (0.51.0)', () => {
  const values = { width: ['length', 40], thk: ['length', 6], n: ['unitless', 4], a: ['angle', 30] };
  const read = (name) => values[name] && { kind: values[name][0], amount: values[name][1] };
  const of = (text) => setup().gd.lengthOf(text, read);

  it('works a length out as Onshape does', () => {
    for (const [text, mm] of [
      ['#width', 40], ['-#width / 2', -20], ['#width / 2 - 8 mm', 12], ['(#width - 2 * #thk) / #n', 7], ['#width - 1 cm - 2mm', 28],
      ['2 * (#thk + 1.5 mm)', 15], ['#width * #thk / #thk', 40], ['1 in', 25.4], ['#width - #thk - #thk', 28], ['#width / 2 / 2', 10],
    ]) expect(of(text).mm, text).toBeCloseTo(mm, 9);
  });

  it('says what is wrong with one it cannot work out', () => {
    expect(of('#width / 2 - 8').problem).toMatch(/adds a length and a plain number: give the number a unit, such as 8 mm/);
    expect(of('#n * 2').problem).toMatch(/not a length/);
    expect(of('#width * #thk').problem).toMatch(/not a length/);
    expect(of('#nope + 1 mm').problem).toMatch(/variable #nope/);
    expect(of('#a').problem).toMatch(/length or number variable #a/);
    expect(of('#width / 0').problem).toMatch(/divides by zero/);
    // Onshape takes "/ 10 mm" as "/ 10, times 1 mm" (0.89.0).
    expect(of('#width / 10 mm').problem).toMatch(/write \/ \(10 mm\)/);
    expect(of('#thk * #width / (10 mm)').mm).toBeCloseTo(24, 9);
    expect(of('(#width').problem).toMatch(/bracket is not closed/);
    for (const bad of ['#width +', '#width 2', '* #width', '()']) expect(of(bad).problem, bad).toMatch(/not complete/);
    for (const bad of ['sqrt(#width)', '#width ^ 2', '#width; 1']) expect(of(bad).problem, bad).toMatch(/use numbers, units, #variables/);
  });
});

describe('rectangles and slots placed by variables (0.52.0)', () => {
  const row = (text) => '<div class="os-list-item"><div class="os-list-item-label"><span class="os-list-item-name">' + text + '</span></div></div>';
  const rows = row('#w = 20 mm') + row('#gap = 10 mm') + row('#l = 40 mm');
  const page = () => setup(rows + '<div class="feature-dialog">Sketch 9 Sketch plane Top plane</div>').gd;

  it('places the nearer edge by what the centre and the size are made of', async () => {
    const { placingEdge } = page();
    expect(await placingEdge({ mm: 30 }, { mm: 20 })).toEqual({ at: 20, text: undefined });
    expect(await placingEdge({ mm: 30 }, { mm: 20, text: '#w' })).toEqual({ at: 20, text: '30 mm - #w / 2' });
    expect(await placingEdge({ mm: -30 }, { mm: 20, text: '#w' })).toEqual({ at: -20, text: '#w / 2 - 30 mm' });
    expect(await placingEdge({ mm: 40, text: '#l' }, { mm: 5 })).toEqual({ at: 37.5, text: '#l - 2.5 mm' });
    expect(await placingEdge({ mm: 32, text: '#l - 8 mm' }, { mm: 24, text: '#w + 4 mm' })).toEqual({ at: 20, text: '#l - #w / 2 - 10 mm' });
  });

  it('ties an edge to the plane only when it belongs there at every size', async () => {
    const { placingEdge } = page();
    // A corner on the Origin: the edge stays at 0 whatever #w is.
    expect((await placingEdge({ mm: 10, text: '#w / 2' }, { mm: 20, text: '#w' })).at).toBe(0);
    // Centred 10 mm out: at 0 only while #w is 20, so the far edge places it.
    expect(await placingEdge({ mm: 10 }, { mm: 20, text: '#w' })).toEqual({ at: 20, text: '10 mm + #w / 2' });
    expect(await placingEdge({ mm: 10, text: '#gap' }, { mm: 20, text: '#w' })).toEqual({ at: 20, text: '#gap + #w / 2' });
    expect(await placingEdge({ mm: 10 }, { mm: 20 })).toEqual({ at: 0, text: undefined });
  });

  it('writes sums that Onshape and the evaluator both read right', () => {
    const { sumText, lengthOf } = page();
    const read = () => ({ kind: 'length', amount: 40 });
    for (const [a, b, sign, text, mm] of [
      [{ mm: 20, text: '#l / 2' }, { mm: -20, text: '-#l / 2' }, -1, '#l', 40],
      [{ mm: 20, text: '#l / 2' }, { mm: -5 }, -1, '#l / 2 + 5 mm', 25],
      [{ mm: 12.5 }, { mm: -20, text: '#l - 60 mm' }, 1, '#l - 47.5 mm', -7.5],
      [{ mm: 0 }, { mm: 40, text: '#l' }, -1, '-#l', -40],
      [{ mm: 100 }, { mm: 10 }, -1, '90 mm', 90],
    ]) {
      expect(sumText(a, b, sign)).toBe(text);
      expect(lengthOf(text, read).mm).toBeCloseTo(mm, 9);
    }
  });

  it('types what a person would: the same value in fewer words (0.80.0)', () => {
    const { plainText, lengthOf } = page();
    const values = { w: 20, l: 40, t: 3.7 };
    const read = (name) => ({ kind: 'length', amount: values[name] });
    for (const [text, plain] of [
      ['#w / 2 + 5 mm - #w / 2', '5 mm'], ['2 * (#w / 2 - 8 mm)', '#w - 16 mm'], ['(#w - (#w - 2 * #t)) / 2', '#t'],
      ['(#w - #l) / 2 - (#w / 2 - #l)', '#l / 2'], ['#w / 2 - #w / 2', '0 mm'], ['-(3 mm - #w)', '#w - 3 mm'],
      ['#w + #w / 2', '1.5 * #w'], ['(#w / 3) + 1 mm + 1 mm', '#w / 3 + 2 mm'], ['-(#w + 2 mm) - 1 mm', '-#w - 3 mm'], ['-(-#w)', '#w'],
    ]) {
      expect(plainText(text)).toBe(plain);
      expect(lengthOf(plain, read).mm).toBeCloseTo(lengthOf(text, read).mm, 9);
    }
    // No shorter, more than a sum, another unit, or a number variable in a product: as it is.
    for (const text of ['#w', '#l - 8 mm', '5 mm + #w / 2', '2 mm + #w * #l / #l + 3 mm', '#w * #l / (10 mm) + 0 mm', '(#w - 1 in) - (#w - 2 in)', '#t + 2 * 5 mm * #w', '#w +'])
      expect(plainText(text)).toBe(text);
  });

  it('takes expressions for a rectangle\'s centre and a slot\'s ends, and says which one is wrong', async () => {
    const gd = page();
    await expect(gd.rectangle({ width: 5, height: 5, center: ['#l / 2 - 8 mm', 0] })).rejects.toThrow(/No 3D viewport/);
    expect((await gd.rectangle({ width: 5, height: 5, center: ['#l / 2 - 8', 0] })).reason).toMatch(/^center: .*give the number a unit/);
    expect((await gd.shapes([{ rectangle: { width: 5, height: 5, center: [0, '#nope'] } }])).reason).toMatch(/^Shape 0: center: .*#nope/);
    await expect(gd.slot({ from: ['-#l / 2', 0], to: ['#l / 2', 0], width: 6 })).rejects.toThrow(/No 3D viewport/);
    expect((await gd.slot({ from: [1, 1], to: ['#w - 20 mm', 1], width: 6 })).reason).toMatch(/^to: .*works out to 0/);
    expect((await gd.slot({ from: [0, '#nope'], to: [9, 1], width: 6 })).reason).toMatch(/^from: .*#nope/);
  });

  it('ties an outline together by what its points are made of (0.55.0)', async () => {
    const { profileTies, planProfile } = page();
    const ties = (points, typed) => profileTies(planProfile({ points }), typed);
    // An L with a corner on the Origin: nothing mirrored, three groups each way.
    const L = [[0, 0], [40, 0], [40, 10], [10, 10], [10, 20], [0, 20]];
    const l = await ties(L);
    expect(l.pairs).toEqual([[], []]);
    expect(l.groups.map((g) => new Set(g).size)).toEqual([3, 3]);
    // A T centred on u = 0: the bar and the stem each get their whole width.
    const T = [[-20, 0], [20, 0], [20, 10], [5, 10], [5, 30], [-5, 30], [-5, 10], [-20, 10]];
    expect((await ties(T)).pairs).toEqual([[{ i: 1, j: 0, value: 40 }, { i: 3, j: 6, value: 10 }], []]);
    const u = ['-#l / 2', '#l / 2', '#l / 2', '#gap - 5 mm', '#gap - 5 mm', '5 mm - #gap', '5 mm - #gap', '-#l / 2'];
    expect((await ties(T, u.map((t) => [t]))).pairs[0]).toEqual([{ i: 1, j: 0, value: '#l' }, { i: 3, j: 6, value: '2 * #gap - 10 mm' }]);
    // Mirrored only while #l is 40: no Symmetric, so the left side stays where it was put.
    expect((await ties([[-20, 0], [20, 0], [20, 10], [-20, 10]], [undefined, ['#l / 2'], ['#l / 2']])).pairs[0]).toEqual([]);
    // Only the negative side given as text: the whole width is still positive, in mm and where a unit keeps it as given.
    const left = async (text) => (await ties([[-5, 0], [5, 0], [5, 10], [-5, 10]], [[text], undefined, undefined, [text]])).pairs[0][0].value;
    expect(await left('#gap - #gap - 5 mm')).toBe('10 mm');
    expect(await left('#gap - 0.5 cm - #gap')).toBe('-2 * (#gap - 0.5 cm - #gap)');
    // Upright only while #gap is 10.
    const thin = [undefined, undefined, undefined, ['#gap'], [undefined, '#w'], [undefined, '#w']];
    expect((await ties(L, thin)).problem).toMatch(/Points 3 and 4 have the same u only at the variables' values now/);
  });

  it('finds where an arc runs smoothly into the next line (0.68.0)', async () => {
    const { smoothJoins, planProfile } = page();
    const joins = (points, typed, close) => smoothJoins(planProfile({ points, close }), typed);
    const arc = (to) => ({ to, arc: 'tangent' });
    // A slot: both ends, the closing arc running into the first line.
    const slot = [[10, 5], [50, 5], arc([50, 25]), [10, 25]];
    expect(await joins(slot, [], 'tangent')).toEqual([
      { arc: 1, line: 2, from: 1, to: 2, turn: 'half', axis: 0, broken: false },
      { arc: 3, line: 0, from: 3, to: 0, turn: 'half', axis: 0, broken: false },
    ]);
    // Its ends level by variables: the same text stays, 50 only today does not.
    expect((await joins(slot, [undefined, ['#l + 10 mm'], ['#l + 10 mm']], 'tangent'))[0].broken).toBe(false);
    expect((await joins(slot, [undefined, ['#l + 10 mm'], undefined], 'tangent'))[0].broken).toBe(true);
    // A rounded corner: its radius, by name when the points say it.
    const plate = [[5, 5], [40, 5], arc([50, 15]), [50, 40], [5, 40]];
    expect(await joins(plate)).toMatchObject([{ arc: 1, line: 2, turn: 'quarter', broken: false, radius: { mm: 10, text: undefined } }]);
    const typed = (u, v) => [undefined, [u], ['#l + 10 mm', v], ['#l + 10 mm'], undefined];
    expect((await joins(plate, typed('#l + 10 mm - #gap', '5 mm + #gap')))[0]).toMatchObject({ broken: false, radius: { text: '#gap' } });
    expect((await joins(plate, typed('#l', '15 mm')))[0]).toMatchObject({ broken: false, radius: { text: undefined } });
    expect((await joins(plate, typed('#l + 10 mm - #gap / 2 - 5 mm', '10 mm + #gap / 2')))[0].radius.text).toBe('#gap / 2 + 5 mm');
    // Always 10 mm, so typed as a number, and Equal to another corner of 10 mm.
    expect((await joins(plate, typed('#l')))[0]).toMatchObject({ broken: false, radius: { mm: 10, text: undefined } });
    // The corner is round only while #gap is 10.
    expect((await joins(plate, typed('#l + 10 mm - #gap')))[0]).toMatchObject({ broken: true, radius: { text: undefined } });
    // A sharp join, and an open end, take no Tangent.
    expect(await joins([[20, 15], [90, 15], [90, 25], arc([80, 35]), [60, 35], arc([40, 45]), [20, 30]])).toHaveLength(1);
    expect(await smoothJoins(planProfile({ points: [[0, 0], [10, 0], arc([20, 10])], open: true }))).toEqual([]);
    // A line at an angle: smooth as numbers, not to be told with variables.
    const lean = [[0, 0], [30, 40], arc([70, 40]), [100, 0]];
    expect(await joins(lean)).toMatchObject([{ turn: null, broken: false }]);
    expect((await joins(lean, [undefined, undefined, undefined, ['#l + 60 mm']]))[0].broken).toBe(true);
  });

  it('places nothing that follows from a corner radius (0.68.0)', () => {
    const { whatFollows } = page();
    // The plate above: 0-1 level, arc 1-2, 2-3 upright, 3-4 level, 4-0 upright.
    const groups = [[0, 1, 2, 2, 0], [0, 0, 2, 3, 3]];
    const q = { from: 1, to: 2 };
    const run = (held, known = []) => {
      const radii = new Set(known);
      whatFollows(groups, [q], held, radii);
      return [held, radii.size];
    };
    expect(run([[0, 3], [0, 3]])).toEqual([[[0, 3], [0, 3]], 0]);
    // With the radius, both ends follow from their lines.
    expect(run([[0, 3], [0, 3]], [q])).toEqual([[[0, 3, 1], [0, 3, 2]], 1]);
    // With both ends on one axis, the radius and the other axis follow.
    expect(run([[0, 3, 1], [0, 3]])).toEqual([[[0, 3, 1], [0, 3, 2]], 1]);
  });

  it('works out where a line at an angle ends (0.70.0)', () => {
    const { slopeEnd, planProfile } = page();
    // 45 degrees up to v = 20, and leaning left at 120.
    expect(slopeEnd([10, 0], [null, 20], 45).to[0]).toBeCloseTo(30, 9);
    expect(slopeEnd([10, 0], [null, 20], 120)).toEqual({ to: [10 - 20 / Math.sqrt(3), 20].map((n) => expect.closeTo(n, 9)), free: 0 });
    expect(slopeEnd([10, 0], [30, null], 45)).toEqual({ to: [30, expect.closeTo(20, 9)], free: 1 });
    // Both given: they have to agree, and the reason says where it is.
    expect(slopeEnd([10, 0], [30, 20], 45)).toEqual({ to: [30, 20] });
    expect(slopeEnd([10, 0], [32, 20], 45).problem).toMatch(/does not lean 45 degrees: at v = 20 that is u = 30\./);
    for (const bad of [0, 90, 180, -30, '30', NaN]) expect(slopeEnd([0, 0], [null, 5], bad).problem).toMatch(/degrees from level/);
    expect(slopeEnd([0, 0], [null, null], 30).problem).toMatch(/one of them null/);
    const plan = planProfile({ points: [[0, 0], [60, 0], { to: [null, 20], angle: 135 }, [0, 20]] });
    expect(plan.vertices[2][0]).toBeCloseTo(40, 9);
    expect(plan.segments[1].slope).toEqual({ deg: 135, free: 0 });
    expect(plan.area).toBeCloseTo(1000, 6);
    expect(planProfile({ points: [{ to: [0, 0], angle: 30 }, [60, 0], [0, 20]] }).reason).toMatch(/^Point 0: the first point/);
    expect(planProfile({ points: [[0, 0], [60, 0], { to: [null, 20], angle: 30, arc: 'tangent' }] }).reason).toMatch(/an arc takes no angle/);
    expect(planProfile({ points: [[0, 0], [60, null], [0, 20]] }).reason).toMatch(/Point 1 needs/);
  });

  it('measures a leaning line from a level or upright line beside it (0.70.0)', () => {
    const { slopeDimensions, planProfile } = page();
    const values = (points, text) => slopeDimensions(planProfile({ points }), 1, text).map((d) => d.value);
    // Leaning in: the corner is open 45 degrees; the line above it opens 135; the upright one is met at 45.
    const inward = [[0, 0], [60, 0], { to: [null, 20], angle: 135 }, [0, 20]];
    expect(values(inward)).toEqual([45, 135, 45].map((n) => expect.closeTo(n, 6)));
    expect(values(inward, '#lean')).toEqual(['180 deg - #lean', '#lean', expect.stringMatching(/#lean/)]);
    // Leaning out by 60 from level.
    const outward = [[0, 0], [60, 0], { to: [null, 20], angle: 60 }, [0, 20]];
    expect(values(outward)[0]).toBeCloseTo(120, 6);
    expect(values(outward, '#lean').slice(0, 2)).toEqual(['180 deg - #lean', '#lean']);
    // Nothing level or upright to measure from.
    expect(slopeDimensions(planProfile({ points: [[0, 0], [30, 10], { to: [null, 40], angle: 100 }] }), 1)).toEqual([]);
  });

  it('lets one end of a leaning line follow from its angle (0.70.0)', () => {
    const { whatFollows, freeEnd, planProfile } = page();
    const plan = planProfile({ points: [[0, 0], [60, 0], [40, 20], [0, 20]] });
    const groups = [[0, 1, 2, 0], [0, 0, 2, 2]];
    // v = 20 is shared with the level line above, so u follows, unless u is given by a variable.
    expect(freeEnd(plan, groups, [], 2)).toBe(0);
    expect(freeEnd(plan, groups, [undefined, undefined, ['#w']], 2)).toBe(1);
    expect(freeEnd(plan, groups, [undefined, undefined, ['#w', '#h']], 2)).toBe(null);
    const s = { from: 1, to: 2 };
    const run = (held, known) => {
      whatFollows(groups, [], held, known, [s]);
      return [held, known.has(s)];
    };
    expect(run([[0, 1], [0, 3]], new Set())).toEqual([[[0, 1], [0, 3]], false]);
    expect(run([[0, 1], [0, 3]], new Set([s]))).toEqual([[[0, 1, 2], [0, 3]], true]);
    // With all four in place the angle is settled already.
    expect(run([[0, 1, 2], [0, 3]], new Set())[1]).toBe(true);
  });

  it('lets the mirror twin of a waiting corner wait with it (0.70.0)', () => {
    const { waitTogether } = page();
    // A dovetail: 2 follows from the angle, 3 mirrors it; 4 lies above 3.
    const waits = [[false, false, true, false, false], [false, false, false, false, false]];
    waitTogether([[0, 1, 2, 3, 3], [0, 0, 2, 2, 4]], [[{ i: 1, j: 0 }, { i: 2, j: 3 }], []], waits);
    expect(waits[0]).toEqual([false, false, true, true, true]);
    expect(waits[1]).not.toContain(true);
  });

  it('checks only the drawn corners that no other reading proves (0.69.0)', async () => {
    const { unreadVertices, smoothJoins, planProfile } = page();
    const unread = async (o) => {
      const plan = planProfile(o);
      return unreadVertices(plan, await smoothJoins(plan));
    };
    const arc = (to) => ({ to, arc: 'tangent' });
    expect(await unread({ points: [[0, 0], [40, 0], [40, 10], [0, 10]] })).toEqual([]);
    expect(await unread({ points: [[10, 5], [50, 5], arc([50, 25]), [10, 25]], close: 'tangent' })).toEqual([]);
    // A sloped line is not read, nor an arc that ends in a corner.
    expect(await unread({ points: [[0, 0], [40, 0], [30, 10], [0, 10]] })).toEqual([1, 2]);
    expect(await unread({ points: [[0, 0], [40, 0], arc([50, 10]), [0, 10]] })).toEqual([1, 2]);
    // Open: an end has one segment.
    expect(await unread({ points: [[0, 0], [40, 0], [50, 10]], open: true })).toEqual([1, 2]);
  });

  it('turns a hidden sketch tool on with its key, and searches for it when the key does something else (0.69.0)', async () => {
    const run = async (bound) => {
      const { gd, doc } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>');
      const heard = [];
      doc.addEventListener('keydown', (e) => {
        heard.push(e.key);
        if (e.key !== 't' || !bound) return;
        const el = doc.createElement('div');
        el.className = 'tool is-activatable is-active';
        el.setAttribute('data-original-title', 'Tangent (t)');
        doc.body.append(el);
      });
      const r = await gd.activate('Tangent').then(() => 'on', (e) => e.message);
      return [r, heard];
    };
    expect(await run(true)).toEqual(['on', ['t']]);
    const [why, heard] = await run(false);
    expect(why).toMatch(/there is no tool search/);
    expect(heard).toEqual(['t', 'Escape']);
  });

  it('dimensions the largest size first, its label outside the others', () => {
    const { largestFirst } = page();
    const size = (n) => Math.abs(n);
    expect(largestFirst([5, 20, -75, 60], size, true)).toEqual({ order: [-75, 5, 20, 60], stacked: [5, 20, 60, -75] });
    // Only the first dimension of a sketch scales it.
    expect(largestFirst([5, 20, -75], size, false)).toEqual({ order: [5, 20, -75], stacked: [5, 20, -75] });
    expect(largestFirst([], size, true).order).toEqual([]);
  });

  it('presses an arc only where the press selects that arc', async () => {
    const { bendSpot } = page();
    const read = ['Point:1.000mm2.000mm0.000mm', 'Radius:9.900mm'];
    const spot = await bendSpot({ from: [50, 5], center: [50, 15], radius: 10, sweep: Math.PI }, 0.8, async () => read.shift());
    expect(spot[0]).toBeCloseTo(50 + 10 * Math.sin(0.35 * Math.PI));
    expect(await bendSpot({ from: [50, 5], center: [50, 15], radius: 10, sweep: Math.PI }, 0.8, async () => 'Radius:4.000mm')).toBe(null);
  });

  it('gives each dimension\'s place back in mm (0.57.0)', () => {
    const { labelsOf } = page();
    // 5 px a mm, v upwards, the Origin 100 px right of the middle and 50 px above it.
    const frame = { origin: [100, -50], sx: 5, sy: -5 };
    expect(labelsOf(frame, [
      ['width', { ok: true, value: '#w', spot: [150, 25] }, 40],
      ['u', { ok: true, value: '12 mm', mm: 12, label: [6, -20] }],
      ['v', { ok: true, constraint: 'Symmetric' }],
      ['height', { ok: false, value: '3 mm', spot: [0, 0] }, 3],
      ['diameter', undefined, 5],
    ])).toEqual([
      { of: 'width', value: '#w', mm: 40, label: [10, -15] },
      { of: 'u', value: '12 mm', mm: 12, label: [6, -20] },
    ]);
  });

  it('takes equal only for a circle, and only true or false', async () => {
    const { gd } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>');
    const circle = (o) => ({ circle: { diameter: 5, center: [0, 9], ...o } });
    const box = { rectangle: { width: 9, height: 9, center: [0, 0], equal: false } };
    expect((await gd.shapes([circle({ equal: 'no' })])).reason).toMatch(/^Shape 0: equal is for a circle/);
    expect((await gd.shapes([circle(), box])).reason).toMatch(/^Shape 1: equal is for a circle/);
  });

  it('presses a line only where the press selects that line', async () => {
    const { lineSpot } = page();
    const line = { from: [0, 0], to: [50, 0] };
    const spot = (reads) => {
      const at = [];
      return lineSpot(line, 0.8, async (p) => (at.push(p), reads[at.length - 1])).then((r) => [r, at.length]);
    };
    // Not dimensioned yet, so a little short is still this line.
    expect(await spot(['Length:49.881mm'])).toEqual([[15, 0], 1]);
    // A point of another sketch, then an edge of a part, then the line.
    expect(await spot(['Point:14.141mm95.178mm0.000mm', 'Length:80.000mm', 'Length:50.000mm'])).toEqual([[37.5, 0], 3]);
    expect(await spot([null])).toEqual([null, 5]);
  });

  it('keeps a dimension label on the canvas and off the view cube', () => {
    const { labelSpot } = page();
    const frame = { size: [1000, 400] };
    expect(labelSpot(frame, [100, 50])).toEqual([100, 50]);
    // The cube is the upper right 165 by 170: the label goes below it.
    expect(labelSpot(frame, [420, -150])).toEqual([420, -15]);
    expect(labelSpot(frame, [900, 250])).toEqual([485, 185]);
    expect(labelSpot(frame, [900, -900])).toEqual([485, -15]);
  });

  it('reads a corner again when it read nothing, not when it read wrong', async () => {
    const { readAll } = page();
    const reads = { a: [{ ok: true, read: [1, 1] }], b: [{ ok: false, read: null }, { ok: true, read: [2, 2] }], c: [{ ok: false, read: [9, 9] }, { ok: true, read: [3, 3] }] };
    const out = await readAll(['a', 'b', 'c'], async (p) => reads[p].shift());
    expect(out.map((r) => r.ok)).toEqual([true, true, false]);
    const never = await readAll(['x'], async () => ({ ok: false, read: null }));
    expect(never[0].ok).toBe(false);
  });

  it('writes a whole width from half of one', () => {
    const { doubledText, lengthOf } = page();
    const read = () => ({ kind: 'length', amount: 40 });
    for (const [half, whole, mm] of [['#l / 2', '#l', 40], ['#l/2', '#l', 40], ['#l', '2 * #l', 80], ['#l / 2 - 3 mm', '#l - 6 mm', 34], ['#l * 3 / 2', '3 * #l', 120]]) {
      expect(doubledText(half)).toBe(whole);
      expect(lengthOf(whole, read).mm).toBeCloseTo(mm, 9);
    }
  });

  it('takes variables in the points of an outline, and says which point is wrong', async () => {
    const gd = page();
    const at = (p) => [[0, 0], p, [45, 12], { to: ['#gap / 2', 30], arc: 'tangent' }];
    await expect(gd.profile({ points: at(['#l', 0]) })).rejects.toThrow(/No 3D viewport/);
    expect((await gd.profile({ points: at(['#nope', 0]) })).reason).toMatch(/^Point 1: .*#nope/);
    expect((await gd.shapes([{ profile: { points: at([40, '#l - 40']) } }])).reason).toMatch(/^Shape 0: Point 1: .*give the number a unit/);
    expect((await gd.profile({ points: at([40, '#l - 40 mm']) })).reason).toMatch(/^Point 1: .*works out to 0: give 0/);
    expect((await gd.profile({ points: [[0, 0], ['#l', 0], [40, 10]] })).reason).toMatch(/Points 1 and 2 have the same u only/);
  });

  it('holds a slot centred only when its ends mirror each other at every value', async () => {
    const { slotTwin } = page();
    expect(await slotTwin([-10, 0], [10, 0])).toBe(0);
    expect(await slotTwin([5, 8], [5, -8])).toBe(1);
    expect(await slotTwin([-10, 0], [12, 0])).toBe(null);
    expect(await slotTwin([-20, 0], [20, 0], { from: ['-#l / 2'], to: ['#l / 2'] })).toBe(0);
    expect(await slotTwin([5, 10], [5, -10], { from: [undefined, '#gap'], to: [undefined, '-#gap'] })).toBe(1);
    // Mirrored only while #gap is 10, and while #gap is half of #w.
    expect(await slotTwin([10, 0], [-10, 0], { from: ['#gap'] })).toBe(null);
    expect(await slotTwin([10, 0], [-10, 0], { from: ['#gap'], to: ['-#w / 2'] })).toBe(null);
  });

  it('refuses a slot that is level only at the values its variables have now', async () => {
    const gd = page();
    expect((await gd.slot({ from: [0, '#gap'], to: [30, 10], width: 6 })).reason).toMatch(/same v only at the variables' values now/);
    expect((await gd.slot({ from: ['#gap', 0], to: ['#w / 2', 30], width: 6 })).reason).toMatch(/same u only/);
    await expect(gd.slot({ from: [0, '#gap'], to: [30, '#gap'], width: 6 })).rejects.toThrow(/No 3D viewport/);
  });
});

describe('hole, fillet and chamfer sizes from variables (0.50.0)', () => {
  const points = { view: 'Top', at: [[10, 0]] };
  it('takes a number or text with a variable, and no bare text', async () => {
    const { gd } = setup();
    const r = (o) => gd.holeProblem({ points, diameter: 5, ...o });
    expect(r({ diameter: '#hole_d' })).toBe(null);
    expect(r({ diameter: '#hole_d + 1 mm', end: 'Blind', depth: '#thk / 2' })).toBe(null);
    expect(r({ diameter: '#hole_d', counterbore: { diameter: '#hole_d * 1.8', depth: 3 } })).toBe(null);
    expect(r({ diameter: '#hole_d', countersink: { diameter: 11, angle: 90 } })).toBe(null);
    for (const bad of ['5', '5 mm', '', '#', 0, NaN]) expect(r({ diameter: bad })).toMatch(/text with a variable/);
    // Still compared when both are numbers.
    expect(r({ counterbore: { diameter: 4, depth: 3 } })).toMatch(/larger than the hole/);
    expect(r({ end: 'Blind', depth: 2, counterbore: { diameter: 9, depth: 3 } })).toMatch(/less than the hole depth/);
    const edges = { view: 'Top', at: [[0, 0]] };
    expect((await gd.fillet({ edges, radius: '3' })).reason).toMatch(/radius must be a positive number of mm or text with a variable/);
    expect((await gd.chamfer({ edges, distance: '3 mm' })).reason).toMatch(/distance must be a positive number of mm or text with a variable/);
  });
});

describe('constrain and draw in mm (0.49.0)', () => {
  it('refuses points it cannot use before touching the page', async () => {
    expect((await setup().gd.constrain('Horizontal', [[1, 0]], { mm: true })).reason).toMatch(/Open a sketch first/);
    const { gd } = setup('<div class="feature-dialog">Sketch 9 Sketch plane Top plane</div>');
    expect((await gd.constrain('Horizontal', [], { mm: true })).reason).toMatch(/one or more points .*or a row's name/);
    expect((await gd.constrain('Horizontal', [[1]], { mm: true })).reason).toMatch(/one or more points/);
    // A row's name is a pick for a constraint, not a point to draw through.
    expect((await gd.draw('Line', [[0, 0], 'Origin'], { mm: true })).reason).toMatch(/one or more points/);
  });
});

describe('showOnly, showAgain and assignMaterial (0.47.0)', () => {
  const row = (name, hidden) => '<div class="os-list-item' + (hidden ? ' ' + SEL.hiddenRowClass : '') + '"><svg><use href="#svg-icon-part"></use></svg>' +
    '<div class="os-list-item-label"><span class="os-list-item-name">' + name + '</span></div><span class="ns-visibility-icon"></span></div>';
  const crowd = (names) => {
    const { doc, window, gd } = setup('<div id="crowd"><div class="os-list-item ns-list-item-not-selectable os-parts-heading-item">' +
      '<div class="os-list-item-label"><span class="os-list-item-name">Parts</span></div></div>' + names.map(([n, h]) => row(n, h)).join('') + '</div>');
    instant(window);
    // Only this page's own rows count: the fixture's list is taken out.
    for (const el of doc.querySelectorAll(SEL.listItem)) if (!el.closest('#crowd')) el.remove();
    for (const el of doc.querySelectorAll('#crowd .ns-visibility-icon')) {
      el.addEventListener('click', () => el.closest(SEL.listItem).classList.toggle(SEL.hiddenRowClass));
    }
    const hidden = () => Array.from(doc.querySelectorAll('#crowd .' + SEL.hiddenRowClass + ' .os-list-item-name')).map((e) => e.textContent);
    return { doc, gd, hidden };
  };

  it('hides only the parts that show, and shows only those again', async () => {
    const { gd, hidden } = crowd([['Base', false], ['Lid', false], ['Old try', true], ['Pin', false]]);
    expect(await gd.showOnly('Lid')).toEqual({ ok: true, showing: ['Lid'], hidden: ['Base', 'Pin'] });
    expect(hidden()).toEqual(['Base', 'Old try', 'Pin']);
    // Another part: what was hidden comes back first, so nothing is forgotten.
    expect((await gd.showOnly(['Base', 'Pin'])).hidden).toEqual(['Lid']);
    expect(hidden()).toEqual(['Lid', 'Old try']);
    expect(await gd.showAgain()).toMatchObject({ ok: true, shown: ['Lid'] });
    // Hidden by the user, so still hidden.
    expect(hidden()).toEqual(['Old try']);
  });

  it('refuses a part that is missing, or that the user hid, and changes nothing', async () => {
    const { gd, hidden } = crowd([['Base', false], ['Old try', true]]);
    expect((await gd.showOnly('Lid')).reason).toMatch(/No part named Lid/);
    expect((await gd.showOnly('Old try')).reason).toMatch(/ask the user before showing it/);
    expect((await gd.showOnly([])).reason).toMatch(/Name the part/);
    expect(hidden()).toEqual(['Old try']);
  });

  it('takes a material by its exact name and refuses one that only finds others', async () => {
    const library = ['ABS', 'ABS M30', 'PC/ABS', 'Aluminum - 6061'];
    const page = (has = '') => {
      const { doc, gd } = crowd([['Base', false]]);
      doc.body.insertAdjacentHTML('beforeend', '<li class="context-menu-item"><span>' + (has ? 'Edit' : 'Assign') + ' material…</span></li>');
      let taken = null;
      doc.querySelector('li.context-menu-item').addEventListener('click', () => {
        doc.body.insertAdjacentHTML('beforeend', '<div class="material-dialog"><span class="ui-select-toggle"><i>Search by material or category</i> <b>' + has + '</b></span><input class="ui-select-search">' +
          '<div id="found"></div><div class="ns-dialog-button-ok disabled"></div><div class="ns-dialog-button-cancel"></div></div>');
        const d = doc.querySelector('.material-dialog');
        const search = d.querySelector('input');
        search.addEventListener('input', () => {
          d.querySelector('#found').innerHTML = library.filter((n) => n.toLowerCase().includes(search.value.toLowerCase()))
            .map((n) => '<div class="ui-select-choices-row"><div>' + n + '</div><small>Density: 1 g/cm<sup>3</sup></small></div>').join('');
          for (const r of d.querySelectorAll('.ui-select-choices-row')) {
            r.addEventListener('click', () => { taken = r.firstElementChild.textContent; d.querySelector('.ns-dialog-button-ok').classList.remove('disabled'); });
          }
        });
        for (const b of ['ok', 'cancel']) d.querySelector('.ns-dialog-button-' + b).addEventListener('click', () => d.remove());
      });
      return { doc, gd, taken: () => taken };
    };
    const abs = page();
    // This page has no mass panel, so only the choice is judged here.
    expect((await abs.gd.assignMaterial({ part: 'Base', material: 'abs' })).reason).not.toMatch(/No material is named/);
    expect(abs.taken()).toBe('ABS');
    // The material it has already: nothing is chosen, and that is no failure (0.87.0).
    const same = page('ABS');
    expect((await same.gd.assignMaterial({ part: 'Base', material: 'abs' })).reason).not.toMatch(/not taken/);
    expect(same.taken()).toBe(null);
    expect(same.doc.querySelector('.material-dialog')).toBe(null);
    const partial = page();
    expect((await partial.gd.assignMaterial({ part: 'Base', material: '6061' })).reason).toBe('No material is named exactly "6061". The library has: Aluminum - 6061');
    expect(partial.taken()).toBe(null);
    expect(partial.doc.querySelector('.material-dialog')).toBe(null);
    expect((await partial.gd.assignMaterial({ part: 'Base' })).reason).toMatch(/material needs a name/);
  });
});

describe('flexTest (0.46.0)', () => {
  it('refuses a test it cannot run before touching the page', async () => {
    const { gd } = setup();
    const r = (o) => gd.flexProblem({ name: 'width', value: 60, parts: 'Part 1', ...o });
    expect(r({})).toBe(null);
    expect(r({ centred: ['x', 'y'], volumes: 9600 })).toBe(null);
    expect(r({ name: '#width' })).toMatch(/name must be/);
    expect(r({ value: '60 mm' })).toMatch(/value must be a number/);
    expect(r({ parts: [] })).toMatch(/parts needs/);
    expect(r({ centred: 'u' })).toMatch(/centred must be/);
    expect(r({ volumes: [1, 2] })).toMatch(/one expected volume/);
    expect((await gd.flexTest({ name: 'width', value: 60 })).reason).toMatch(/parts needs/);
  });

  // A page with one part that measures, and a variable #width whose Edit opens the given dialog.
  const variablePage = (dialog, closes = true) => {
    const { doc, window, gd } = setup(`
      <button class="mass-properties" data-bs-original-title="Display mass and section properties"></button>
      <div class="feature-dialog mass-property-dialog" style="display:none">
        <li class="os-param-selection-list-entry">Part 1</li><input data-automation-tooltip-text="Volume: 100 mm³"><div class="ns-dialog-button-cancel"></div>
      </div>`);
    let clock = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    window.setTimeout = (fn, ms) => { clock += ms || 0; fn(); };
    const like = Array.from(doc.querySelectorAll(SEL.listItem)).find((r) => r.querySelector(SEL.listItemName).textContent === 'Sketch 1');
    const row = like.cloneNode(true);
    row.querySelector(SEL.listItemName).textContent = '#width = 40 mm';
    like.after(row);
    selectableRows(doc);
    const panel = doc.querySelector('.mass-property-dialog');
    let shown = false;
    Object.defineProperty(panel, 'offsetParent', { get: () => (shown ? doc.body : null) });
    panel.getClientRects = () => (shown ? [1] : []);
    doc.querySelector('.mass-properties').addEventListener('click', () => { shown = true; });
    panel.querySelector('.ns-dialog-button-cancel').addEventListener('click', () => { shown = false; });
    const menu = doc.createElement('li');
    menu.className = SEL.contextMenuItem.split('.').pop();
    menu.textContent = SEL.menu.edit;
    const opened = [];
    const late = { on: 0 };
    menu.addEventListener('click', () => {
      if (opened.length + 1 === late.on) {
        opened.push(null); // nothing shows while it is waited for
        return;
      }
      doc.body.insertAdjacentHTML('beforeend', dialog);
      const d = gd.openDialog();
      opened.push(d);
      const ok = d.querySelector(SEL.dialogOk);
      if (ok) {
        ok.addEventListener('click', () => {
          row.querySelector(SEL.listItemName).textContent = '#width = ' + d.querySelector(SEL.numberField).value;
          d.remove();
        });
      }
      if (closes) d.querySelector(SEL.dialogCancel).addEventListener('click', () => d.remove());
    });
    doc.body.append(menu);
    return { gd, opened, row, late };
  };
  const cancel = '<button class="ns-dialog-button-cancel"></button>';

  it('types a new value in the unit that the variable has (0.90.0)', async () => {
    const box = dialogHtml.replace('Radius', 'Value').replace(/<\/div>\s*$/, '<button class="ns-dialog-button-ok"></button>' + cancel + '</div>');
    try {
      for (const [now, typed] of [['8', '12'], ['135 deg', '12 deg'], ['40 mm', '12 mm']]) {
        const { gd, row } = variablePage(box);
        row.querySelector(SEL.listItemName).textContent = '#width = ' + now;
        expect(await gd.setVariable({ name: 'width', value: 12 })).toMatchObject({ ok: true, row: '#width = ' + typed });
        vi.restoreAllMocks();
      }
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('changes nothing and leaves no dialog open when the variable has no value to read', async () => {
    try {
      const { gd, opened } = variablePage('<div class="feature-dialog">Edit variable' + cancel + '</div>');
      const r = await gd.flexTest({ name: 'width', value: 60, parts: 'Part 1' });
      expect(opened.length).toBe(1);
      expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/Value/) });
      expect(gd.openDialog()).toBeFalsy();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('stops before the change when the variable is worked out, or its dialog does not close', async () => {
    const dialog = (value) => dialogHtml.replace('Radius', 'Value').replace(/value="[^"]*"/, 'value="' + value + '"').replace(/<\/div>\s*$/, cancel + '</div>');
    try {
      const out = variablePage(dialog('#a + 2 mm'));
      expect((await out.gd.flexTest({ name: 'width', value: 60, parts: 'Part 1' })).reason).toMatch(/worked out/);
      expect(out.opened.length).toBe(1);
      vi.restoreAllMocks();
      const stuck = variablePage(dialog('40 mm'), false);
      expect((await stuck.gd.flexTest({ name: 'width', value: 60, parts: 'Part 1' })).reason).toMatch(/did not close; nothing was changed/);
      expect(stuck.opened.length).toBe(1);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('keeps trying to put the variable back when its dialog opens late', async () => {
    const box = dialogHtml.replace('Radius', 'Value').replace(/value="[^"]*"/, 'value="40 mm"')
      .replace(/<\/div>\s*$/, '<button class="ns-dialog-button-ok"></button>' + cancel + '</div>');
    try {
      const { gd, opened, row, late } = variablePage(box);
      late.on = 3; // 1: the look, 2: the change, 3: the first try at putting it back
      const r = await gd.flexTest({ name: 'width', value: 60, parts: 'Part 1' });
      expect(row.textContent).toMatch(/#width = 40 mm/);
      expect(r.restored).toBe(true);
      expect(opened.length).toBe(4);
      // This page's part never changes, which is all that is wrong here.
      expect(r.reason).toMatch(/Nothing changed/);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('tells a part that stays centred from one that slides, which volume alone cannot', () => {
    const { gd } = setup();
    const plate = (width, x) => [{ volume: width * 40 * 3, centre: [x, 0, 1.5] }];
    const run = (flexed, o = {}, after = plate(60, 0)) => gd.flexFault({ before: plate(60, 0), flexed, after }, ['Part 1'], o);
    expect(run(plate(80, 0), { centred: ['x', 'y'], volumes: 9600 })).toBe(null);
    // Placed by a 30 mm distance to its left edge: right volume, centre 10 mm off.
    expect(run(plate(80, 10), { volumes: 9600 })).toBe(null);
    expect(run(plate(80, 10), { centred: 'x', volumes: 9600 })).toMatch(/did not stay centred: .* x = 0 to 10 mm/);
    expect(run(plate(80, 0), { volumes: 9500 })).toMatch(/measures 9600 mm³ at the new size, not 9500/);
    expect(run(plate(60, 0))).toMatch(/Nothing changed/);
    expect(run(plate(60, 5))).toBe(null);
    expect(run(plate(80, 0), {}, plate(80, 0))).toMatch(/did not come back/);
    expect(run([{ volume: 9600 }], { centred: 'x' })).toMatch(/no centre of mass for a part without a material/);
  });
});

describe('zoomTo (0.45.0)', () => {
  it('refuses without an open sketch or two corners', async () => {
    expect((await setup().gd.zoomTo({ from: [0, 0], to: [9, 9] })).reason).toMatch(/Open a sketch first/);
    const open = setup('<div class="feature-dialog">Sketch 9 Sketch plane Top plane</div>').gd;
    expect((await open.zoomTo({ from: [0, 0] })).reason).toMatch(/two opposite corners/);
    expect((await open.zoomTo({ from: [0], to: [9, 9] })).reason).toMatch(/two opposite corners/);
  });

  it('makes room for a slot as Onshape draws it first, 20 mm wide (0.86.0)', () => {
    const { gd } = setup();
    const at = (pxPerMm, origin = [0, 0]) => ({ origin, sx: pxPerMm, sy: -pxPerMm, pxPerMm, size: [1054, 526] });
    // Read live 2026-12-26: a 6 x 2 slot at 46 px per mm, where 20 mm is 916 px.
    expect(gd.slotRoom(at(45.8, [333, -14]), [-11, 0], [-5, 0])).toEqual({ from: [-21, -10], to: [5, 10] });
    expect(gd.slotRoom(at(10), [-11, 0], [-5, 0])).toBe(null);
    // Upright: 10 mm to each side, and past each end.
    expect(gd.slotRoom(at(30), [4, 8], [4, 2])).toEqual({ from: [-6, -8], to: [14, 18] });
  });

  it('puts a dimension\'s label nearer when 8 mm is off the canvas (0.86.0)', () => {
    const { gd } = setup();
    const at = (pxPerMm) => ({ origin: [333, -14], sx: pxPerMm, sy: -pxPerMm, pxPerMm, size: [1054, 526] });
    const slot = { kind: 'horizontal', from: [-11, 0], to: [-5, 0], value: 6 };
    const near = gd.dimensionTries(at(45.8), slot).map((t) => t.place[1] * 45.8);
    expect(near.map(Math.round)).toEqual([-35, 35]);
    // On the canvas, 8 mm stays the first choice, and a place asked for goes before it.
    expect(gd.dimensionTries(at(10), slot).map((t) => t.place[1])).toEqual([-8, 8, -3.5, 3.5]);
    expect(gd.dimensionTries(at(10), { ...slot, place: [-8, 5] })[0].place).toEqual([-8, 5]);
    // Far out, 35 px is the more.
    expect(gd.dimensionTries(at(2), { ...slot, from: [-110, 0], to: [-50, 0] }).map((t) => t.place[1])).toEqual([-17.5, 17.5]);
  });

  it('frames the area and the Origin, with room for labels, and stays on the canvas', () => {
    const { gd } = setup();
    // Read live: the crowded Top view, 2.38 px per mm, the Origin 30 px right of and 38 px below the centre.
    const frame = { ok: true, origin: [30, 37.5], sx: 2.38, sy: -2.38, pxPerMm: 2.38, size: [797, 399] };
    const px = ([u, v]) => [30 + u * 2.38, 37.5 - v * 2.38];
    for (const [from, to] of [[[0, -20], [50, 20]], [[30, 8], [40, 12]], [[-150, -60], [-140, -50]]]) {
      const [[x0, y0], [x1, y1]] = gd.zoomWindow(frame, from, to).corners;
      for (const [x, y] of [from, to, [0, 0]].map(px)) {
        expect(x).toBeGreaterThan(x0);
        expect(x).toBeLessThan(x1);
        expect(y).toBeGreaterThan(y0);
        expect(y).toBeLessThan(y1);
      }
      expect(Math.max(-x0, x1)).toBeLessThan(797 / 2);
      expect(Math.max(-y0, y1)).toBeLessThan(399 / 2);
      expect((x1 - x0) / (y1 - y0)).toBeCloseTo(797 / 399, 6);
    }
    // A wide box would reach the view cube in the upper right corner: a press there turns the view.
    const [[x0], [x1]] = gd.zoomWindow(frame, [-40, -15], [40, 15]).corners;
    const k = 797 / (x1 - x0);
    expect(k).toBeGreaterThan(2);
    const right = (30 + 40 * 2.38 - (x0 + x1) / 2) * k;
    expect(right).toBeLessThan(797 / 2 - 165);
    expect(gd.zoomWindow(frame, [-150, -70], [150, 80])).toEqual({});
    expect(gd.zoomWindow({ ...frame, size: [300, 180] }, [0, 0], [5, 5]).problem).toMatch(/too small to work in/);
  });
});

describe('zoomTo aims by the last whole view (0.72.0)', () => {
  /** Onshape as far as zoomTo needs it, looking at Top: a line that can be drawn, read and undone, and zoom to window. */
  function topView() {
    const { window, doc, gd } = setup('<div class="tool" data-bs-original-title="Line (l)"></div><canvas></canvas><div class="primary-measurements"></div>');
    instant(window);
    const canvas = doc.querySelector('canvas');
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 500, right: 1000, bottom: 500 });
    const readout = doc.querySelector('.primary-measurements');
    const live = { whole: 3, view: null, lines: 0, sketches: 0, plane: 'Top' };
    let ends = [];
    let drawing = false;
    let corner = null;
    let zooming = false;
    // turn: how the view lies, [1, 1] upright, [-1, -1] upside down.
    const mm = (e) => {
      const [tx, ty] = live.view.turn || [1, 1];
      return [live.view.at[0] + (tx * (e.clientX - 500)) / live.view.k, live.view.at[1] - (ty * (e.clientY - 250)) / live.view.k];
    };
    gd.findTool('Line').addEventListener('click', () => { drawing = true; live.lines += 1; });
    gd.findTool('Undo').addEventListener('click', () => { ends = []; });
    gd.findTool(SEL.tools.newSketch).addEventListener('click', () => {
      live.sketches += 1;
      const d = doc.createElement('div');
      d.className = 'feature-dialog';
      d.textContent = 'Sketch ' + (40 + live.sketches) + ' Sketch plane ' + live.plane + ' plane';
      doc.body.appendChild(d);
    });
    doc.addEventListener('keydown', (e) => {
      if (e.key === '%') live.view = { k: live.whole, at: [0, 0] };
      if (e.key === 'n') live.view = { k: live.whole, at: [0, 0], turn: live.turn };
      if (e.key === 'w') zooming = true;
      if (e.key === 'z') {
        live.view = { k: live.view.k / 1.75, at: live.view.at };
        live.out = (live.out || 0) + 1;
      }
      if (e.key === ' ') readout.textContent = '';
      if (e.key === 'Escape') drawing = false;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (zooming) corner = [e.clientX, e.clientY];
      else if (drawing) ends.push(mm(e));
      else {
        const hit = ends.find((p) => Math.hypot(p[0] - mm(e)[0], p[1] - mm(e)[1]) * live.view.k < 5);
        readout.textContent = hit ? 'Point:' + hit.map((n) => n.toFixed(3) + ' mm').join(' ') + ' 0.000 mm' : 'Area:9.000 mm';
      }
    });
    canvas.addEventListener('mouseup', (e) => {
      if (!corner) return;
      const at = mm({ clientX: (corner[0] + e.clientX) / 2, clientY: (corner[1] + e.clientY) / 2 });
      live.view = { k: (live.view.k * 1000) / Math.abs(e.clientX - corner[0]), at };
      corner = null;
      zooming = false;
    });
    /** Open a sketch, zoom in on the same area, close the sketch. */
    const zoom = async (meanwhile = () => {}, close = true, area = { from: [-20, 0], to: [20, 15] }) => {
      live.lines = 0;
      expect((await gd.newSketch('Top')).ok).toBe(true);
      meanwhile();
      const r = await gd.zoomTo(area);
      if (close) doc.querySelector('.feature-dialog').remove();
      return Object.assign(r, { lines: live.lines });
    };
    return { live, zoom, gd, doc };
  }

  it('puts a plane that comes up turned upright, and knows its view from then on (0.86.0)', async () => {
    for (const turn of [[-1, -1], [-1, 1], [1.6, 1]]) {
      const { live, gd, doc } = topView();
      const label = Array.from(doc.querySelectorAll('.os-list-item-name')).find((e) => e.textContent.trim() === 'Top');
      label.textContent = 'Roof';
      Object.assign(live, { plane: 'Roof', turn });
      const pressed = [];
      doc.addEventListener('keydown', (e) => { if ('n%'.includes(e.key)) pressed.push(e.key); });
      expect((await gd.newSketch('Roof')).ok).toBe(true);
      expect(await gd.sketchFrame()).toMatchObject({ ok: true, axes: [0, 1], pxPerMm: expect.closeTo(3, 1), sx: expect.closeTo(3, 1), sy: expect.closeTo(-3, 1) });
      expect(pressed).toEqual(['n', '%']);
      expect(live.lines).toBe(2);
      doc.querySelector('.feature-dialog').remove();
      expect((await gd.newSketch('Roof')).ok).toBe(true);
      expect(await gd.sketchFrame()).toMatchObject({ ok: true, sx: expect.closeTo(3, 1), sy: expect.closeTo(-3, 1) });
      expect(pressed).toEqual(['n', '%', '%']);
      expect(live.lines).toBe(3);
    }
  }, 20000);

  it('leaves a plane that comes up upright, and a view that was asked for (0.86.0)', async () => {
    const { live, gd, doc } = topView();
    Array.from(doc.querySelectorAll('.os-list-item-name')).find((e) => e.textContent.trim() === 'Top').textContent = 'Roof';
    live.plane = 'Roof';
    expect((await gd.newSketch('Roof')).ok).toBe(true);
    expect(await gd.sketchFrame()).toMatchObject({ ok: true, sx: expect.closeTo(3, 1), sy: expect.closeTo(-3, 1) });
    expect(live.lines).toBe(1);
    // Looked at from below on purpose.
    live.view = { k: 3, at: [0, 0], turn: [1, -1] };
    expect(await gd.sketchFrame()).toMatchObject({ ok: true, sx: expect.closeTo(3, 1), sy: expect.closeTo(3, 1) });
    expect(live.lines).toBe(2);
  }, 20000);

  it('draws with the view the zoom measured, until somebody moves it (0.74.0)', async () => {
    const { live, zoom, gd } = topView();
    await zoom(() => {}, false);
    live.lines = 0;
    // Refused for its size on screen, which takes the view and draws nothing.
    const small = { diameter: 0.2, center: [0, 0] };
    expect((await gd.circle(small)).reason).toMatch(/Too small on screen to pick: \d+\.\d px across, 18 are needed/);
    expect((await gd.shapes([{ circle: small }])).reason).toMatch(/Too small on screen/);
    expect(live.lines).toBe(0);
    // Its own events are not a person's.
    gd.byHand({ isTrusted: false });
    await gd.circle(small);
    expect(live.lines).toBe(0);
    gd.byHand({ isTrusted: true });
    await gd.circle(small);
    expect(live.lines).toBe(1);
    gd.viewFor('Top');
    await gd.circle(small);
    expect(live.lines).toBe(2);
  }, 20000);

  it('measures the view it opens on once, and what each zoom gave every time', async () => {
    const { zoom } = topView();
    const first = await zoom();
    expect(first).toMatchObject({ ok: true, lines: 2 });
    const second = await zoom();
    expect(second).toMatchObject({ ok: true, lines: 1 });
    expect(second.pxPerMm).toBeCloseTo(first.pxPerMm, 1);
  }, 20000);

  it('zooms again when the view was another one', async () => {
    const { live, zoom, gd } = topView();
    const { pxPerMm } = await zoom();
    // The model has grown, so the whole view shows it smaller: the window dragged was too large.
    live.whole = 1;
    const grown = await zoom();
    expect(grown).toMatchObject({ ok: true, lines: 2 });
    expect(grown.pxPerMm).toBeGreaterThan(0.95 * pxPerMm);
    expect(await zoom()).toMatchObject({ ok: true, lines: 2 });
    expect(await zoom()).toMatchObject({ ok: true, lines: 1 });
    // Moved by hand after the sketch opened: the area ends up off screen.
    const moved = await zoom(() => {
      live.view = { k: 9, at: [90, 40] };
      gd.byHand({ isTrusted: true });
    });
    expect(moved).toMatchObject({ ok: true, lines: 3 });
    expect(moved.pxPerMm).toBeGreaterThan(0.95 * pxPerMm);
  }, 20000);

  it('zooms out for an area the whole view does not show (0.78.0)', async () => {
    const { live, zoom, gd } = topView();
    // 333 x 167 mm are in the whole view. This reaches 200 mm up from the middle.
    const area = { from: [0, 0], to: [260, 200] };
    const wide = await zoom(() => {}, true, area);
    expect(wide).toMatchObject({ ok: true, lines: 3, before: expect.closeTo(3, 1) });
    // As close as 200 mm fit the canvas with room for labels.
    expect(wide.pxPerMm).toBeCloseTo((500 - 140) / 200, 1);
    expect(live.out).toBeGreaterThan(0);
    const [u, v] = live.view.at;
    expect([u, v].map(Math.round)).toEqual([130, 100]);
    // Again: the view it opens on is known, and only what Z and the window gave is measured.
    expect(await zoom(() => {}, true, area)).toMatchObject({ ok: true, lines: 2 });
    // The view it opens on is still the one the next sketch starts from.
    live.out = 0;
    expect(await zoom()).toMatchObject({ ok: true, lines: 1 });
    expect(live.out).toBe(0);
    // In view, but off it once the window is dragged: one that is not in the middle cannot be reached either.
    const frame = { origin: [-54, 14], sx: 5.25, sy: -5.25, pxPerMm: 5.25, size: [1054, 526] };
    expect(gd.windowShows(frame, [0, 0], [84, 58])).toBe(false);
    expect(gd.windowShows(gd.furtherOut(frame, 1), [0, 0], [84, 58])).toBe(true);
    expect(gd.windowShows(frame, [0, 0], [40, 20])).toBe(true);
  }, 20000);
});

describe('corner circles (0.54.0)', () => {
  const item = (o) => [{ cornerCircles: { width: 38, height: 24, diameter: 5.5, center: [0, 0], ...o } }];

  it('refuses sizes that cannot be four circles on a rectangle', async () => {
    const { gd } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>');
    for (const o of [{ width: 5.5 }, { height: 5 }, { diameter: 0 }, { diameter: undefined }, { center: undefined }, { center: [0] }]) {
      expect((await gd.shapes(item(o))).reason).toMatch(/Shape 0: cornerCircles needs/);
    }
    expect((await gd.shapes(item({ diameter: '#nope' }))).reason).toMatch(/Shape 0: diameter: .*#nope/);
    await expect(gd.shapes(item())).rejects.toThrow(/No 3D viewport/);
  });

  it('counts as drawn geometry, and is mirrored like any shape', async () => {
    const { gd } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>');
    const mirror = { mirror: { of: [0], about: 'u' } };
    await expect(gd.shapes([...item({ center: [40, 0] }), mirror])).rejects.toThrow(/No 3D viewport/);
    // Nothing on screen yet: no bolt circle or slot is refused for a mirror any more.
    const bolts = { boltCircle: { count: 4, pitchDiameter: 20, diameter: 4, center: [30, 0] } };
    await expect(gd.shapes([bolts, mirror])).rejects.toThrow(/No 3D viewport/);
    // The copy of the circle at [-19, 12] lands on the corner circle at [19, 12].
    const on = [...item(), { circle: { diameter: 3, center: [-19, 12] } }, { mirror: { of: [1], about: 'u' } }];
    expect((await gd.shapes(on)).reason).toMatch(/Shape 2: the copy of shape 1 would land on geometry already drawn/);
  });

  it('presses each circle clear of the rectangle, and the first one clear of its own label', () => {
    const { gd } = setup();
    const px = [[130, -82], [130, 82], [-130, 82], [-130, -82]];
    const rims = gd.cornerRims(px, 20);
    rims.forEach((p, i) => expect(Math.hypot(p[0] - px[i][0], p[1] - px[i][1])).toBeCloseTo(20, 9));
    // Below its corner and out to the right: the label is up and to the right.
    expect(rims[0][0]).toBeGreaterThan(130);
    expect(rims[0][1]).toBeGreaterThan(-82);
    for (const i of [1, 2, 3]) expect(Math.abs(rims[i][0]) > 130 && Math.abs(rims[i][1]) > 82).toBe(true);
  });

  it('draws as construction with the toggle on, and always turns it off', async () => {
    const { gd } = setup();
    const io = (over = {}) => {
      const s = { on: false, toggles: 0 };
      return Object.assign(s, {
        io: { clear: () => true, release: async () => true, on: () => s.on, toggle: async () => { s.toggles += 1; s.on = !s.on; }, settle: async (f) => f(), ...over },
      });
    };
    const fine = io();
    expect(await gd.asConstruction(fine.io, async () => fine.on)).toEqual({ result: true });
    expect(fine.on).toBe(false);
    const thrown = io();
    await expect(gd.asConstruction(thrown.io, async () => { throw new Error('stop'); })).rejects.toThrow('stop');
    expect(thrown.on).toBe(false);
    // Something stays selected: the toggle would switch that, so it is not pressed and nothing is drawn.
    const busy = io({ clear: () => false, release: async () => false });
    let drew = false;
    expect((await gd.asConstruction(busy.io, async () => { drew = true; })).problem).toMatch(/did not turn on/);
    expect([drew, busy.toggles]).toEqual([false, 0]);
  });
});

describe('circles placed from an edge or another circle (0.65.0)', () => {
  const plate = { rectangle: { width: 60, height: 40, center: [5, 0] } };
  const hole = { circle: { diameter: 6, center: [27, 12] } };

  it('works out the place from an edge, inward, and from a circle, either way', () => {
    const { gd } = setup();
    const at = (rel, which, mm) => gd.relatedTo(rel, which, [plate, hole], mm).at;
    expect(at({ of: 0, edge: 'right' }, 0, 8)).toBe(27);
    expect(at({ of: 0, edge: 'left' }, 0, 8)).toBe(-17);
    expect(at({ of: 0, edge: 'top' }, 1, 8)).toBe(12);
    expect(at({ of: 0, edge: 'bottom' }, 1, 8)).toBe(-12);
    expect(at({ of: 1 }, 0, -20)).toBe(7);
    expect(at({ of: 1 }, 1, 3)).toBe(15);
  });

  it('gives two circles placed the same way the same key, so the second is lined up', () => {
    const { gd } = setup();
    const key = (rel, mm, text) => gd.relatedTo(rel, 1, [plate, hole], mm, text).key;
    expect(key({ of: 0, edge: 'top' }, 8)).toBe(key({ of: 0, edge: 'top' }, 8));
    // 8 today, but it would not follow #m.
    expect(key({ of: 0, edge: 'top' }, 8, '#m')).not.toBe(key({ of: 0, edge: 'top' }, 8));
    expect(key({ of: 0, edge: 'top' }, 8)).not.toBe(key({ of: 0, edge: 'bottom' }, 8));
  });

  it('presses the straight part of the edge, on the side of the circle', () => {
    const { gd } = setup();
    expect(gd.relatedPick({ target: hole }, [0, 0])).toEqual([27, 12]);
    expect(gd.relatedPick({ target: plate, edge: 'right' }, [27, 12])).toEqual([35, 8]);
    expect(gd.relatedPick({ target: plate, edge: 'top' }, [-17, 12])).toEqual([-7, 20]);
    const round = { rectangle: { ...plate.rectangle, cornerRadius: 15 } };
    expect(gd.relatedPick({ target: round, edge: 'left' }, [0, -5])).toEqual([-25, -2]);
  });

  it('puts the label outside the plate on the near side, clear of other labels', () => {
    const { gd } = setup();
    const label = (labels) => gd.relatedLabel({ target: plate, edge: 'right' }, 0, [35, 8], [27, 12], 3, { drawn: [], labels, pxPerMm: 5 });
    expect(label([])).toEqual([31, 26]);
    expect(label([[31, 27]])).toEqual([31, -26]);
  });

  it('refuses what cannot be placed, before anything is drawn', async () => {
    const { gd } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>');
    const why = async (center, extra = {}) => (await gd.shapes([plate, hole, { mirror: { of: 1, about: 'v' } }, { circle: { diameter: 6, center, ...extra } }])).reason;
    expect(await why([{ of: 4, by: 8 }, 0])).toMatch(/^Shape 3: center: of must be the index of an earlier/);
    expect(await why([{ of: 2, by: 8 }, 0])).toMatch(/of must be the index of an earlier rectangle, circle or polygon/);
    expect(await why([{ of: 0, edge: 'top', by: 8 }, 0])).toMatch(/u needs edge: 'left' or 'right' of rectangle 0/);
    expect(await why([0, { of: 0, by: 8 }])).toMatch(/v needs edge: 'bottom' or 'top'/);
    expect(await why([{ of: 0, edge: 'toString', by: 8 }, 0])).toMatch(/u needs edge/);
    expect(await why([{ of: 0, edge: 'left', by: -8 }, 0])).toMatch(/measured into the rectangle/);
    expect(await why([{ of: 0, edge: 'left', by: 60 }, 0])).toMatch(/less than 60 mm/);
    expect(await why([{ of: 0, edge: 'left' }, 0])).toMatch(/by must be a number of mm/);
    expect(await why([{ of: 0, edge: 'left', by: '#nope' }, 0])).toMatch(/#nope/);
    expect(await why([{ of: 1, by: 0 }, 0])).toMatch(/give both shapes the same u/);
    expect(await why([{ of: 1, edge: 'left', by: 9 }, 0])).toMatch(/shape 1 is a circle/);
    // A good one gets as far as looking for the view.
    await expect(gd.shapes([plate, { circle: { diameter: 6, center: [{ of: 0, edge: 'right', by: '8 mm' }, 0] } }])).rejects.toThrow(/No 3D viewport/);
  });
});

describe('rectangles placed from an edge (0.66.0)', () => {
  const plate = { rectangle: { width: 70, height: 44, center: [5, 0], cornerRadius: 6 } };

  it('measures the gap between the two edges', () => {
    const { gd } = setup();
    const at = (edge, which, mm) => gd.relatedTo({ of: 0, edge }, which, [plate], mm, undefined, [20, 14]).at;
    // The right edges 7 apart: 40 - 7 - 10.
    expect(at('right', 0, 7)).toBe(23);
    expect(at('left', 0, 7)).toBe(-13);
    expect(at('top', 1, 6)).toBe(9);
    expect(at('bottom', 1, 6)).toBe(-9);
  });

  it('gives the straight part of an edge', () => {
    const { gd } = setup();
    expect(gd.edgeLine(plate.rectangle, 'right')).toEqual([[40, -16], [40, 16]]);
    expect(gd.edgeLine(plate.rectangle, 'bottom')).toEqual([[-24, -22], [34, -22]]);
    expect(gd.edgeLine({ width: 20, height: 14, center: [23, 9] }, 'top')).toEqual([[13, 16], [33, 16]]);
  });

  it('refuses what cannot be placed, before anything is drawn', async () => {
    const { gd } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>');
    const hole = { circle: { diameter: 6, center: [0, 0] } };
    const why = async (center, size = {}) => (await gd.shapes([plate, hole, { rectangle: { width: 20, height: 14, center, ...size } }])).reason;
    expect(await why([{ of: 0, edge: 'right', by: 50 }, 0])).toMatch(/^Shape 2: center: by is measured into the rectangle from its edge: more than 0 and less than 50 mm/);
    expect(await why([{ of: 0, edge: 'right', by: 2 }, 0], { width: 90 })).toMatch(/it does not fit in shape 0/);
    expect(await why([{ of: 1, by: 9 }, 0])).toMatch(/of must be the index of an earlier rectangle$/);
    expect(await why([{ of: 0, edge: 'right', by: 2 }, 0], { width: '#nope' })).toMatch(/width: .*#nope/);
    expect(await why([{ of: 0, edge: 'right', by: 2 }, 0], { width: undefined })).toMatch(/width must be more than 0/);
    await expect(gd.shapes([plate, { rectangle: { width: '20 mm', height: 14, center: [{ of: 0, edge: 'right', by: 2 }, 0] } }])).resolves.toMatchObject({ ok: false });
    await expect(gd.shapes([plate, { rectangle: { width: 20, height: 14, center: [{ of: 0, edge: 'right', by: 2 }, 0] } }])).rejects.toThrow(/No 3D viewport/);
  });
});

describe('variables read once per sketch (0.67.0)', () => {
  const variable = (text) => '<div class="os-list-item"><div class="os-list-item-label"><span class="os-list-item-name">' + text + '</span></div></div>';

  it('takes the last definition, and reads the list once for a sketch', async () => {
    const { doc, gd } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>' +
      variable('#gd_w = 12 mm') + variable('#gd_t = 3 mm') + variable('#gd_w = 80 mm'));
    expect(await gd.lengthNow('#gd_w / 2 + #gd_t')).toEqual({ mm: 43 });
    const rows = Array.from(doc.querySelectorAll('.os-list-item-name')).filter((x) => /^#gd_/.test(x.textContent));
    rows[2].textContent = '#gd_w = 90 mm';
    expect(await gd.lengthNow('#gd_w')).toEqual({ mm: 80 });
    // Another sketch, also under the same name, reads again.
    const dialog = doc.querySelector('.feature-dialog');
    dialog.replaceWith(dialog.cloneNode(true));
    expect(await gd.lengthNow('#gd_w')).toEqual({ mm: 90 });
    // Outside a sketch, every time.
    doc.querySelector('.feature-dialog').remove();
    rows[2].textContent = '#gd_w = 70 mm';
    expect(await gd.lengthNow('#gd_w')).toEqual({ mm: 70 });
    rows[2].textContent = '#gd_w = 60 mm';
    expect(await gd.lengthNow('#gd_w')).toEqual({ mm: 60 });
  });

  it('says which variable is missing', async () => {
    const { gd } = setup(variable('#gd_w = 12 mm'));
    expect((await gd.lengthNow('#gd_w + #nope')).problem).toMatch(/#nope was found/);
  });
});

describe('small rounded corners (0.53.0)', () => {
  it('bends a line so little that the fillet fits its legs', () => {
    const { gd } = setup();
    for (const radius of [5, 30, 48, 137, 400, 2000]) {
      const [a, b, c] = gd.bentLine([10, 20], radius);
      expect(b).toEqual([10, 20]);
      const legs = [a, c].map((p) => [p[0] - b[0], p[1] - b[1]]);
      for (const l of legs) expect(Math.hypot(...l)).toBeCloseTo(60, 9);
      const angle = Math.acos((legs[0][0] * legs[1][0] + legs[0][1] * legs[1][1]) / 3600);
      // What the fillet takes of each leg, and still a bend to round.
      expect(radius / Math.tan(angle / 2)).toBeLessThanOrEqual(30 + 1e-6);
      expect(Math.PI - angle).toBeGreaterThan(0.02);
    }
  });

  // A fake sketch: Line draws two segments, Sketch fillet adds a third step, Undo takes one back. foreign: spots with
  // another sketch's point; blind: the line is drawn but never read.
  const helperPage = ({ foreign = [], blind = false } = {}) => {
    const page = setup('<div class="tool" data-bs-original-title="Line (l)"></div>' +
      '<div class="tool" data-bs-original-title="Sketch fillet (shift+f)"></div><canvas></canvas><div class="primary-measurements"></div>');
    const { window, doc, gd } = page;
    instant(window);
    const canvas = doc.querySelector('canvas');
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 400, right: 1000, bottom: 400 });
    const out = doc.querySelector('.primary-measurements');
    const s = { steps: 1, line: [], undos: 0 };
    let mode = null;
    gd.findTool('Line').addEventListener('click', () => { mode = 'line'; });
    gd.findTool('Sketch fillet').addEventListener('click', () => { mode = 'fillet'; });
    gd.findTool('Undo').addEventListener('click', () => { s.undos += 1; s.steps -= 1; });
    doc.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') mode = null;
      if (e.key !== 'Shift') out.textContent = '';
    });
    canvas.addEventListener('click', (e) => {
      const at = [e.clientX - 500, e.clientY - 200];
      if (mode === 'line') {
        s.line.push(at);
        if (s.line.length > 1) s.steps += 1;
      } else if (mode === 'fillet') s.steps += 1;
      else if (foreign.some((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) < 6)) out.textContent = 'Point:14.141mm95.178mm0.000mm';
      else if (!blind && s.steps > 1 && Math.abs(at[1] - s.line[0][1]) < 2 && at[0] > s.line[0][0] && at[0] < s.line[1][0]) out.textContent = 'Length:15.000mm';
    });
    return { ...page, s, frame: { size: [1000, 400], pxPerMm: 4 } };
  };

  it('undoes the whole helper line, and draws it clear of points of other sketches (0.64.0)', async () => {
    const { gd, s, frame } = helperPage({ foreign: [[-290, 120]] });
    const r = await gd.primeRadius(frame, [], '6 mm');
    expect(s.line[1]).toEqual([0, 120]);
    expect(r.undone).toBe(3);
    expect(s.steps).toBe(1);
  }, 60000);

  it('says that the sketch changed when the helper line cannot be read after drawing it (0.64.0)', async () => {
    const { gd, s, frame } = helperPage({ blind: true });
    expect(await gd.primeRadius(frame, [], '6 mm')).toMatchObject({ ok: false, sketchModified: true, undone: 0, reason: expect.stringMatching(/not found/) });
    expect([s.undos, s.steps]).toEqual([0, 3]);
  }, 60000);

  it('presses a corner under the drag handle from beyond it, and others where they are', () => {
    const { gd } = setup();
    // 7.5 by 6 mm at 6.84 px/mm, seen live: the handle's tip lay on the opposite corner.
    const px = [[0, 0], [51.3, 0], [51.3, -41], [0, -41]];
    expect(gd.cornerPress(px, 0, 10)).toEqual([0, 0]);
    const [x, y] = gd.cornerPress(px, 2, 10);
    expect(Math.hypot(x - 51.3, y + 41)).toBeCloseTo(8, 9);
    expect(Math.hypot(x, y)).toBeCloseTo(Math.hypot(51.3, 41) + 8, 9);
    const wide = [[0, 0], [300, 0], [300, -200]];
    expect(gd.cornerPress(wide, 2, 10)).toEqual([300, -200]);
  });

  it('tells from the sides which corners are not round', () => {
    const { gd } = setup();
    const full = [7.5, 6, 7.5, 6];
    expect(gd.sharpCorners([4.5, 3, 4.5, 3], full, 1.5)).toEqual([]);
    // Seen live: the third press was lost, and the result said ok.
    expect(gd.sharpCorners([4.5, 4.5, 6, 3], full, 1.5)).toEqual([2]);
    expect(gd.sharpCorners([7.5, 6, 7.5, 6], full, 1.5)).toEqual([0, 1, 2, 3]);
    // Two sides that could not be read still leave every corner shown by the other two.
    expect(gd.sharpCorners([4.5, null, 4.5, null], full, 1.5)).toEqual([]);
    expect(gd.sharpCorners([4.5, null, null, null], full, 1.5)).toEqual([2, 3]);
  });

  it('zooms again only when the view did not change', async () => {
    const { gd } = setup();
    const run = (...results) => {
      let calls = 0;
      return gd.againIfMissed(async () => results[calls++]).then((r) => [r, calls]);
    };
    const missed = { ok: false, missed: true, pxPerMm: 2.4, before: 2.4 };
    expect(await run({ ok: true, pxPerMm: 6.8, before: 2.4 })).toEqual([{ ok: true, pxPerMm: 6.8, before: 2.4 }, 1]);
    // Zoomed, but the area is off screen: a second drag would not help.
    expect((await run({ ok: false, reason: 'off screen' }))[1]).toBe(1);
    expect(await run(missed, { ok: true, pxPerMm: 6.8, before: 2.4 })).toEqual([{ ok: true, pxPerMm: 6.8, before: 2.4, tries: 2 }, 2]);
    expect(await run(missed, missed)).toEqual([{ ...missed, tries: 2 }, 2]);
  });
});

describe('a tool under another name in the search (0.52.0)', () => {
  it('finds Sketch fillet, which the search lists as Fillet', async () => {
    const { doc, gd } = setup('<button class="command-search-trigger"></button>');
    const pressed = [];
    // The box and its list open on the press, as Onshape's do; the list holds what matches the typed text.
    doc.querySelector('.command-search-trigger').addEventListener('click', () => {
      doc.body.insertAdjacentHTML('beforeend', '<div id="search"><input class="os-search-box-input" placeholder="Search tools"></div>');
      const box = doc.querySelector('#search');
      box.querySelector('input').addEventListener('input', (e) => {
        for (const name of ['Fillet', 'Slot'].filter((n) => n === e.target.value)) {
          box.insertAdjacentHTML('beforeend', '<div class="tool"><span class="tool-label">' + name + '</span></div>');
          box.lastChild.addEventListener('click', () => {
            pressed.push(name);
            box.replaceChildren();
            box.remove();
          });
        }
      });
    });
    await gd.activate('Sketch fillet');
    await gd.activate('Slot');
    expect(pressed).toEqual(['Fillet', 'Slot']);
  });
});

describe('going back to a closer view (0.52.0)', () => {
  it('names the area that zoomTo needs to bring the same view back', () => {
    const { gd } = setup();
    const size = [797, 399];
    const far = { ok: true, origin: [30, 37.5], sx: 2.38, sy: -2.38, pxPerMm: 2.38, size };
    for (const origin of [[0, 0], [-60, 40], [90, -30]]) {
      const close = { ok: true, origin, sx: 6.8, sy: -6.8, pxPerMm: 6.8, size };
      const { from, to } = gd.seenBox(close);
      const [[x0, y0], [x1, y1]] = gd.zoomWindow(far, from, to).corners;
      // The scale after the drag, and the plane's point in the middle of the view.
      expect(2.38 * (size[0] / (x1 - x0))).toBeCloseTo(6.8, 6);
      expect(((x0 + x1) / 2 - 30) / 2.38).toBeCloseTo(-origin[0] / 6.8, 6);
      expect(((y0 + y1) / 2 - 37.5) / -2.38).toBeCloseTo(origin[1] / 6.8, 6);
    }
  });
});

describe('sketch fillet (0.42.0)', () => {
  it('refuses a fillet it cannot do before touching the page', async () => {
    const { gd } = setup();
    expect((await gd.sketchFillet({ at: [[0, 0]], radius: 2 })).reason).toMatch(/Open a sketch first/);
    const open = setup('<div class="feature-dialog">Sketch 9 Sketch plane Top plane</div>').gd;
    expect((await open.sketchFillet({ at: [], radius: 2 })).reason).toMatch(/at needs one or more corner points/);
    expect((await open.sketchFillet({ at: [[0]], radius: 2 })).reason).toMatch(/at needs/);
    expect((await open.sketchFillet({ at: [[0, 0]], radius: 0 })).reason).toMatch(/radius must be a positive/);
    expect((await open.sketchFillet({ at: [[0, 0]], radius: ' ' })).reason).toMatch(/radius must be a positive/);
  });
});

describe('polygon (0.41.0)', () => {
  it('refuses a polygon it cannot draw before touching the page', async () => {
    const { gd } = setup();
    expect((await gd.polygon({ center: [0, 0], sides: 6, diameter: 10 })).reason).toMatch(/Open a sketch first/);
    const open = setup('<div class="feature-dialog">Sketch 9 Sketch plane Top plane</div>').gd;
    expect((await open.polygon({ sides: 6, diameter: 10 })).reason).toMatch(/center needs/);
    expect((await open.polygon({ center: [0, 0], sides: 2, diameter: 10 })).reason).toMatch(/sides must be a whole number from 3 to 99/);
    expect((await open.polygon({ center: [0, 0], sides: 6.5, diameter: 10 })).reason).toMatch(/sides must be/);
    expect((await open.polygon({ center: [0, 0], sides: 100, diameter: 10 })).reason).toMatch(/sides must be/);
    expect((await open.polygon({ center: [0, 0], sides: 6, diameter: 0 })).reason).toMatch(/diameter must be a positive/);
    expect((await open.polygon({ center: [0, 0], sides: 6, diameter: '#d' })).reason).toMatch(/No length or number variable #d/);
  });
});

describe('slot (0.40.0)', () => {
  it('refuses a slot it cannot draw before touching the page', async () => {
    const { gd } = setup();
    expect((await gd.slot({ from: [0, 0], to: [20, 0], width: 8 })).reason).toMatch(/Open a sketch first/);
    const open = setup('<div class="feature-dialog">Sketch 9 Sketch plane Top plane</div>').gd;
    expect((await open.slot({ from: [0, 0], width: 8 })).reason).toMatch(/from and to need/);
    expect((await open.slot({ from: [0], to: [20, 0], width: 8 })).reason).toMatch(/from and to need/);
    expect((await open.slot({ from: [5, 5], to: [5, 5], width: 8 })).reason).toMatch(/must differ/);
    expect((await open.slot({ from: [0, 0], to: [20, 0], width: 0 })).reason).toMatch(/width must be a positive/);
    expect((await open.slot({ from: [0, 0], to: [20, 0], width: '#w' })).reason).toMatch(/No length or number variable #w/);
  });

  it('tries each of a list of angles for a radius, in order', () => {
    const { gd } = setup();
    const r = gd.dimensionPlan({ kind: 'radius', center: [0, 0], size: 10, angle: [45, -45, 0], value: 4 }, 8);
    expect(r.tries).toHaveLength(3);
    const [a, b, c] = r.tries.map((t) => t.picks[0]);
    expect(a[0]).toBeCloseTo(10 * Math.SQRT1_2, 9);
    expect(a[1]).toBeCloseTo(10 * Math.SQRT1_2, 9);
    expect(b[1]).toBeCloseTo(-10 * Math.SQRT1_2, 9);
    expect(c[0]).toBeCloseTo(10, 9);
    expect(r.picks).toEqual(r.tries[0].picks);
    expect(gd.dimensionPlan({ kind: 'radius', center: [0, 0], size: 10, angle: [], value: 4 }, 8).tries).toHaveLength(8);
  });
});

describe('offset (0.39.0)', () => {
  it('works out where to press for a circle and for lines', () => {
    const { gd } = setup();
    const c = gd.offsetPlan({ circle: { center: [-75, -15], diameter: 10 }, side: 'out', distance: 3 });
    const at = (deg, r) => [-75 + r * Math.cos((deg * Math.PI) / 180), -15 + r * Math.sin((deg * Math.PI) / 180)];
    for (const [got, want] of [[c.picks[0], at(200, 5)], [c.hover, at(200, 13)], [c.preview, at(260, 10)], [c.check, at(135, 8)]]) {
      expect(got[0]).toBeCloseTo(want[0], 9);
      expect(got[1]).toBeCloseTo(want[1], 9);
    }
    const inward = gd.offsetPlan({ circle: { center: [0, 0], diameter: 30 }, side: 'in', distance: 2 });
    expect(Math.hypot(...inward.check)).toBeCloseTo(13, 9);
    const l = gd.offsetPlan({ lines: [[[0, 0], [20, 0]]], side: [5, -9], distance: 4 });
    expect(l).toMatchObject({ picks: [[8, 0]], check: [10, -4] });
    expect(l.preview[1]).toBeCloseTo(-5, 9);
    expect(l.hover[1]).toBeCloseTo(-8, 9);
    expect(gd.offsetPlan({ lines: [[[0, 0], [20, 0]]], side: [5, 9], distance: '#gap' }).check).toBe(null);
  });

  it('refuses an offset it cannot plan before touching the page', async () => {
    const { gd } = setup();
    const r = (o) => gd.offsetPlan(o).problem;
    expect(r({ circle: { center: [0, 0], diameter: 10 }, side: 'out', distance: 0 })).toMatch(/distance must be/);
    expect(r({ circle: { center: [0, 0] }, side: 'out', distance: 2 })).toMatch(/circle needs/);
    expect(r({ circle: { center: [0, 0], diameter: 10 }, side: 'up', distance: 2 })).toMatch(/side must be 'out' or 'in'/);
    expect(r({ circle: { center: [0, 0], diameter: 10 }, side: 'in', distance: 2 })).toMatch(/smaller than the radius/);
    expect(r({ circle: { center: [0, 0], diameter: 10 }, lines: [[[0, 0], [1, 0]]], side: 'out', distance: 2 })).toMatch(/not both/);
    expect(r({ lines: [], side: [0, 1], distance: 2 })).toMatch(/Give lines/);
    expect(r({ lines: [[[0, 0], [1, 0]]], side: [5, 0], distance: 2 })).toMatch(/side must be off the first line/);
    expect(r({ lines: [[[0, 0], [1, 0]]], distance: 2 })).toMatch(/side needs/);
    expect((await gd.offset({ circle: { center: [0, 0], diameter: 10 }, side: 'out', distance: 2 })).reason).toMatch(/Open a sketch first/);
  });
});

describe('trim (0.38.0)', () => {
  it('refuses a trim it cannot do before touching the page', async () => {
    const { gd } = setup();
    expect((await gd.trim({ at: [[0, 0]] })).reason).toMatch(/Open a sketch first/);
    const open = setup('<div class="feature-dialog">Sketch 9 Sketch plane Top plane</div>').gd;
    expect((await open.trim({ at: [] })).reason).toMatch(/at needs one or more points/);
    expect((await open.trim({ at: [[0]] })).reason).toMatch(/at needs one or more points/);
    expect((await open.trim({})).reason).toMatch(/at needs one or more points/);
  });

  it('presses with the button only when the pointer is already there (hovered)', () => {
    const { doc, gd } = setup();
    const tool = gd.findTool('Boolean');
    const kinds = [];
    for (const t of ['pointerover', 'pointermove', 'mousemove', 'pointerdown', 'mouseup', 'click']) tool.addEventListener(t, () => kinds.push(t));
    gd.press(tool, { hovered: true });
    expect(kinds).toEqual(['pointerdown', 'mouseup', 'click']);
    kinds.length = 0;
    gd.press(tool);
    expect(kinds).toEqual(['pointerover', 'pointermove', 'mousemove', 'pointerdown', 'mouseup', 'click']);
    expect(doc).toBeTruthy();
  });

  it('leaves what it pressed, so that no tooltip stays open, but not the canvas (0.83.0)', () => {
    const { doc, gd } = setup();
    const kinds = [];
    const canvas = doc.createElement('canvas');
    doc.body.appendChild(canvas);
    const tool = gd.findTool('Boolean');
    for (const el of [tool, canvas]) for (const t of ['mouseover', 'click', 'pointerout', 'mouseout']) el.addEventListener(t, () => kinds.push(t));
    gd.press(tool);
    expect(kinds).toEqual(['mouseover', 'click', 'pointerout', 'mouseout']);
    kinds.length = 0;
    gd.press(canvas);
    expect(kinds).toEqual(['mouseover', 'click']);
  });

  it('reads a region readout as no curve', () => {
    expect(SEL.regionReadout.test('Area:538.859mm2')).toBe(true);
    expect(SEL.regionReadout.test('Diameter:20.000mm')).toBe(false);
  });
});

describe('surfaces (0.32.0)', () => {
  it('refuses a surface extrude or thicken it cannot set up before touching the page', async () => {
    const { gd } = setup();
    expect((await gd.surfaceExtrude({ depth: 10 })).reason).toMatch(/sketch needs/);
    expect((await gd.surfaceExtrude({ sketch: 'Sketch 21', depth: 0 })).reason).toMatch(/depth must be/);
    expect((await gd.thicken({ thickness: 2 })).reason).toMatch(/surfaces needs/);
    expect((await gd.thicken({ surfaces: ['Surface 1', 'Surface 1'], thickness: 2 })).reason).toMatch(/surfaces needs/);
    expect((await gd.thicken({ surfaces: 'Surface 1', thickness: -1 })).reason).toMatch(/thickness must be/);
    expect((await gd.thicken({ surfaces: 'Surface 1', thickness: 2, operation: 'Merge' })).reason).toMatch(/operation must be one of New, Add, Remove, Intersect/);
    expect((await gd.thicken({ surfaces: 'Surface 1', thickness: 2, scope: 'Part 1' })).reason).toMatch(/scope is for Add, Remove or Intersect/);
    expect(gd.openDialog()).toBeFalsy();
    expect(gd.surfaceProblem('thicken', { surfaces: ['Surface 1', 'Surface 2'], thickness: 1.5 })).toBe(null);
    expect(gd.surfaceProblem('thicken', { surfaces: 'Surface 1', thickness: 1, operation: 'Intersect', scope: ['Part 1', 'Part 2'] })).toBe(null);
    expect(gd.surfaceProblem('extrude', { sketch: 'Sketch 21', depth: 10 })).toBe(null);
  });

  it('takes sizes with a variable, both ways, and an offset (0.92.0)', async () => {
    const { gd } = setup();
    expect(gd.surfaceProblem('extrude', { sketch: 'Seam', depth: '#w + 22 mm', symmetric: true })).toBe(null);
    expect(gd.surfaceProblem('extrude', { sketch: 'Seam', depth: 10, symmetric: 'yes' })).toMatch(/symmetric must be/);
    expect(gd.surfaceProblem('thicken', { surfaces: 'Surface 1', thickness: '#gap', keep: true })).toBe(null);
    expect(gd.surfaceProblem('thicken', { surfaces: 'Surface 1', thickness: 1, keep: 1 })).toMatch(/keep must be/);
    expect(gd.surfaceProblem('offset', { surfaces: 'Surface 1', offset: '#lip' })).toBe(null);
    expect((await gd.offsetSurface({ surfaces: 'Surface 1' })).reason).toMatch(/offset must be/);
    expect((await gd.offsetSurface({ offset: 2 })).reason).toMatch(/surfaces needs/);
    expect(gd.openDialog()).toBeFalsy();
  });

  it('sweeps a surface without an operation, and splits by one plane or surface (0.92.0)', async () => {
    const { gd } = setup();
    expect(gd.bodyProblem('sweep', { profiles: 'A', path: 'B', surface: true })).toBe(null);
    expect(gd.bodyProblem('sweep', { profiles: 'A', path: 'B', surface: true, operation: 'Add', scope: 'P' })).toMatch(/no operation/);
    expect(gd.bodyProblem('loft', { profiles: ['A', 'B'], surface: true })).toMatch(/for a sweep/);
    expect((await gd.split({ parts: 'Part 1' })).reason).toMatch(/Give plane or surface/);
    expect((await gd.split({ parts: 'Part 1', plane: 'Top', surface: 'Surface 1' })).reason).toMatch(/Give plane or surface/);
    expect((await gd.split({ parts: 'Part 1', plane: 'Top', keep: true })).reason).toMatch(/keep is/);
    expect((await gd.split({ plane: 'Top' })).reason).toMatch(/parts needs/);
    expect(gd.openDialog()).toBeFalsy();
  });

  it('works out an arc from its ends and radius (0.92.0)', () => {
    const { gd } = setup();
    const up = gd.planArc({ from: [-30, 0], to: [30, 0], radius: 50 });
    expect(up.center).toEqual([0, -40]);
    expect(up.through).toEqual([0, 10]);
    expect(up.rise).toBe(10);
    expect(gd.planArc({ from: [30, 0], to: [-30, 0], radius: 50 }).through[1]).toBe(10);
    expect(gd.planArc({ from: [-30, 0], to: [30, 0], radius: 50, side: 'below' }).through[1]).toBe(-10);
    expect(gd.planArc({ from: [-30, 0], to: [30, 0], radius: 20 }).problem).toMatch(/less than half/);
    expect(gd.planArc({ from: [0, 0], to: [0, 9], radius: 20 }).problem).toMatch(/one over the other/);
    expect(gd.planArc({ from: [0, 0], to: [9, 0], radius: 20, side: 'left' }).problem).toMatch(/side must be/);
  });

  it('knows a point read in another unit than mm (0.92.0)', () => {
    expect(SEL.otherUnitPoint.test('Point:-2.462in-0.691in0.000in')).toBe(true);
    expect(SEL.otherUnitPoint.test('Point: 0.000mm 19.060mm -24.919mm')).toBe(false);
  });
});

describe('which rows are parts (0.32.0, Loopy review)', () => {
  it('takes rows under the Parts heading and refuses surface rows, group headings and features', () => {
    const row = (name, icon, cls = '') => '<div class="os-list-item' + cls + '"><div class="os-list-item-inner">' +
      (icon ? '<svg><use href="' + icon + '"></use></svg>' : '') +
      '<div class="os-list-item-label"><span class="os-list-item-name">' + name + '</span></div></div></div>';
    const { doc, gd } = setup('<div id="parts">' +
      row('Parts (2)', null, ' ns-list-item-not-selectable os-parts-heading-item') +
      row('Part 1', '#svg-icon-part') + row('Part 2', '#svg-icon-part') +
      row('Surfaces (1)', null, ' ns-list-item-not-selectable') + row('Surface 1', SEL.surfaceIcon) +
      row('Odd 1', '#svg-icon-part') + '</div>');
    const named = (n) => Array.from(doc.querySelectorAll('#parts .os-list-item'))
      .find((r) => r.querySelector('.os-list-item-name').textContent === n);
    expect(gd.isPartRow(named('Part 1'))).toBe(true);
    expect(gd.isPartRow(named('Part 2'))).toBe(true);
    expect(gd.isPartRow(named('Surface 1'))).toBe(false);
    // Under the Surfaces heading, even without the surface icon.
    expect(gd.isPartRow(named('Odd 1'))).toBe(false);
    expect(gd.isPartRow(named('Surfaces (1)'))).toBe(false);
    expect(gd.isPartRow(named('Parts (2)'))).toBe(false);
    expect(gd.isPartRow(null)).toBe(false);
  });

  it('counts no surfaces in a short list without the heading, and only when every part is in the page (0.92.0)', async () => {
    const row = (name, cls = '') => '<div class="os-list-item' + cls + '"><div class="os-list-item-inner"><div class="os-list-item-label">' +
      '<span class="os-list-item-name">' + name + '</span></div></div></div>';
    const list = (...rows) => '<div id="parts">' + row('Parts (2)', ' ns-list-item-not-selectable os-parts-heading-item') + rows.join('') + '</div>';
    const counts = (html) => {
      const { doc, gd } = setup(html);
      // Only this list: the page of the tests has parts of its own.
      for (const el of doc.querySelectorAll('.os-list-item')) if (!el.closest('#parts')) el.remove();
      return gd.bodyCounts();
    };
    expect(await counts(list(row('Base'), row('Lid')))).toEqual({ parts: 2, surfaces: 0 });
    expect(await counts(list(row('Base'), row('Lid'), row('Surfaces (3)', ' ns-list-item-not-selectable')))).toEqual({ parts: 2, surfaces: 3 });
    expect((await counts(list(row('Base')))).surfaces).toBe(null);
    expect((await counts(list())).surfaces).toBe(null);
  });
});

describe('loft and sweep (0.31.0)', () => {
  it('refuses a loft or sweep it cannot set up before touching the page', async () => {
    const { gd } = setup();
    const loft = (o) => gd.loft({ profiles: ['Sketch 17', 'Sketch 18'], ...o }).then((x) => x.reason);
    const sweep = (o) => gd.sweep({ profiles: 'Sketch 20', path: 'Sketch 19', ...o }).then((x) => x.reason);
    expect(await loft({ profiles: 'Sketch 17' })).toMatch(/two or more different/);
    expect(await loft({ profiles: ['Sketch 17', 'Sketch 17'] })).toMatch(/two or more different/);
    expect(await loft({ profiles: ['Sketch 17', ''] })).toMatch(/two or more different/);
    expect(await loft({ path: 'Sketch 19' })).toMatch(/takes profiles, not path/);
    expect(await loft({ operation: 'Union' })).toMatch(/operation must be one of/);
    expect(await loft({ operation: 'Add', scope: [] })).toMatch(/Add needs scope: a part name/);
    expect(await loft({ operation: 'Add', scope: ['Part 1', 'Part 1'] })).toMatch(/Add needs scope/);
    expect(await sweep({ profiles: [] })).toMatch(/profiles needs/);
    expect(await sweep({ path: '' })).toMatch(/path needs/);
    expect(await sweep({ path: undefined })).toMatch(/path needs/);
    expect(await sweep({ path: 'Sketch 20' })).toMatch(/different sketch/);
    expect(await sweep({ scope: 'Part 2' })).toMatch(/scope is for Add, Remove or Intersect/);
    expect(gd.bodyProblem('loft', { profiles: ['Sketch 17', 'Sketch 18'], operation: 'Remove', scope: 'Part 3' })).toBe(null);
    expect(gd.bodyProblem('sweep', { profiles: 'Sketch 20', path: 'Sketch 19', operation: 'Add' })).toMatch(/Add needs scope/);
    expect(gd.bodyProblem('sweep', { profiles: 'Sketch 20', path: 'Sketch 19', operation: 'Add', scope: 'Part 2' })).toBe(null);
    expect(gd.openDialog()).toBeFalsy();
    expect(gd.bodyProblem('sweep', { profiles: ['Sketch 20', 'Sketch 21'], path: 'Sketch 19' })).toBe(null);
  });

  it('reads a sketch row that landed as its faces or its edges as that sketch', () => {
    expect('Faces of Sketch 17'.replace(SEL.entryPrefixPattern, '')).toBe('Sketch 17');
    expect('Edges of Sketch 19'.replace(SEL.entryPrefixPattern, '')).toBe('Sketch 19');
    expect('Vertex of Origin'.replace(SEL.entryPrefixPattern, '')).toBe('Origin');
    expect('Face of Extrude 11'.replace(SEL.entryPrefixPattern, '')).toBe('Face of Extrude 11');
  });
});

describe('hole (0.30.0)', () => {
  it('refuses a hole it cannot set up before touching the page', async () => {
    const { gd } = setup();
    const top = { view: 'Top', at: [[108, -50]] };
    const r = (o) => gd.hole({ points: top, diameter: 5, ...o }).then((x) => x.reason);
    expect(await r({ points: undefined })).toMatch(/points needs/);
    expect(await r({ points: { view: 'Top', at: [[1, 2], [1, 2]] } })).toMatch(/same point twice/);
    expect(await r({ diameter: 0 })).toMatch(/diameter must be/);
    expect(await r({ end: 'Up to next' })).toMatch(/end must be 'Blind' or 'Through all'/);
    expect(await r({ end: 'Blind' })).toMatch(/Blind hole needs a depth: a positive number/);
    expect(await r({ end: 'Blind', depth: -2 })).toMatch(/Blind hole needs a depth: a positive number/);
    expect(await r({ depth: 4 })).toMatch(/Only a Blind hole takes a depth/);
    expect(await r({ scope: [] })).toMatch(/scope needs/);
    expect(await r({ scope: ['Part 14', ''] })).toMatch(/scope needs/);
    expect(gd.openDialog()).toBeFalsy();
    expect(gd.holeProblem({ points: top, diameter: 4, end: 'Blind', depth: 6, scope: 'Part 14' })).toBe(null);
  });

  it('refuses counterbore and countersink sizes it cannot use (0.34.0)', async () => {
    const { gd } = setup();
    const top = { view: 'Top', at: [[-125, -5]] };
    const r = (o) => gd.hole({ points: top, diameter: 4, ...o }).then((x) => x.reason);
    expect(await r({ counterbore: { diameter: 8, depth: 2 }, countersink: { diameter: 8, angle: 90 } })).toMatch(/not both/);
    expect(await r({ counterbore: { diameter: 4, depth: 2 } })).toMatch(/counterbore.diameter must be/);
    expect(await r({ counterbore: { diameter: 8 } })).toMatch(/counterbore.depth must be/);
    expect(await r({ counterbore: null })).toMatch(/counterbore.diameter must be/);
    expect(await r({ end: 'Blind', depth: 3, counterbore: { diameter: 8, depth: 3 } })).toMatch(/less than the hole depth/);
    expect(await r({ countersink: { diameter: 3, angle: 90 } })).toMatch(/countersink.diameter must be/);
    expect(await r({ countersink: { diameter: 8, angle: 180 } })).toMatch(/countersink.angle must be/);
    expect(await r({ countersink: { diameter: 8 } })).toMatch(/countersink.angle must be/);
    expect(gd.openDialog()).toBeFalsy();
    expect(gd.holeProblem({ points: top, diameter: 4, countersink: { diameter: 8, angle: 82 } })).toBe(null);
  });

  it('reads an angle shown as "82 degree" (0.34.0)', () => {
    expect(SEL.quantityPattern.exec('82 degree')[2]).toBe('degree');
    expect(SEL.quantityPattern.exec('90 degrees')[2]).toBe('degrees');
    expect(SEL.quantityPattern.exec('90 deg')[2]).toBe('deg');
    expect(SEL.unitFactors.degree).toEqual(['angle', 1]);
  });

  it('recognises a sketch point entry and nothing else', () => {
    expect(SEL.vertexEntryPattern.test('Vertex of Sketch 15')).toBe(true);
    expect(SEL.vertexEntryPattern.test('Missing Vertices of Sketch 15')).toBe(false);
    expect(SEL.vertexEntryPattern.test('Face of Extrude 11')).toBe(false);
  });
});

describe('fillet and chamfer on edges picked by model mm (0.27.0)', () => {
  it('refuses edge picks and sizes it cannot use before touching the page', async () => {
    const { gd } = setup();
    const top = { view: 'Top', at: [[0, 10]] };
    expect((await gd.fillet({ edges: { view: 'Iso', at: [[0, 0]] }, radius: 1 })).reason).toMatch(/edges needs/);
    expect((await gd.fillet({ edges: { view: 'Top', at: [] }, radius: 1 })).reason).toMatch(/edges needs/);
    expect((await gd.fillet({ edges: { view: 'Top', at: [[1, 2], [1, 2]] }, radius: 1 })).reason).toMatch(/same point twice/);
    expect((await gd.fillet({ edges: top, radius: 0 })).reason).toMatch(/radius must be/);
    expect((await gd.fillet({ edges: top, edgesAt: [[0, 0]], radius: 1 })).reason).toMatch(/not both/);
    expect((await gd.chamfer({ edges: top, distance: -1 })).reason).toMatch(/distance must be/);
    expect((await gd.chamfer({ edges: null, distance: 1 })).reason).toMatch(/edges needs/);
    expect((await gd.chamfer({ distance: 1 })).reason).toMatch(/edges needs/);
    expect(gd.openDialog()).toBeFalsy();
    expect(gd.edgesProblem({ view: 'Front', at: [[-5, 2.5], [5, 2.5]] })).toBe(null);
  });

  it('takes edges from several views, each view once (0.56.0)', async () => {
    const { gd } = setup();
    const top = { view: 'Top', at: [[0, 10]] };
    const front = { view: 'Front', at: [[0, 10], [5, 2]] };
    expect(gd.edgeViewsProblem([top, front])).toBe(null);
    expect(gd.edgeViewsProblem(top)).toBe(null);
    expect(gd.edgeViewsProblem([])).toMatch(/edges needs/);
    expect(gd.edgeViewsProblem([top, { view: 'Behind', at: [[1, 1]] }])).toMatch(/edges needs .* for each view/);
    expect(gd.edgeViewsProblem([front, ...['Back', 'Left', 'Bottom'].map((view) => ({ view, at: [[1, 1]] }))])).toBe(null);
    expect((await gd.fillet({ edges: [top, front, top], radius: 1 })).reason).toMatch(/names a view twice/);
    expect((await gd.chamfer({ edges: [top, { view: 'Front', at: [] }], distance: 1 })).reason).toMatch(/edges needs/);
  });

  it('tells one face of the view cube from another', () => {
    const { gd } = setup();
    expect(gd.sameFace([80, 80, 200], [80, 81, 198])).toBe(true);
    expect(gd.sameFace([80, 80, 200], [80, 200, 80])).toBe(false);
    expect(gd.sameFace(null, null)).toBe(false);
  });

  it('recognises an edge entry and nothing else', () => {
    expect(SEL.edgeEntryPattern.test('Edge of Extrude 9')).toBe(true);
    expect(SEL.edgeEntryPattern.test('Vertex of Extrude 9')).toBe(false);
    expect(SEL.edgeEntryPattern.test('Face of Extrude 9')).toBe(false);
    expect(SEL.edgeEntryPattern.test('Edge of ')).toBe(false);
  });
});

describe('extrude of chosen regions (0.26.0)', () => {
  it('refuses regions it cannot pick before touching the page', async () => {
    const { gd } = setup();
    const r = (regions, o = {}) => gd.extrude({ sketch: 'Sketch 1', depth: 3, regions, ...o }).then((x) => x.reason);
    expect(await r(null)).toMatch(/regions needs/);
    expect(await r({ view: 'Iso', at: [[0, 0]] })).toMatch(/regions needs/);
    expect(await r({ view: 'Top', at: [] })).toMatch(/regions needs/);
    expect(await r({ view: 'Top', at: [[0, Infinity]] })).toMatch(/regions needs/);
    expect(await r({ view: 'Top', at: [[0, 0, 0]] })).toMatch(/regions needs/);
    expect(await r({ view: 'Top', at: [[1, 2], [3, 4], [1, 2]] })).toMatch(/same point twice/);
    expect(await r({ view: 'Top', at: [[0, 0]] }, { depth: undefined, end: 'Up to face', upTo: { view: 'Front', at: [0, 0] } }))
      .toMatch(/same view/);
    expect(gd.openDialog()).toBeFalsy();
    expect(gd.regionsProblem(undefined)).toBe(null);
    expect(gd.regionsProblem({ view: 'Right', at: [[-5, 2.5], [5, 2.5]] })).toBe(null);
  });

  it('accepts only the picked regions of the named sketch as the profile', () => {
    const { gd } = setup();
    const face = SEL.sketchFacePrefix + 'Sketch 8';
    expect(gd.profileFits([face, face], 'Sketch 8', 2)).toBe(true);
    // One press missed or landed on a region already picked: one entry short.
    expect(gd.profileFits([face], 'Sketch 8', 2)).toBe(false);
    // A press that went through to a part's face, or to another sketch.
    expect(gd.profileFits([face, 'Face of Part 2'], 'Sketch 8', 2)).toBe(false);
    expect(gd.profileFits([face, SEL.sketchFacePrefix + 'Sketch 80'], 'Sketch 8', 2)).toBe(false);
    // The whole sketch is not a region pick, and a region is not the whole sketch.
    expect(gd.profileFits(['Sketch 8'], 'Sketch 8', 1)).toBe(false);
    expect(gd.profileFits([face], 'Sketch 8', 0)).toBe(false);
    expect(gd.profileFits(['Sketch 8'], 'Sketch 8', 0)).toBe(true);
    expect(gd.profileFits([SEL.sketchFacesPrefix + 'Sketch 8'], 'Sketch 8', 0)).toBe(true);
  });
});

describe('shapes in one sketch (0.22.0)', () => {
  it('works out a rounded rectangle as a closed profile with the right area', () => {
    const { gd } = setup();
    const plan = gd.planProfile(gd.roundedRectangle({ width: 40, height: 24, center: [50, 60], cornerRadius: 5 }));
    expect(plan.ok).toBe(true);
    // 40 x 24 less the four corner squares that the quarter rounds leave out: (4 - pi) r^2.
    expect(plan.area).toBeCloseTo(960 - (4 - Math.PI) * 25, 9);
    expect(plan.segments.filter((s) => s.kind === 'tangent').map((s) => s.radius)).toEqual([5, 5, 5, 5]);
  });

  it('refuses shapes it cannot draw before touching the page', async () => {
    const { gd } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>');
    expect((await gd.shapes([])).reason).toMatch(/list of shapes/);
    expect((await gd.shapes([{ square: { width: 5 } }])).reason).toMatch(/Shape 0 must be/);
    expect((await gd.shapes([{ circle: { diameter: 5, center: [0, 0] }, rectangle: {} }])).reason).toMatch(/Shape 0 must be/);
    expect((await gd.shapes([{ rectangle: { width: 10, height: 6, center: [0, 0], cornerRadius: 3 } }])).reason).toMatch(/cornerRadius/);
    expect((await gd.shapes([{ profile: { points: [[0, 0], [1, 0]] } }])).reason).toMatch(/Shape 0: .*at least 3/);
    // A bad shape late in the list is refused before the first one is drawn (Loopy review).
    const good = { rectangle: { width: 20, height: 10, center: [0, 0] } };
    expect((await gd.shapes([good, { circle: { diameter: -2, center: [0, 0] } }])).reason).toMatch(/Shape 1: a circle needs/);
    expect((await gd.shapes([good, { circle: { diameter: 4, center: [0] } }])).reason).toMatch(/Shape 1: a circle needs/);
    expect((await gd.shapes([good, { rectangle: { width: 0, height: 5, center: [0, 0] } }])).reason).toMatch(/Shape 1: a rectangle needs/);
  });

  it('needs an open sketch', async () => {
    const { gd } = setup();
    expect((await gd.shapes([{ circle: { diameter: 5, center: [0, 0] } }])).reason).toMatch(/Open a sketch/);
  });
});

describe('mirror in shapes (0.23.0)', () => {
  it('refuses a mirror it cannot make before touching the page', async () => {
    const { gd } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>');
    const hole = { circle: { diameter: 8, center: [-20, 5] } };
    expect((await gd.shapes([hole, { mirror: { of: [0], about: 'x' } }])).reason).toMatch(/Shape 1: mirror about must be 'u' or 'v'/);
    expect((await gd.shapes([hole, { mirror: { of: [1], about: 'u' } }])).reason).toMatch(/Shape 1: mirror of must name earlier shapes/);
    expect((await gd.shapes([hole, { mirror: { of: [], about: 'u' } }])).reason).toMatch(/mirror of must name/);
    expect((await gd.shapes([hole, { mirror: { of: [0.5], about: 'v' } }])).reason).toMatch(/mirror of must name/);
    // A mirror of a mirror is refused: its copies are already tied to their originals.
    const twice = [hole, { mirror: { of: 0, about: 'u' } }, { mirror: { of: [1], about: 'v' } }];
    expect((await gd.shapes(twice)).reason).toMatch(/Shape 2: mirror of must name earlier shapes \(not mirrors or patterns\)/);
    // Refused up front, even after shapes that would draw.
    expect((await gd.shapes([{ mirror: { of: [0], about: 'u' } }])).reason).toMatch(/Shape 0: mirror of/);
  });

  it('refuses a mirror that would put a second copy on top of the first (Loopy review)', async () => {
    const { gd } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>');
    const hole = { circle: { diameter: 8, center: [-20, 5] } };
    expect((await gd.shapes([hole, { mirror: { of: [0, 0], about: 'u' } }])).reason).toMatch(/Shape 1: mirror of names a shape twice/);
    const again = [hole, { mirror: { of: [0], about: 'u' } }, { mirror: { of: 0, about: 'u' } }];
    expect((await gd.shapes(again)).reason).toMatch(/Shape 2: shape 0 is already mirrored about 'u'/);
    // The same shape about the other axis is a different copy: it passes the checks and fails only
    // later, for want of a canvas.
    // A copy landing on geometry already drawn: a hole on the axis, or one reflected onto another hole.
    const onAxis = { circle: { diameter: 8, center: [0, 5] } };
    expect((await gd.shapes([onAxis, { mirror: { of: [0], about: 'u' } }])).reason).toMatch(/Shape 1: the copy of shape 0 would land on geometry already drawn/);
    const pair = [hole, { circle: { diameter: 4, center: [20, 5] } }, { mirror: { of: [0], about: 'u' } }];
    expect((await gd.shapes(pair)).reason).toMatch(/Shape 2: the copy of shape 0 would land/);
    // A copy landing on an earlier copy (Loopy review, round 3).
    const copies = [{ circle: { diameter: 4, center: [10, 10] } }, { circle: { diameter: 6, center: [-10, -10] } },
      { mirror: { of: [0], about: 'u' } }, { mirror: { of: [1], about: 'v' } }];
    expect((await gd.shapes(copies)).reason).toMatch(/Shape 3: the copy of shape 1 would land/);
    // A side reflected onto a drawn side, with corners that differ.
    const sides = [{ rectangle: { width: 20, height: 10, center: [-20, 5] } }, { rectangle: { width: 20, height: 10, center: [25, 5] } },
      { mirror: { of: [0], about: 'u' } }];
    expect((await gd.shapes(sides)).reason).toMatch(/Shape 2: the copy of shape 0 would land/);
    const other = [hole, { mirror: { of: [0], about: 'u' } }, { mirror: { of: [0], about: 'v' } }];
    await expect(gd.shapes(other)).rejects.toThrow(/No 3D viewport/);
  }, 20000);
});

describe('pattern in shapes (0.24.0)', () => {
  it('refuses a pattern it cannot make before touching the page', async () => {
    const { gd } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>');
    const hole = { circle: { diameter: 6, center: [20, 40] } };
    const p = (o) => ({ pattern: Object.assign({ of: [0], count: 4, spacing: 12, along: 'u' }, o) });
    expect((await gd.shapes([hole, p({ along: 'x' })])).reason).toMatch(/Shape 1: pattern along must be 'u' or 'v'/);
    expect((await gd.shapes([hole, p({ of: [1] })])).reason).toMatch(/Shape 1: pattern of must name earlier shapes/);
    expect((await gd.shapes([hole, p({ of: [0, 0] })])).reason).toMatch(/each once/);
    expect((await gd.shapes([hole, p({ count: 1 })])).reason).toMatch(/pattern count is the number of instances/);
    expect((await gd.shapes([hole, p({ count: 2.5 })])).reason).toMatch(/pattern count/);
    expect((await gd.shapes([hole, p({ count: 51 })])).reason).toMatch(/pattern count/);
    expect((await gd.shapes([hole, p({ spacing: 0 })])).reason).toMatch(/non-zero number of mm/);
    expect((await gd.shapes([hole, p({ spacing: 'a' })])).reason).toMatch(/non-zero number of mm/);
    // Copies closer than the shape is wide would overlap one another.
    expect((await gd.shapes([hole, p({ spacing: 6 })])).reason).toMatch(/more than the shapes are wide along u \(6 mm\)/);
    expect((await gd.shapes([hole, p({ spacing: -5 })])).reason).toMatch(/more than the shapes are wide/);
    // Patterns and mirrors of patterns are refused: their copies are already tied to the originals.
    const twice = [hole, p({}), { pattern: { of: [1], count: 2, spacing: 20, along: 'v' } }];
    expect((await gd.shapes(twice)).reason).toMatch(/Shape 2: pattern of must name earlier shapes \(not mirrors or patterns\)/);
    expect((await gd.shapes([hole, p({}), { mirror: { of: [1], about: 'u' } }])).reason).toMatch(/not mirrors or patterns/);
    // Slanted sides carry the pattern's labels as well (0.81.0).
    const slant = { profile: { points: [[0, 0], [10, 5], [3, 12]] } };
    await expect(gd.shapes([slant, { pattern: { of: [0], count: 2, spacing: 30, along: 'u' } }])).rejects.toThrow(/No 3D viewport/);
  });

  it('takes a count and a spacing from variables (0.82.0)', async () => {
    const row = (text) => '<div class="os-list-item"><div class="os-list-item-label"><span class="os-list-item-name">' + text + '</span></div></div>';
    const { gd } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>' + row('#gd_w = 12 mm') + row('#gd_n = 3'));
    const p = (o) => gd.shapes([{ circle: { diameter: 6, center: [20, 20] } }, { pattern: { of: [0], count: 2, spacing: 30, along: 'u', ...o } }]);
    await expect(p({ count: '#gd_n', spacing: '#gd_w' })).rejects.toThrow(/No 3D viewport/);
    await expect(p({ count: '#gd_n + 1', spacing: '-(#gd_w + 2 mm)' })).rejects.toThrow(/No 3D viewport/);
    // The values they have now are checked like numbers.
    expect((await p({ spacing: '#gd_w / 2' })).reason).toMatch(/Shape 1: pattern spacing must be more than the shapes are wide along u \(6 mm\)/);
    expect((await p({ spacing: '#gd_w - 12 mm' })).reason).toMatch(/non-zero number of mm/);
    expect((await p({ count: '#gd_n - 2' })).reason).toMatch(/Shape 1: pattern count is the number of instances/);
    expect((await p({ count: '#gd_n / 2' })).reason).toMatch(/Shape 1: count: "#gd_n \/ 2" works out to 1.5, and has to be a whole number/);
    expect((await p({ count: '#gd_w' })).reason).toMatch(/Shape 1: count: .*it is not a plain number/);
    expect((await p({ spacing: '#gd_n' })).reason).toMatch(/Shape 1: spacing: .*it is not a length/);
    expect((await p({ count: '#gd_x' })).reason).toMatch(/No length or number variable #gd_x/);
  }, 20000);

  it('repeats shapes round a point that something holds (0.89.0)', async () => {
    const { gd } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>');
    const bore = { circle: { diameter: 8, center: [6, -4] } };
    const hole = { circle: { diameter: 4, center: [20, 0] } };
    const run = (o, shapes = [bore, hole]) => gd.shapes([...shapes, { pattern: { of: [1], count: 6, around: [0, 0], ...o } }]);
    const passes = (...args) => expect(run(...args)).rejects.toThrow(/No 3D viewport/);
    await passes({});
    await passes({ around: [6, -4] });
    await passes({ around: 0 });
    // Nothing there to hold the centre, or not an earlier round shape.
    for (const around of [[5, 5], 1.5, 2, -1, 'Origin', null]) expect((await run({ around })).reason).toMatch(/Shape 2: pattern around must be \[0, 0\] or the centre/);
    expect((await run({ along: 'u', spacing: 10 })).reason).toMatch(/not both/);
    expect((await run({ count: 1 })).reason).toMatch(/pattern count/);
    // 31 holes of 4 mm fit on a circle of 40 mm (4.05 mm apart), 32 do not (3.92 mm).
    await passes({ count: 31 });
    expect((await run({ count: 32 })).reason).toMatch(/the 32 copies of the pattern would touch each other/);
    // Round its own centre a shape lands on itself.
    expect((await run({ of: [0], around: 0 })).reason).toMatch(/would touch/);
    expect((await run({ of: [0] }, [{ circle: { diameter: 4, center: [0, 0] } }, hole])).reason).toMatch(/on the Origin/);
    // A copy on a hole drawn before: the second of four, at [0, 20].
    expect((await run({ count: 4 }, [{ circle: { diameter: 3, center: [0, 20] } }, hole])).reason).toMatch(/pattern copy 1 would land/);
    // Long slots that point outward pass where a circle round each would not: eight, 10 mm long, from 9 mm out.
    const vent = (o) => ({ slot: { center: [15, 0], length: 10, width: 3, along: 'u', ...o } });
    await passes({ count: 12 }, [bore, vent()].map((s, i) => (i ? s : { circle: { diameter: 8, center: [0, 0] } })));
    expect((await run({ count: 12 }, [bore, vent({ along: 'v' })])).reason).toMatch(/would touch/);
  }, 20000);

  it('commits a pattern where nothing takes the press: not on the view cube, not on a curve (0.89.0)', () => {
    const { gd } = setup();
    const frame = { origin: [0, 0], sx: 5, sy: -5, pxPerMm: 5, axes: [0, 1], size: [1000, 500] };
    const cube = ([x, y]) => x > 500 - 165 && y < 170 - 250;
    // Everything but the upper right corner is taken: seen live, the press went to the view cube there and was not made.
    const taken = [];
    for (let x = -500; x <= 280; x += 40) for (let y = -250; y <= 250; y += 40) taken.push([x, y]);
    const spot = gd.emptySpot(frame, { cx: 0, cy: 0 }, taken, []);
    expect(spot).toBeTruthy();
    expect(cube(spot)).toBe(false);
    // A big circle whose centre is far away still takes a press on its edge.
    const far = (p, drawn) => gd.emptySpot(frame, { cx: 0, cy: 0 }, [p], drawn);
    const [x, y] = far([-400, 200], []);
    const through = [{ circles: [{ center: [0, 0], diameter: (2 * Math.hypot(x, y)) / 5 }], points: [] }];
    const moved = far([-400, 200], through);
    expect(Math.abs(Math.hypot(...moved) - Math.hypot(x, y))).toBeGreaterThanOrEqual(20);
  });

  it('reads one copy of a pattern in full, and a point of each other (0.90.0)', async () => {
    const { gd } = setup();
    const run = async (count, copies) => {
      const seen = [];
      const reads = await gd.readCopies(count,
        async (k) => { seen.push('all ' + k); return (copies[k] || '++').split('').map((c) => ({ ok: c === '+' })); },
        async (k) => { seen.push('one ' + k); return (copies[k] || '++').includes('+'); });
      return [reads.every((r) => r.ok), seen.join(', ')];
    };
    expect(await run(4, {})).toEqual([true, 'all 1, one 2, one 3']);
    // A corner of the first copy is covered: the next one is read in full instead.
    expect(await run(4, { 1: '+-' })).toEqual([true, 'all 1, all 2, one 3']);
    expect(await run(4, { 3: '+-' })).toEqual([true, 'all 1, one 2, one 3']);
    // No copy reads as a whole, as when a side was not picked; and a copy that is not there.
    expect(await run(4, { 1: '+-', 2: '+-', 3: '+-' })).toEqual([false, 'all 1, all 2, all 3']);
    expect(await run(4, { 3: '--' })).toEqual([false, 'all 1, one 2, one 3']);
    expect(await run(4, { 1: '--' })).toEqual([false, 'all 1']);
    expect(await run(2, { 1: '+-' })).toEqual([false, 'all 1']);
  });

  it('takes every edge of a small shape into a pattern, each at a spot that reads as that edge (0.91.0)', async () => {
    const { gd } = setup();
    // A pulley's groove: 1.11 wide, 0.795 between the centres of its round ends.
    const geo = [gd.shapeGeometry({ slot: { center: [0, 6.3145], length: 0.795, width: 1.11, along: 'v' } })];
    const usual = await gd.pressSpots(geo, 0.5, false);
    expect(usual).toHaveLength(4);
    expect(gd.cramped(usual.map((p) => p.map((n) => n * 37)))).toBe(true);
    expect(gd.cramped(usual.map((p) => p.map((n) => n * 370)))).toBe(false);
    // A dimension's arrow lies on the top of the upper arc and on the middle of the left side: nothing reads there.
    const covered = (p) => (Math.abs(p[0]) < 0.05 && p[1] > 7.2) || (p[0] < -0.55 && Math.abs(p[1] - 6.3145) < 0.05);
    const read = async (p) => {
      if (covered(p)) return '';
      return Math.abs(Math.abs(p[0]) - 0.555) < 1e-6 && p[1] > 5.917 && p[1] < 6.712 ? 'Length:0.795mm' : 'Radius:0.555mm';
    };
    expect(usual.some(covered)).toBe(true);
    const sure = await gd.pressSpots(geo, 0.5, true, read);
    expect(sure).toHaveLength(4);
    expect(sure.some(covered)).toBe(false);
    // One that never reads is still pressed, at its usual spot.
    expect(await gd.pressSpots(geo, 0.5, true, async () => null)).toEqual(usual);
  });

  it('knows where the preview of a round pattern has its label and its centre (0.89.0)', () => {
    const { gd } = setup();
    const frame = { origin: [2, -1], sx: 7.5, sy: -7.5, pxPerMm: 7.5, axes: [0, 1], size: [1054, 526] };
    const plan = (anchor, pivot, o) => gd.roundPattern(frame, {}, anchor, [anchor], { count: 5, ...o }, pivot);
    // Read live: a hole at [16, 6] had it 0.4 of the way further out from the Origin, whatever the centre is.
    for (const pivot of [[0, 0], [8, -6]]) {
      const [x, y] = plan([16, 6], pivot).labels.count;
      expect(x).toBeCloseTo(2 + 1.4 * 120, 6);
      expect(y).toBeCloseTo(-1 - 1.4 * 45, 6);
    }
    expect(plan([16, 6], [0, 0], { typed: { count: '#n' } }).steps).toEqual([['count', 3, '#n']]);
    expect(plan([16, 6], [0, 0]).crowded).toBe(false);
    expect(plan([5, 0], [0, 0]).crowded).toBe(true);
  });

  it('copies slots, corner holes and bolt circles, and says what a polygon allows (0.81.0)', async () => {
    const { gd } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>');
    const slot = { slot: { center: [30, 20], length: 20, width: 8, along: 'v' } };
    const row = (o) => ({ pattern: { of: [0], count: 2, spacing: 12, along: 'u', ...o } });
    await expect(gd.shapes([slot, { mirror: { of: [0], about: 'u' } }])).rejects.toThrow(/No 3D viewport/);
    await expect(gd.shapes([slot, row({})])).rejects.toThrow(/No 3D viewport/);
    // Its round ends count: it is 28 mm long, not 20.
    expect((await gd.shapes([slot, row({ along: 'v', spacing: 25 })])).reason).toMatch(/more than the shapes are wide along v \(28 mm\)/);
    // The preview's labels hang from the lower-left end of its sides, whichever side comes first.
    const hangsFrom = (...items) => gd.patternAnchor(items.map(gd.shapeGeometry));
    expect(hangsFrom(slot)).toEqual([26, 10]);
    expect(hangsFrom({ slot: { center: [30, 20], length: 20, width: 8 } })).toEqual([20, 16]);
    expect(hangsFrom({ circle: { diameter: 5, center: [24, 42] } })).toEqual([24, 42]);
    // Of several, the leftmost, then the lowest, circle centre or line end, slanted lines included.
    expect(hangsFrom({ cornerCircles: { width: 14, height: 12, center: [15, 15], diameter: 6 } })).toEqual([8, 9]);
    expect(hangsFrom({ circle: { diameter: 5, center: [35, 0] } }, slot)).toEqual([26, 10]);
    expect(hangsFrom(slot, { circle: { diameter: 5, center: [20, 42] } })).toEqual([20, 42]);
    expect(hangsFrom({ profile: { points: [[5, 15], [20, 5], [20, 25]] } })).toEqual([5, 15]);
    const [u, v] = hangsFrom({ boltCircle: { count: 4, pitchDiameter: 20, diameter: 5, center: [30, 20], angle: 45 } });
    expect([u, v].map((n) => n.toFixed(3))).toEqual(['22.929', '12.929']);
    expect(gd.patternAnchor([{ circles: [], segments: [{ kind: 'arc' }] }])).toBeNull();
    const frame = { origin: [0, 0], sx: 5, sy: -5, pxPerMm: 5, axes: [0, 1], size: [1000, 500] };
    expect(gd.patternLabels(frame, [26, 10], 100)).toMatchObject({ uCount: [355, 50], uSpacing: [192.5, 50] });
    // Holes on a construction circle are pressed on their outer side, clear of it and of the lines between them.
    const { picks, circles } = gd.shapeGeometry({ boltCircle: { count: 4, pitchDiameter: 20, diameter: 6, center: [30, 20], angle: 45 } });
    picks.forEach((p, i) => {
      expect(Math.hypot(p[0] - circles[i].center[0], p[1] - circles[i].center[1])).toBeCloseTo(3, 9);
      expect(Math.hypot(p[0] - 30, p[1] - 20)).toBeGreaterThan(12.5);
    });
    // A copied circle is read off the level and upright lines through its centre, where a pattern draws its own line.
    const [{ center, rim }] = gd.shapeGeometry({ circle: { diameter: 6, center: [40, 10] } }).circles;
    expect(Math.hypot(rim[0] - center[0], rim[1] - center[1])).toBeCloseTo(3, 9);
    expect(Math.min(Math.abs(rim[0] - center[0]), Math.abs(rim[1] - center[1]))).toBeGreaterThan(1);
    const nut = (sides) => ({ polygon: { sides, diameter: 10, center: [30, 20] } });
    expect((await gd.shapes([nut(6), row({ spacing: 20 })])).reason).toMatch(/Shape 1: pattern of a polygon is not supported: give each its own center/);
    expect((await gd.shapes([nut(5), { mirror: { of: [0], about: 'v' } }])).reason).toMatch(/Shape 1: a polygon with an odd number of sides/);
    for (const [sides, about] of [[5, 'u'], [6, 'v']]) {
      await expect(gd.shapes([nut(sides), { mirror: { of: [0], about } }])).rejects.toThrow(/No 3D viewport/);
    }
  }, 20000);

  it('refuses copies that would land on geometry already drawn', async () => {
    const { gd } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>');
    // The third copy lands on a hole drawn at [56, 40].
    const row = [{ circle: { diameter: 6, center: [20, 40] } }, { circle: { diameter: 6, center: [56, 40] } },
      { pattern: { of: [0], count: 4, spacing: 12, along: 'u' } }];
    expect((await gd.shapes(row)).reason).toMatch(/Shape 2: pattern copy 3 would land on geometry already drawn/);
    // A copy landing on a mirrored copy.
    const mirrored = [{ circle: { diameter: 4, center: [10, 10] } }, { mirror: { of: [0], about: 'v' } },
      { pattern: { of: [0], count: 2, spacing: -20, along: 'v' } }];
    expect((await gd.shapes(mirrored)).reason).toMatch(/Shape 2: pattern copy 1 would land/);
    // A mirror landing on a pattern copy.
    const back = [{ circle: { diameter: 4, center: [10, 10] } }, { pattern: { of: [0], count: 2, spacing: -20, along: 'u' } },
      { mirror: { of: [0], about: 'u' } }];
    expect((await gd.shapes(back)).reason).toMatch(/Shape 2: the copy of shape 0 would land/);
    // A rectangle's side along a drawn side.
    const slots = [{ rectangle: { width: 8, height: 4, center: [0, 30] } }, { rectangle: { width: 8, height: 4, center: [26, 30] } },
      { pattern: { of: [0], count: 3, spacing: 13, along: 'u' } }];
    expect((await gd.shapes(slots)).reason).toMatch(/Shape 2: pattern copy 2 would land/);
    // A valid pattern passes every check and fails only for want of a canvas.
    await expect(gd.shapes([{ circle: { diameter: 6, center: [20, 40] } }, { pattern: { of: [0], count: 4, spacing: -12, along: 'v' } }]))
      .rejects.toThrow(/No 3D viewport/);
  }, 20000);
});

describe('construction geometry in shapes (0.25.0)', () => {
  it('works out where each entity of a shape is pressed and what it reads', () => {
    const { gd } = setup();
    const [c] = gd.entityPicks({ circle: { diameter: 10, center: [-75, 0], construction: true } });
    expect(c.kind).toBe('circle');
    expect(c.expected).toBe(10);
    expect(c.at[0]).toEqual([-75, -5]); // the lowest point first, as for a diameter read
    expect(c.at).toHaveLength(4);
    const lines = gd.entityPicks({ rectangle: { width: 24, height: 40, center: [-75, 0] } });
    expect(lines.map((e) => e.kind)).toEqual(['line', 'line', 'line', 'line']);
    expect(lines.map((e) => e.expected)).toEqual([24, 40, 24, 40]);
    expect(lines[0].at[0]).toEqual([-75, -20]); // the bottom side's middle first
    // A rounded rectangle has four lines and four arcs; each arc pick lies on its arc.
    const rounded = gd.entityPicks({ rectangle: { width: 24, height: 40, center: [0, 0], cornerRadius: 4 } });
    const arcs = rounded.filter((e) => e.kind === 'arc');
    expect(arcs).toHaveLength(4);
    const plan = gd.planProfile(gd.roundedRectangle({ width: 24, height: 40, center: [0, 0], cornerRadius: 4 }));
    const centres = plan.segments.filter((s) => s.kind === 'tangent').map((s) => s.center);
    for (const [i, a] of arcs.entries()) {
      for (const p of a.at) expect(Math.hypot(p[0] - centres[i][0], p[1] - centres[i][1])).toBeCloseTo(4, 9);
    }
    expect(rounded.filter((e) => e.kind === 'line').map((e) => e.expected)).toEqual([16, 32, 16, 32]);
  });

  it('refuses a construction option it cannot draw before touching the page', async () => {
    const { gd } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>');
    const plate = { rectangle: { width: 40, height: 60, center: [-75, 0] } };
    expect((await gd.shapes([plate, { circle: { diameter: 10, center: [-75, 0], construction: 'yes' } }])).reason)
      .toMatch(/Shape 1: construction must be true or false/);
    const layout = { circle: { diameter: 10, center: [-60, 5], construction: true } };
    expect((await gd.shapes([layout, { mirror: { of: [0], about: 'u' } }])).reason).toMatch(/Shape 1: mirror of construction shapes is not supported/);
    expect((await gd.shapes([layout, { pattern: { of: [0], count: 2, spacing: 20, along: 'v' } }])).reason)
      .toMatch(/Shape 1: pattern of construction shapes is not supported/);
    // construction: false is an ordinary shape; a valid list fails only for want of a canvas.
    await expect(gd.shapes([plate, { circle: { diameter: 10, center: [-75, 0], construction: false } },
      { rectangle: { width: 24, height: 40, center: [-75, 0], construction: true } }])).rejects.toThrow(/No 3D viewport/);
  }, 20000);
});

describe('construction rollback (Loopy review)', () => {
  // A sketch as Onshape behaved live: the toggle shows and switches the selected entity, or, with
  // nothing selected, whether new geometry is drawn as construction.
  function sketch({ unpickable = [], stuck = false } = {}) {
    const s = { construction: {}, selected: null, mode: false, presses: [] };
    const entities = ['a', 'b', 'c', 'd'].map((id) => ({ id, kind: 'line' }));
    const io = {
      select: async (e) => {
        if (unpickable.includes(e.id)) return null;
        s.selected = e.id;
        return [0, 0];
      },
      release: async () => {
        if (!stuck) s.selected = null;
        return !s.selected;
      },
      on: () => (s.selected ? !!s.construction[s.selected] : s.mode),
      toggle: async () => {
        s.presses.push(s.selected);
        if (s.selected) s.construction[s.selected] = !s.construction[s.selected];
        else s.mode = !s.mode;
      },
      settle: async (f) => f(),
      clear: () => !s.selected,
    };
    return { s, entities, io };
  }

  it('converts every entity and leaves the toggle off', async () => {
    const { gd } = setup();
    const { s, entities, io } = sketch();
    const r = await gd.convertEntities(entities, io);
    expect(r.ok).toBe(true);
    expect(s.construction).toEqual({ a: true, b: true, c: true, d: true });
    expect(s.mode).toBe(false);
  });

  it('switches converted entities back when a later one cannot be picked', async () => {
    const { gd } = setup();
    const { s, entities, io } = sketch({ unpickable: ['c'] });
    const r = await gd.convertEntities(entities, io);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/switched back to ordinary geometry/);
    expect(r.turned.map((t) => t.ok)).toEqual([true, true, false]);
    expect(r.rolledBack.map((t) => t.ok)).toEqual([true, true]);
    expect(s.construction).toEqual({ a: false, b: false });
    expect(s.mode).toBe(false);
  });

  it('never presses the toggle off while an entity is still selected', async () => {
    const { gd } = setup();
    const { s, entities, io } = sketch({ stuck: true });
    const r = await gd.convertEntities(entities.slice(0, 1), io);
    expect(r.ok).toBe(false);
    expect(r.toggleOff).toBe(false);
    // Only the presses that meant to switch the entity: one on, one back off in the rollback.
    expect(s.presses).toEqual(['a', 'a']);
    expect(s.construction.a).toBe(false);
  });
});

describe('open profiles and ribs (0.61.0)', () => {
  it('plans an open chain without a closing segment or an area', () => {
    const { gd } = setup();
    const line = gd.planProfile({ points: [[24, 4], [4, 24]], open: true });
    expect(line).toMatchObject({ ok: true, area: null, vertices: [[24, 4], [4, 24]] });
    expect(line.segments).toHaveLength(1);
    const path = gd.planProfile({ points: [[-40, 0], [-40, 12], { to: [-30, 22], arc: 'tangent' }, [-20, 22]], open: true });
    expect(path.segments.map((s) => s.kind)).toEqual(['line', 'tangent', 'line']);
    expect(path.segments[1].radius).toBeCloseTo(10, 9);
    // Closed, the same points get a fourth side.
    expect(gd.planProfile({ points: [[0, 0], [9, 0], [9, 5]] }).segments).toHaveLength(3);
  });

  it('refuses an open profile that cannot be one', () => {
    const { gd } = setup();
    const why = (o) => gd.planProfile(o).reason;
    expect(why({ points: [[0, 0]], open: true })).toMatch(/at least 2/);
    expect(why({ points: [[0, 0], [5, 0], [5, 5]], open: true, close: 'tangent' })).toMatch(/leave out close/);
    expect(why({ points: [[0, 0], [5, 0], [5, 5]], open: 'yes' })).toMatch(/true or false/);
  });

  it('says why a rib cannot be run', async () => {
    const { gd } = setup();
    const good = { sketch: 'Sketch 2', parts: 'Part 1', thickness: 3 };
    expect(gd.ribProblem(good)).toBe(null);
    expect(gd.ribProblem({ ...good, thickness: '#wall / 2', direction: 'normal', merge: false })).toBe(null);
    expect(gd.ribProblem({ ...good, sketch: undefined })).toMatch(/sketch needs/);
    expect(gd.ribProblem({ ...good, parts: [] })).toMatch(/parts needs/);
    expect(gd.ribProblem({ ...good, thickness: 0 })).toMatch(/thickness must be/);
    expect(gd.ribProblem({ ...good, direction: 'up' })).toMatch(/parallel/);
    expect(gd.ribProblem({ ...good, extend: 1 })).toMatch(/true or false/);
    expect((await gd.rib({ sketch: 'Sketch 2' })).reason).toMatch(/parts needs/);
  });

  it('makes a rib the other way only after one that missed and is gone', () => {
    const { gd } = setup();
    const missed = { ok: false, undone: true, reason: 'The new feature has an error: None of the ribs intersected a part. (undone)' };
    expect(gd.ribMissed({}, missed)).toBe(true);
    // Still in the tree, another error, a side that was asked for, or a rib that worked.
    expect(gd.ribMissed({}, { ...missed, undone: false })).toBe(false);
    expect(gd.ribMissed({}, { ...missed, reason: 'The new feature has an error: Something else (undone)' })).toBe(false);
    expect(gd.ribMissed({ opposite: false }, missed)).toBe(false);
    expect(gd.ribMissed({}, { ok: true })).toBe(false);
  });
});

describe('circles lined up with earlier ones (0.60.0)', () => {
  const at = (center, text) => ({ center, diameter: 5, text });

  it('finds the circle on the same centre, else one for each coordinate', () => {
    const { gd } = setup();
    const a = at([30, 20]);
    const b = at([-30, 12]);
    expect(gd.circleTies([30, 12], undefined, [a, b])).toEqual({ u: a, v: b });
    expect(gd.circleTies([30, 20], undefined, [a, b])).toEqual({ both: a });
    expect(gd.circleTies([5, 6], undefined, [a, b])).toEqual({ u: undefined, v: undefined });
    // The first one is the one that carries the dimension.
    expect(gd.circleTies([0, 20], undefined, [a, at([-30, 20])]).v).toBe(a);
  });

  it('leaves a coordinate at 0 to the plane, and never ties two centres in one place', () => {
    const { gd } = setup();
    const on = at([0, 20]);
    expect(gd.circleTies([0, 20], undefined, [on])).toEqual({ both: on });
    expect(gd.circleTies([0, 20], [undefined, '#h'], [on])).toEqual({ u: undefined, v: undefined });
    expect(gd.circleTies([0, 7], undefined, [at([0, 3])])).toEqual({ u: undefined, v: undefined });
    expect(gd.circleTies([0, 0], undefined, [at([0, 0])])).toEqual({ u: undefined, v: undefined });
  });

  it('ties only coordinates written the same way', () => {
    const { gd } = setup();
    const w = at([32, 10], ['#w / 2 - 8 mm', undefined]);
    // 32 today, but it would not follow #w.
    expect(gd.circleTies([32, 5], undefined, [w]).u).toBe(undefined);
    expect(gd.circleTies([32, 5], ['#w / 2 - 8 mm', undefined], [w]).u).toBe(w);
    expect(gd.circleTies([12, 10], undefined, [w])).toEqual({ u: undefined, v: w });
  });

  it('places holes and pockets from the edges of the plate they are centred in (0.75.0)', () => {
    const { gd } = setup();
    const plate = { rectangle: { width: 80, height: 50, center: [50, 30] } };
    const holes = { width: 60, height: 30, center: [50, 30] };
    const gaps = (o, list = [plate], least = 1) => gd.centredIn(o, list, least).map((r) => r && [r.name, r.mm, r.text, r.at]);
    expect(gaps(holes)).toEqual([['u from the left edge of shape 0', 10, undefined, 50], ['v from the bottom edge of shape 0', 10, undefined, 30]]);
    // Symmetric about the plane is better, and what was given stays.
    expect(gaps({ ...holes, center: [0, 30] }, [{ rectangle: { width: 80, height: 50, center: [0, 30] } }])[0]).toBeUndefined();
    const given = { name: 'u from the right edge of shape 0', mm: 9, at: 50 };
    expect(gd.centredIn({ ...holes, related: [given] }, [plate], 1)[0]).toBe(given);
    // Level with the plate's middle, not in its middle across.
    expect(gaps({ width: 20, height: 30, center: [40, 30] })).toEqual([undefined, ['v from the bottom edge of shape 0', 10, undefined, 30]]);
    // Not inside it, or too close to its edge.
    expect(gaps({ width: 90, height: 30, center: [50, 30] })).toEqual([undefined, undefined]);
    expect(gaps(holes, [plate], 12)).toEqual([undefined, undefined]);
    expect(gaps(holes, [{ circle: { diameter: 100, center: [50, 30] } }])).toEqual([undefined, undefined]);
    // Sizes by variables: the gap follows both. A centre that only agrees today is not the same centre.
    const w = { rectangle: { ...plate.rectangle, typed: { width: '#w', center: ['#w / 2 + 10 mm', undefined] } } };
    const own = { ...holes, typed: { width: '#w - 20 mm', center: ['#w / 2 + 10 mm', undefined] } };
    expect(gaps(own, [w])[0]).toEqual(['u from the left edge of shape 0', 10, '10 mm', 50]);
    expect(gaps({ ...own, typed: { center: own.typed.center } }, [w])[0][2]).toBe('#w / 2 - 30 mm');
    expect(gaps(holes, [w])[0]).toBeUndefined();
  });

  it('gives a slot by its middle and length, tied like holes are (0.76.0)', async () => {
    const { gd } = setup('<div class="feature-dialog">Sketch 9 Sketch plane Top plane</div>');
    const slot = { center: [40, 20], length: 30, width: 8 };
    expect(gd.slotEnds(slot)).toMatchObject({ from: [25, 20], to: [55, 20], width: 8, span: 30, typed: { from: [undefined, undefined], to: [undefined, undefined] } });
    expect(gd.slotEnds({ ...slot, along: 'v' })).toMatchObject({ from: [40, 5], to: [40, 35] });
    const typed = { length: '#l', center: ['#c', '#h / 2'] };
    expect(gd.slotEnds({ ...slot, typed })).toMatchObject({ span: '#l', typed: { from: ['#c - #l / 2', '#h / 2'], to: ['#c + #l / 2', '#h / 2'] } });
    expect(gd.slotEnds({ ...slot, center: [0, 20], typed: { length: '#l - 2 mm' } }).typed.from[0]).toBe('1 mm - #l / 2');
    // The outline closes smoothly round both ends.
    const plan = gd.planProfile(gd.slotOutline(gd.slotEnds(slot)));
    expect(plan.ok).toBe(true);
    expect(plan.area).toBeCloseTo(30 * 8 + Math.PI * 16, 9);
    // In the middle of a plate: from the left edge to the nearer end, from the lower edge to the centre line.
    const plate = { rectangle: { width: 80, height: 50, center: [40, 20], typed: { height: '#h' } } };
    const related = gd.centredIn(gd.boxOf('slot', slot), [plate], 1);
    expect(related.map((r) => [r.name, r.mm, r.text])).toEqual([['u from the left edge of shape 0', 25, undefined], ['v from the bottom edge of shape 0', 25, '#h / 2']]);
    // Its side at Onshape's 20 mm would lie on an edge 10 mm away: pressed beside it, where there is room.
    const low = { target: { rectangle: { width: 80, height: 50, center: [40, 20] } }, edge: 'bottom' };
    expect(gd.edgeBeside(low, [15, 5], [35, 5], 10, 2)).toEqual([62.5, -5]);
    expect(gd.edgeBeside(low, [10, 5], [70, 5], 10, 2)).toBeUndefined();
    const why = async (o) => (await gd.shapes([{ slot: { ...slot, ...o } }])).reason;
    expect(await why({ length: undefined })).toMatch(/Shape 0: a slot needs center/);
    expect(await why({ along: 'x' })).toMatch(/along: 'u' or 'v'/);
    expect(await why({ construction: true })).toMatch(/cannot be construction/);
    expect(await why({ center: [{ of: 2, edge: 'left', by: 4 }, 0] })).toMatch(/of must be the index of an earlier rectangle/);
  });

  it('measures a round shape in the middle of a plate from the plate (0.77.0)', () => {
    const { gd } = setup();
    const plate = { rectangle: { width: 80, height: 50, center: [45, 30], typed: { width: '#w' } } };
    const from = (kind, o, list = [plate]) => gd.centredIn(gd.boxOf(kind, o), list, 1).map((r) => r && [r.name, r.mm, r.text]);
    const middle = [['u from the left edge of shape 0', 40, '#w / 2'], ['v from the bottom edge of shape 0', 25, undefined]];
    expect(from('circle', { diameter: 10, center: [45, 30] })).toEqual(middle);
    expect(from('polygon', { sides: 6, diameter: 10, center: [45, 30] })).toEqual(middle);
    expect(from('boltCircle', { count: 4, pitchDiameter: 30, diameter: 5, center: [45, 30] })).toEqual(middle);
    // Level with its middle only, or no plate round it.
    expect(from('circle', { diameter: 10, center: [20, 30] })).toEqual([undefined, middle[1]]);
    expect(from('circle', { diameter: 10, center: [45, 30] }, [])).toEqual([undefined, undefined]);
    // Its own diameter as text has nothing to do with where the centre is.
    expect(from('circle', { diameter: 10, center: [45, 30], typed: { diameter: '#d' } })).toEqual(middle);
  });

  it('knows a polygon\'s corners and where its circle can be pressed (0.77.0)', async () => {
    const { gd } = setup('<div class="feature-dialog">Sketch 9 Sketch plane Top plane</div>');
    const hex = { sides: 6, diameter: 20, center: [30, 10] };
    const corners = gd.polygonCorners(hex);
    expect(corners.length).toBe(6);
    expect(corners[0][0]).toBeCloseTo(30 + 10 * Math.tan(Math.PI / 6), 9);
    expect(corners[0][1]).toBeCloseTo(0, 9);
    expect(gd.planProfile({ points: corners }).area).toBeCloseTo(2 * Math.sqrt(3) * 100, 6);
    // Towards the lower left corner, 1.34 mm from the edges beside it: too close at 5 px/mm.
    expect(gd.polygonRim(hex, 5)).toBe(null);
    const [u, v] = gd.polygonRim(hex, 6);
    expect(u).toBeCloseTo(25, 9);
    expect(v).toBeCloseTo(10 - 10 * Math.cos(Math.PI / 6), 9);
    const why = async (o, more = []) => (await gd.shapes([{ polygon: { ...hex, ...o } }, ...more])).reason;
    expect(await why({ sides: 2 })).toMatch(/^Shape 0: polygon: sides must be/);
    expect(await why({ diameter: 0 })).toMatch(/diameter must be/);
    expect(await why({ construction: true })).toMatch(/cannot be construction/);
    expect(await why({ align: 1 })).toMatch(/align is for a circle, boltCircle, polygon/);
    expect(await why({ equal: 'no' })).toMatch(/equal is for a circle or polygon/);
    expect(await why({}, [{ circle: { diameter: 4, center: [{ of: 0, edge: 'left', by: 4 }, 0] } }])).toMatch(/shape 0 is a polygon/);
    // On the same centre as a polygon and a circle: the circle, whose rim can be picked.
    const lined = [{ center: [30, 10], diameter: 20, polygon: true }, { center: [30, 10], diameter: 8 }];
    expect(gd.circleTies([30, 10], undefined, lined)).toEqual({ both: lined[1] });
    expect(gd.circleTies([30, 10], undefined, lined.slice(0, 1))).toEqual({ both: lined[0] });
    expect(gd.circleTies([50, 10], undefined, lined).v).toBe(lined[0]);
    // A hole can be measured from a polygon's centre as from a circle's.
    expect(gd.relatedTo({ of: 0 }, 0, [{ polygon: hex }], 15).at).toBe(45);
  });

  it('keeps the label of a diameter off what is drawn already (0.77.0)', () => {
    const { gd } = setup();
    const places = (clear) => gd.diameterSpots(0, 0, 60, clear).map((s) => s.place.map(Math.round));
    // Nothing near: 40 px out, up and to the right first, then the other corners.
    expect(places()).toEqual([[71, -71], [-71, -71], [-71, 71], [71, 71]]);
    // Inside a circle of 100 px: further out on every side. Pressed on the circle all the same.
    const ring = (p) => Math.abs(Math.hypot(...p) - 100);
    expect(places(ring)[0]).toEqual([88, -88]);
    expect(gd.diameterSpots(0, 0, 60, ring)[0].at.map(Math.round)).toEqual([42, -42]);
    // A small circle is pressed outside its edge, clear of the 8 px square in which a press takes the centre (0.86.0).
    const clearOfCentre = ([x, y]) => Math.max(Math.abs(x), Math.abs(y));
    expect(clearOfCentre(gd.diameterSpots(0, 0, 9, () => Infinity)[0].at)).toBeCloseTo(9, 6);
    const holes = { cornerCircles: { width: 44, height: 24, diameter: 2.25, center: [0, 0] } };
    const rims = (px) => gd.shapeGeometry(holes, px).circles.map((c) => [0, 1].map((n) => c.rim[n] - c.center[n]));
    for (const rim of rims(8.1)) {
      expect(clearOfCentre(rim) * 8.1).toBeGreaterThan(8.9);
      expect(Math.hypot(...rim) * 8.1).toBeLessThan(1.125 * 8.1 + 4);
    }
    for (const rim of rims().concat(rims(20))) expect(Math.hypot(...rim)).toBeCloseTo(1.125, 6);
    // A line above only: below, as close as ever.
    expect(places((p) => (p[1] < 0 ? 3 : 50))[0]).toEqual([-71, 71]);
  });

  it('ties only the circle whose press was lost, and stops at one that stays wrong (0.88.0)', async () => {
    const { gd } = setup();
    const run = async (sizes, tieOk = true) => {
      const tied = [];
      const read = async (i) => (tied.includes(i) && tieOk ? sizes[0] : sizes[i]);
      const circles = await gd.equalReads(sizes.length, 4, read, async (i) => { tied.push(i); return { ok: tieOk }; });
      return [circles.map((c) => c.ok), tied];
    };
    expect(await run([4, 4, 4, 4])).toEqual([[true, true, true, true], []]);
    expect(await run([4, 4, 3.2, 4])).toEqual([[true, true, true, true], [2]]);
    expect(await run([4, null, 3.2, 4])).toEqual([[true, true, true, true], [1, 2]]);
    expect(await run([4, 4, 3.2, 4], false)).toEqual([[true, true, false], [2]]);
    // The first has the dimension: there is nothing to tie it to.
    expect(await run([5, 5])).toEqual([[false], []]);
  });

  it('refuses align on a profile, and what is not true or false', async () => {
    const { gd } = setup('<div class="feature-dialog">Sketch 9 Sketch plane Top plane</div>');
    const why = async (shape) => (await gd.shapes([shape])).reason;
    expect(await why({ profile: { points: [[0, 0], [5, 0], [0, 5]], align: false } })).toMatch(/align is for a circle/);
    expect(await why({ rectangle: { width: 5, height: 5, center: [0, 0], align: 1 } })).toMatch(/align is for a circle/);
    expect(await why({ circle: { diameter: 5, center: [0, 0], align: 'no' } })).toMatch(/align is for a circle/);
  });
});

describe('mirror and shell (0.59.0)', () => {
  it('says why a mirror cannot be run', async () => {
    const { gd } = setup();
    expect(gd.mirrorProblem({ parts: 'Part 1', plane: 'Right' })).toBe(null);
    expect(gd.mirrorProblem({ features: ['Extrude 1', 'Fillet 1'], plane: 'Right' })).toBe(null);
    // Half a part joins its own other half without a scope; a cut needs to be told what to cut.
    expect(gd.mirrorProblem({ parts: 'Part 1', plane: 'Right', operation: 'Add' })).toBe(null);
    expect(gd.mirrorProblem({ parts: 'Part 1', plane: 'Right', operation: 'Remove' })).toMatch(/Remove needs scope/);
    expect(gd.mirrorProblem({ plane: 'Right' })).toMatch(/parts or features/);
    expect(gd.mirrorProblem({ parts: 'Part 1', features: 'Extrude 1', plane: 'Right' })).toMatch(/one of the two/);
    expect(gd.mirrorProblem({ features: ['Extrude 1', 'Extrude 1'], plane: 'Right' })).toMatch(/different names/);
    expect(gd.mirrorProblem({ parts: 'Part 1' })).toMatch(/plane needs/);
    expect(gd.mirrorProblem({ features: 'Extrude 1', plane: 'Right', operation: 'Add' })).toMatch(/no operation or scope/);
    expect((await gd.mirror({ parts: 'Part 1' })).reason).toMatch(/plane needs/);
  });

  it('refuses a shell it cannot check, before touching the page', async () => {
    const { gd } = setup();
    const top = { view: 'Top', at: [[0, 0]] };
    const why = async (o) => (await gd.shell(o)).reason;
    expect(await why({ faces: { view: 'Behind', at: [[0, 0]] }, thickness: 1 })).toMatch(/^faces needs/);
    expect(await why({ faces: [top, top], thickness: 1 })).toMatch(/^faces names a view twice/);
    expect(await why({ faces: top, parts: 'Part 1', thickness: 1 })).toMatch(/one of faces, parts/);
    expect(await why({ faces: top, thickness: '2' })).toMatch(/thickness must be/);
    expect(await why({ parts: 'Part 1', thickness: 1, opposite: true })).toMatch(/opposite is for faces/);
    expect(await why({ thickness: 1 })).toMatch(/shell needs faces/);
    expect(await why()).toMatch(/shell needs faces/);
  });
});

describe('faster in a crowded Part Studio (0.58.0)', () => {
  it('places from the Origin at once when the plane is hidden', () => {
    const { gd } = setup();
    const frame = { origin: [10, 5], size: [800, 500] };
    const spots = [[170, 5], [-150, 5], [900, 5]];
    // The third spot is off the canvas.
    expect(gd.placingTries(frame, 'Top', spots, false).map((t) => t.via)).toEqual(['Top', 'Top', 'Origin', 'Top']);
    expect(gd.placingTries(frame, 'Top', spots, undefined)).toHaveLength(4);
    expect(gd.placingTries(frame, 'Top', spots, true)).toEqual([{ ref: [10, 5], via: 'Origin' }, { ref: 'Top', via: 'Top' }]);
  });

  it('waits until Onshape has marked a pressed row before the next pick', async () => {
    const { window, doc, gd } = setup();
    const label = Array.from(doc.querySelectorAll('.os-list-item-name')).find((el) => el.textContent.trim() === 'Right');
    const row = label.closest('.os-list-item');
    row.classList.remove(SEL.selectedClass);
    let marked = 0;
    row.addEventListener('click', () => window.setTimeout(() => {
      row.classList.add(SEL.selectedClass);
      marked = Date.now();
    }, 600), { once: true });
    expect(await gd.pickRow('Right')).toBe(true);
    expect(marked).toBeGreaterThan(0);
    expect(Date.now() - marked).toBeGreaterThanOrEqual(400);
  });

  /** 60 parts in a list that keeps only some rows in the page: `above` and `below` the five that show. */
  function longList(above, below) {
    const { window, doc, gd } = setup();
    instant(window);
    const heading = doc.querySelector('.os-parts-heading-item');
    while (heading.nextElementSibling) heading.nextElementSibling.remove();
    const box = doc.createElement('div');
    box.style.overflowY = 'auto';
    heading.parentElement.appendChild(box);
    const H = 26;
    Object.defineProperty(box, 'clientHeight', { value: 5 * H });
    Object.defineProperty(box, 'scrollHeight', { value: 60 * H });
    box.getBoundingClientRect = () => ({ top: 0 });
    const hidden = new Set(['Part 7']);
    const presses = [];
    let visits = 0;
    const draw = () => {
      visits += 1;
      const first = Math.floor(box.scrollTop / H);
      box.replaceChildren(heading);
      for (let i = Math.max(0, first - above); i < Math.min(60, first + 5 + below); i++) {
        const name = 'Part ' + (i + 1);
        const row = doc.createElement('div');
        row.className = 'os-list-item' + (hidden.has(name) ? ' ' + SEL.hiddenRowClass : '');
        row.innerHTML = '<svg><use href="#svg-icon-part"></use></svg><span class="os-list-item-name">' + name + '</span><span class="ns-visibility-icon"></span>';
        row.getBoundingClientRect = () => ({ top: i * H - box.scrollTop });
        row.querySelector('.ns-visibility-icon').addEventListener('click', () => {
          presses.push(name);
          if (!hidden.delete(name)) hidden.add(name);
          row.classList.toggle(SEL.hiddenRowClass);
        });
        box.appendChild(row);
      }
    };
    box.addEventListener('scroll', draw);
    draw();
    return { gd, doc, hidden, presses, steps: () => visits };
  }

  it.each([[5, 6], [0, 6], [0, 1]])('reaches every row of a long list (%i rows kept above, %i below)', async (above, below) => {
    const { gd, hidden, presses } = longList(above, below);
    const only = await gd.showOnly('Part 30');
    expect(only.ok).toBe(true);
    expect(only.hidden).toHaveLength(58);
    expect(hidden.size).toBe(59);
    // Each eye once: a part pressed twice would show again.
    expect(new Set(presses).size).toBe(presses.length);
    const again = await gd.showAgain();
    expect(again.shown).toHaveLength(58);
    // The part the user hid stays hidden.
    expect(Array.from(hidden)).toEqual(['Part 7']);
  });

  it('hides the other parts with one press of the heading\'s eye (0.86.0)', async () => {
    const { gd, hidden, presses, doc } = longList(5, 6);
    const heading = doc.querySelector('.os-parts-heading-item');
    heading.insertAdjacentHTML('beforeend', '<span class="ns-visibility-icon" data-bs-original-title="' + SEL.menu.hideAllParts + '"></span>');
    const eye = doc.querySelector(SEL.partsHeadingEye);
    let turns = 0;
    eye.addEventListener('click', () => {
      turns += 1;
      for (let i = 1; i <= 60; i++) hidden.add('Part ' + i);
      eye.setAttribute('data-bs-original-title', SEL.menu.showAllParts);
      for (const row of doc.querySelectorAll('.os-list-item')) if (row !== heading && row.querySelector('.ns-visibility-icon')) row.classList.add(SEL.hiddenRowClass);
    });
    const only = await gd.showOnly('Part 30');
    expect(only).toMatchObject({ ok: true, showing: ['Part 30'] });
    expect(only.hidden).toHaveLength(58);
    expect(hidden.size).toBe(59);
    expect(turns).toBe(1);
    expect(presses).toEqual(['Part 30']);
    // Only what showed before comes back: not the part the user hid.
    expect((await gd.showAgain()).shown).toHaveLength(58);
    expect(Array.from(hidden)).toEqual(['Part 7']);
  });

  it('names the last parts of a list too long to be in the page (0.85.0)', async () => {
    const { gd } = longList(5, 6);
    expect(gd.parts()).not.toContain('Part 60');
    expect(await gd.lastParts(1)).toEqual(['Part 60']);
    expect(await gd.lastParts(2)).toEqual(['Part 59', 'Part 60']);
    // More than are in the page at once: the whole list is read.
    expect(await gd.lastParts(30)).toHaveLength(30);
    expect(await gd.lastParts(61)).toBeUndefined();
    // Back at the top, where the heading with the part count is.
    expect(gd.parts()).toContain('Part 1');
  });

  it('takes larger steps where rows below the visible ones are in the page', async () => {
    const steps = async (below) => {
      const list = longList(5, below);
      await list.gd.showOnly('Part 30');
      return list.steps();
    };
    expect(await steps(6)).toBeLessThan((await steps(0)) / 2);
  });
});

describe('bolt circle (0.63.0)', () => {
  const { gd } = setup();
  const bolt = (o) => ({ count: 4, pitchDiameter: 40, diameter: 5.5, center: [0, 0], ...o });

  it('puts the holes evenly on the pitch circle, the first at angle', () => {
    expect(gd.boltHoles(bolt())).toEqual([[20, 0], [0, 20], [-20, 0], [0, -20]]);
    const holes = gd.boltHoles(bolt({ count: 6, center: [10, -5], angle: 90 }));
    expect(holes).toHaveLength(6);
    expect(holes[0]).toEqual([10, 15]);
    for (const [u, v] of holes) expect(Math.hypot(u - 10, v + 5)).toBeCloseTo(20, 9);
    for (const [i, p] of holes.entries()) {
      const q = holes[(i + 1) % 6];
      expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeCloseTo(20, 9);
    }
  });

  it('holds it by a hole level or upright, else by two level or upright holes', () => {
    expect(gd.boltHold(bolt())).toEqual({ holes: [0], axis: 1 });
    expect(gd.boltHold(bolt({ count: 3, angle: 90 }))).toEqual({ holes: [0], axis: 0 });
    expect(gd.boltHold(bolt({ count: 6, angle: 30 }))).toEqual({ holes: [1], axis: 0 });
    expect(gd.boltHold(bolt({ angle: 45 }))).toEqual({ holes: [0, 1], axis: 1 });
    expect(gd.boltHold(bolt({ angle: -45 })).axis).toBe(1);
    expect(gd.boltHold(bolt({ count: 8, angle: 22.5 })).holes).toHaveLength(2);
    expect(gd.boltHold(bolt({ angle: 10 }))).toBeNull();
    // Whatever holds it is true of the points.
    for (const count of [3, 4, 5, 6, 7, 8, 12]) {
      for (const angle of [0, 90, 180, 270, 180 / count, -180 / count, 90 + 180 / count]) {
        const o = bolt({ count, angle, center: [7, 3] });
        const { holes, axis } = gd.boltHold(o);
        const p = gd.boltHoles(o);
        const other = holes.length === 2 ? p[holes[1]] : o.center;
        expect(p[holes[0]][axis]).toBeCloseTo(other[axis], 6);
      }
    }
  });

  it('keeps off the lines of a circle dimensioned on the same centre (0.73.0)', () => {
    // They run to the right and up from the centre: the hole on the left, below, or a pair that mirrors itself.
    expect(gd.boltHold(bolt(), true)).toEqual({ holes: [2], axis: 1 });
    expect(gd.boltHold(bolt({ count: 3, angle: -90 }), true)).toEqual({ holes: [0], axis: 0 });
    expect(gd.boltHold(bolt({ count: 3 }), true)).toEqual({ holes: [1, 2], axis: 0 });
    expect(gd.boltHold(bolt({ count: 3, angle: 90 }), true)).toEqual({ holes: [1, 2], axis: 1 });
    expect(gd.boltHold(bolt({ angle: 10 }), true)).toBeNull();
  });

  it('takes a centre from an earlier shape, and says when it cannot (0.73.0)', async () => {
    const { gd: open } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>');
    const plate = { rectangle: { width: 80, height: 50, center: [0, 0] } };
    const why = async (center, o) => (await open.shapes([plate, { boltCircle: bolt({ center, ...o }) }])).reason;
    expect(await why([{ of: 3, edge: 'right', by: 25 }, 0])).toMatch(/^Shape 1: center: of must be the index/);
    expect(await why([{ of: 0, edge: 'top', by: 25 }, 0])).toMatch(/u needs edge: 'left' or 'right'/);
    expect(await why([0, 0], { align: 'no' })).toMatch(/align is for a circle, boltCircle/);
  });

  it('refuses what cannot be drawn, before anything is', async () => {
    expect(gd.boltProblem(bolt())).toBeNull();
    expect(gd.boltProblem(bolt({ count: 2 }))).toMatch(/3 to 36/);
    expect(gd.boltProblem(bolt({ count: 4.5 }))).toMatch(/whole number/);
    expect(gd.boltProblem(bolt({ center: undefined }))).toMatch(/needs center/);
    expect(gd.boltProblem(bolt({ pitchDiameter: 0 }))).toMatch(/pitchDiameter/);
    expect(gd.boltProblem(bolt({ angle: '45' }))).toMatch(/degrees/);
    expect(gd.boltProblem(bolt({ angle: 10 }))).toMatch(/level/);
    expect(gd.boltProblem(bolt({ pitchDiameter: 6 }))).toMatch(/would touch: their centres are 4\.243 mm/);
    const { gd: open } = setup('<div class="feature-dialog">Sketch 1 Sketch plane Top plane</div>');
    expect((await open.shapes([{ boltCircle: bolt({ count: 1 }) }])).reason).toMatch(/^Shape 0: boltCircle count/);
  });

  it('presses each hole to a side of outward, away from the first one\'s label', () => {
    const c = [100, 50];
    const r = 14;
    for (const out of [0, -45, -90, 30]) {
      const a = (out * Math.PI) / 180;
      const px = [[c[0] + 80 * Math.cos(a), c[1] + 80 * Math.sin(a)], [c[0] - 80, c[1]]];
      const rims = gd.boltRims(c, px, r);
      expect(Math.hypot(rims[0][0] - px[0][0], rims[0][1] - px[0][1])).toBeCloseTo(r, 9);
      // The label runs from the circle's rim up and to the right (y is down).
      const label = [px[0][0] + r * Math.SQRT1_2, px[0][1] - r * Math.SQRT1_2];
      expect(Math.hypot(rims[0][0] - label[0], rims[0][1] - label[1])).toBeGreaterThan(r * 0.75);
      // Off the line straight out from the centre, where a dimension of the centre can run.
      for (const [i, rim] of rims.entries()) {
        const [dx, dy] = [px[i][0] - c[0], px[i][1] - c[1]];
        expect(Math.abs(dx * (rim[1] - c[1]) - dy * (rim[0] - c[0])) / 80).toBeCloseTo(r * Math.SQRT1_2, 9);
        expect(Math.hypot(rim[0] - c[0], rim[1] - c[1])).toBeGreaterThan(80 + r / 2);
      }
    }
  });

  it('measures how clear a label is of what is drawn', () => {
    const circle = { circles: [{ center: [0, 0], diameter: 60 }], segments: [] };
    const side = { circles: [], segments: [{ kind: 'line', from: [-10, 0], to: [10, 0] }] };
    expect(gd.clearance([29, 0], [circle])).toBeCloseTo(1, 9);
    expect(gd.clearance([0, 4], [circle, side])).toBeCloseTo(4, 9);
    expect(gd.clearance([13, 4], [side])).toBeCloseTo(5, 9);
    expect(gd.clearance([0, 3], [{ points: [], lines: [[[-5, 0], [5, 0]]] }])).toBeCloseTo(3, 9);
    expect(gd.clearance([1, 1], [])).toBe(Infinity);
  });
});

describe('rows found faster, and nothing left selected out of the page (0.62.0)', () => {
  /**
   * A feature list and a parts list of 60 rows each, every one in its own box that keeps `spare` rows in the page above
   * and below the five that show. Selected rows are remembered when they leave the page, as Onshape does.
   */
  function twoLists({ spare = 6, space = true, native = false, names = {}, parts = {}, filter = false } = {}) {
    const H = 26;
    const page = '<button data-bs-original-title="Display mass and section properties"></button>';
    const { window, doc, gd } = setup(page);
    instant(window);
    let clock = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => (clock += 50));
    const rows = doc.querySelectorAll(SEL.listItem);
    const parent = rows[0].parentElement;
    rows.forEach((r) => r.remove());
    const selected = new Set();
    const scrolls = { Sketch: [], Part: [] };
    let typed = '';
    const list = (kind) => {
      const box = doc.createElement('div');
      box.style.overflowY = 'auto';
      parent.appendChild(box);
      Object.defineProperty(box, 'clientHeight', { value: 5 * H });
      const named = Array.from({ length: 60 }, (_, i) => (kind === 'Sketch' ? names : parts)[i + 1] || kind + ' ' + (i + 1));
      const kept = () => named.filter((n) => n.toLowerCase().includes(typed.toLowerCase()));
      Object.defineProperty(box, 'scrollHeight', { get: () => kept().length * H });
      box.getBoundingClientRect = () => ({ top: 0, bottom: 5 * H });
      const draw = () => {
        const all = kept();
        const max = Math.max(0, all.length - 5) * H;
        if (box.scrollTop > max) box.scrollTop = max;
        const first = Math.floor(box.scrollTop / H);
        box.replaceChildren();
        if (filter && kind === 'Part' && first <= spare) {
          box.insertAdjacentHTML('beforeend', '<div class="os-list-item ' + SEL.partsHeadingClass + ' ' + SEL.notSelectableClass +
            '"><span class="os-list-item-name">Parts (60)</span></div>');
        }
        for (let i = Math.max(0, first - spare); i < Math.min(all.length, first + 5 + spare); i++) {
          const name = all[i];
          const row = doc.createElement('div');
          row.className = 'os-list-item' + (kind === 'Sketch' ? ' ' + SEL.userFeatureClass : '') + (selected.has(name) ? ' selected' : '');
          row.innerHTML = '<div class="os-list-item-label"><span class="os-list-item-name">' + name + '</span></div>';
          row.getBoundingClientRect = () => ({ top: i * H - box.scrollTop, bottom: (i + 1) * H - box.scrollTop });
          row.addEventListener('click', () => {
            if (!selected.delete(name)) selected.add(name);
            row.classList.toggle('selected');
          });
          box.appendChild(row);
        }
      };
      box.addEventListener('scroll', () => {
        draw();
        scrolls[kind].push(box.scrollTop);
      });
      draw();
      if (native) {
        // As a browser does on a painted page: its own event, a moment after the box moved.
        let top = 0;
        Object.defineProperty(box, 'scrollTop', {
          get: () => top,
          set: (v) => {
            const to = Math.min(55 * H, Math.max(0, v));
            if (to === top) return;
            top = to;
            Promise.resolve().then(() => box.dispatchEvent(new window.Event('scroll')));
          },
        });
      }
      return { box, draw };
    };
    const lists = [list('Sketch'), list('Part')];
    const title = doc.querySelector(SEL.featuresTitle);
    if (filter) {
      title.textContent = 'Features (60)';
      doc.querySelector(SEL.filterBox).addEventListener('input', (e) => {
        typed = e.target.value;
        typedIn.push(typed);
        for (const l of lists) {
          l.box.scrollTop = 0;
          l.draw();
        }
        title.textContent = typed ? 'Features (' + lists[0].box.scrollHeight / H + ' of 60)' : 'Features (60)';
      });
    }
    const typedIn = [];
    if (space) {
      doc.addEventListener('keydown', (e) => {
        if (e.code !== 'Space') return;
        selected.clear();
        lists.forEach((l) => l.draw());
      });
    }
    const volume = (name) => 100 + Number(name.split(' ')[1] || Object.keys(parts).find((n) => parts[n] === name));
    doc.querySelector('button').addEventListener('click', () => {
      const names = Array.from(selected);
      doc.body.insertAdjacentHTML('beforeend', '<div class="mass-property-dialog"><div class="ns-dialog-button-cancel"></div>' +
        names.map((n) => '<li class="os-param-selection-list-entry">' + n + '<span>×</span></li>').join('') +
        '<input data-automation-tooltip-text="Volume: ' + names.reduce((sum, n) => sum + volume(n), 0) + ' mm³"></div>');
      const panel = doc.querySelector('.mass-property-dialog');
      panel.querySelector('.ns-dialog-button-cancel').addEventListener('click', () => panel.remove());
    });
    return { gd, doc, selected, scrolls, typedIn };
  }
  const nameOf = (row) => row.closest(SEL.listItem).querySelector(SEL.listItemName).textContent;

  it('looks for a part in the parts list and leaves the feature list alone', async () => {
    const { gd, scrolls } = twoLists();
    expect(nameOf(await gd.revealRow('Part 60'))).toBe('Part 60');
    expect(scrolls.Sketch).toEqual([]);
  });

  it('looks for a renamed part in the parts list too, when told that it is a part (0.86.0)', async () => {
    const { gd, scrolls, selected } = twoLists({ names: {}, parts: { 60: 'Bracket' } });
    expect(await gd.massProperties('Bracket')).toMatchObject({ ok: true, volume: '160 mm³' });
    expect(scrolls.Sketch).toEqual([]);
    expect(Array.from(selected)).toEqual(['Bracket']);
    // Not told, it could be a feature: that list is gone through first.
    await gd.revealRow('Part 1');
    expect(nameOf(await gd.revealRow('Bracket'))).toBe('Bracket');
    expect(scrolls.Sketch.length).toBeGreaterThan(1);
  });

  it('refuses a name that is taken, by a part or a feature (0.86.0)', async () => {
    const { gd, selected } = twoLists();
    expect((await gd.renameFeature('Sketch 2', 'Part 1')).reason).toMatch(/already a "Part 1" in the list/);
    expect((await gd.renameFeature('Part 2', 'Sketch 1')).reason).toMatch(/already a "Sketch 1"/);
    expect(selected.size).toBe(0);
  });

  it('finds a row out of the page with the filter box, and puts the list back (0.87.0)', async () => {
    const { gd, doc, scrolls, typedIn } = twoLists({ filter: true, names: { 30: 'Bracket' }, parts: { 40: 'Bracket', 50: 'Lid' } });
    const box = doc.querySelector(SEL.filterBox);
    await gd.revealRow('Sketch 58');
    const at = scrolls.Sketch.at(-1);
    scrolls.Sketch.length = 0;
    const seen = await gd.onRow('Sketch 20', (label) => [nameOf(label), gd.featureCount(), box.value]);
    // While it is on, the number of features reads as unknown, not as the number shown.
    expect(seen).toEqual(['Sketch 20', null, 'Sketch 20']);
    expect(typedIn).toEqual(['Sketch 20', '']);
    expect(gd.featureCount()).toBe(60);
    expect(scrolls.Sketch).toEqual([at]);
    // One match among many: Sketch 1, and 10 to 19.
    expect(nameOf(await gd.onRow('Sketch 1', (label) => label))).toBe('Sketch 1');
    // The same name twice: a part can be told from a feature, else it is refused rather than guessed.
    expect(await gd.massProperties('Bracket')).toMatchObject({ ok: true, volume: '140 mm³' });
    await expect(gd.onRow('Bracket', () => 1)).rejects.toThrow(/Multiple/);
    expect(box.value).toBe('');
    // In the page already: nothing is typed.
    typedIn.length = 0;
    await gd.onRow(nameOf(doc.querySelector(SEL.listItemLabel)), () => 1);
    expect(typedIn).toEqual([]);
  });

  it('says at once that no row has a name, and puts back what was typed in the box (0.87.0)', async () => {
    const { gd, doc, scrolls, typedIn } = twoLists({ filter: true });
    await expect(gd.onRow('Sketch 99', () => 1)).rejects.toThrow(/No row named "Sketch 99"/);
    expect([scrolls.Sketch, scrolls.Part]).toEqual([[], []]);
    expect(typedIn).toEqual(['Sketch 99', '']);
    // Work that fails, with a text of the user's in the box.
    const box = doc.querySelector(SEL.filterBox);
    box.value = 'part';
    box.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true }));
    await expect(gd.onRow('Sketch 40', () => { throw new Error('lost'); })).rejects.toThrow('lost');
    expect(box.value).toBe('part');
  });

  it('refuses a taken name also when that row is out of the page (0.87.0)', async () => {
    const { gd, selected } = twoLists({ filter: true, parts: { 50: 'Lid' } });
    expect((await gd.renameFeature('Sketch 2', 'Lid')).reason).toMatch(/already a "Lid" in the list/);
    expect((await gd.renameFeature('Part 50', 'Sketch 40')).reason).toMatch(/already a "Sketch 40"/);
    expect(selected.size).toBe(0);
  });

  it('reads variables through the filter box, and refuses a name that is taken (0.90.0)', async () => {
    const { gd, doc, scrolls, typedIn } = twoLists({ filter: true, names: { 5: '#gd_w = 12 mm', 9: '#gd_w = 80 mm', 12: '#gd_n = 8', 20: '#gd_wide = 3 mm' } });
    expect(await gd.lengthNow('#gd_w / 2')).toEqual({ mm: 40 });
    expect(await gd.lengthNow('#gd_n', true)).toEqual({ n: 8 });
    // Missed without a walk through the list.
    expect((await gd.lengthNow('#m3')).problem).toMatch(/No length or number variable #m3/);
    expect([scrolls.Sketch, scrolls.Part]).toEqual([[], []]);
    expect(typedIn).toEqual(['#gd_w', '', '#gd_n', '', '#m3', '']);
    expect(await gd.variable({ name: 'gd_n', value: 5, type: 'Number' })).toMatchObject({ ok: false, reason: '#gd_n is there already (8): change it with setVariable, or take another name' });
    expect((await gd.variable({ name: 'gd_w', value: 5 })).reason).toMatch(/there already \(80 mm\)/);
    expect(doc.querySelector(SEL.filterBox).value).toBe('');
    expect(gd.openDialog()).toBeFalsy();
  });

  it('looks for a feature from the end of the list', async () => {
    const { gd, scrolls } = twoLists();
    expect(nameOf(await gd.revealRow('Sketch 58'))).toBe('Sketch 58');
    expect(scrolls.Sketch).toHaveLength(1);
    expect(scrolls.Part).toEqual([]);
  });

  it.each([0, 1, 6])('finds every row with %i spare rows in the page', async (spare) => {
    const { gd } = twoLists({ spare });
    for (const n of [31, 2, 60, 17, 44, 1]) {
      expect(nameOf(await gd.revealRow('Sketch ' + n))).toBe('Sketch ' + n);
      expect(nameOf(await gd.revealRow('Part ' + n))).toBe('Part ' + n);
    }
    await expect(gd.revealRow('Sketch 99')).rejects.toThrow(/Sketch 99/);
    await expect(gd.revealRow(undefined)).rejects.toThrow(/No row named "undefined"/);
  });

  it('takes the last row of a variable that is defined twice', async () => {
    const { gd } = twoLists({ names: { 2: '#w = 12 mm', 30: '#w = 80 mm', 31: '#t = 6 mm' } });
    // The first of the two is in the page; the last one is not.
    await gd.revealRow('Top').catch(() => null);
    expect((await gd.lengthNow('#w / 2 + #t')).mm).toBe(46);
    expect((await gd.lengthNow('#w')).mm).toBe(80);
  });

  it('sends no scroll event of its own where the browser sends one', async () => {
    const own = twoLists();
    const browser = twoLists({ native: true });
    for (const { gd } of [own, browser]) expect(nameOf(await gd.revealRow('Part 60'))).toBe('Part 60');
    expect(browser.scrolls.Part).toEqual(own.scrolls.Part);
    expect(new Set(browser.scrolls.Part).size).toBe(browser.scrolls.Part.length);
  });

  it('measures one part alone after another was left selected out of the page', async () => {
    const { gd, selected } = twoLists();
    (await gd.revealRow('Part 40')).click();
    await gd.revealRow('Part 1');
    expect(Array.from(selected)).toEqual(['Part 40']);
    expect(await gd.massProperties('Part 1')).toMatchObject({ ok: true, volume: '101 mm³' });
    // The same part again: its row, still selected, is out of the page when the reading starts.
    await gd.revealRow('Part 60');
    expect(await gd.massProperties('Part 1')).toMatchObject({ ok: true, volume: '101 mm³' });
  });

  it('refuses a volume of two parts when the other could not be deselected', async () => {
    const { gd } = twoLists({ space: false });
    (await gd.revealRow('Part 40')).click();
    await gd.revealRow('Part 1');
    const r = await gd.massProperties('Part 1');
    expect(r).toMatchObject({ ok: false, selectionBlocked: true });
    expect(r.reason).toBe('The panel measures Part 40, Part 1, not Part 1 alone');
    expect(r.volume).toBeUndefined();
  });
});

describe('parts hidden while sketching (0.35.0)', () => {
  const row = (name, hidden) => '<div class="os-list-item' + (hidden ? ' ns-list-item-hidden' : '') + '"><div class="os-list-item-inner">' +
    '<svg><use href="#svg-icon-part"></use></svg><div class="os-list-item-label"><span class="os-list-item-name">' + name +
    '</span></div></div><span class="ns-visibility-icon"></span></div>';
  function studio({ hidden = [], sketch = true, names = ['Part 2', 'Part 3'] } = {}) {
    const { window, doc, gd } = setup(sketch ? '<div class="feature-dialog">Sketch 9 Sketch plane Right plane</div>' : '');
    instant(window);
    // The fixture's own parts list, given two more parts.
    const heading = doc.querySelector('.os-parts-heading-item');
    heading.insertAdjacentHTML('afterend', names.map((n, i) => row(n, hidden.includes(n) || hidden.includes(i))).join(''));
    const partRows = () => Array.from(doc.querySelectorAll('.os-list-item')).filter((x) => gd.isPartRow(x));
    const hiddenRows = () => partRows().filter((x) => x.classList.contains(SEL.hiddenRowClass)).length;
    const eye = doc.querySelector(SEL.partsHeadingEye);
    const retitle = () => eye.setAttribute('data-bs-original-title', hiddenRows() === partRows().length ? SEL.menu.showAllParts : SEL.menu.hideAllParts);
    retitle();
    const presses = [];
    for (const x of partRows()) {
      const own = x.querySelector(SEL.rowEye) || x.appendChild(doc.createElement('span'));
      own.classList.add('ns-visibility-icon');
      own.addEventListener('click', () => {
        presses.push(x.querySelector('.os-list-item-name').textContent.trim());
        x.classList.toggle(SEL.hiddenRowClass);
        retitle();
      });
    }
    // Onshape-like: the heading's eye hides every part while any shows, and shows them all otherwise.
    eye.addEventListener('click', () => {
      const label = eye.getAttribute('data-bs-original-title');
      presses.push(label);
      for (const x of partRows()) x.classList.toggle(SEL.hiddenRowClass, label === SEL.menu.hideAllParts);
      retitle();
    });
    return { doc, gd, presses, hiddenRows, partRows };
  }

  it('hides every part once for the open sketch and shows them again afterwards', async () => {
    const { doc, gd, presses, hiddenRows, partRows } = studio();
    expect(partRows()).toHaveLength(3);
    expect(await gd.hideParts()).toBe(true);
    expect(hiddenRows()).toBe(3);
    // A second shape in the same sketch does not press again.
    expect(await gd.hideParts()).toBe(true);
    expect(presses).toEqual([SEL.menu.hideAllParts]);
    doc.querySelector('.feature-dialog').remove();
    expect(await gd.restoreParts()).toBe(true);
    expect(hiddenRows()).toBe(0);
    expect(presses).toEqual([SEL.menu.hideAllParts, SEL.menu.showAllParts]);
    // Nothing is left to restore.
    expect(await gd.restoreParts()).toBe(null);
  });

  it('tries again in a sketch reopened under the same name', async () => {
    const { doc, gd, presses, hiddenRows } = studio({ hidden: [0], names: ['Part 2', 'Part 2'] });
    // One of two parts named Part 2 was hidden by the user, and nobody could tell later which: nothing is hidden.
    expect(await gd.hideParts()).toBe(false);
    expect(presses).toEqual([]);
    // The sketch is cancelled, the user shows it, and the same sketch is opened again.
    const dialog = doc.querySelector('.feature-dialog');
    dialog.remove();
    expect(await gd.cancelSketch()).toBe(true);
    doc.querySelectorAll('.' + SEL.hiddenRowClass).forEach((r) => r.classList.remove(SEL.hiddenRowClass));
    doc.body.appendChild(dialog);
    expect(await gd.hideParts()).toBe(true);
    expect(hiddenRows()).toBe(3);
    expect(presses).toEqual([SEL.menu.hideAllParts]);
  });

  it('shows the parts again after a hide that did not finish in time (Loopy review)', async () => {
    const { doc, gd, presses, hiddenRows } = studio();
    // A slow page: the first press hides only two of the three parts before the wait runs out.
    let slow = true;
    doc.querySelector(SEL.partsHeadingEye).addEventListener('click', (e) => {
      if (!slow) return;
      slow = false;
      e.stopImmediatePropagation();
      presses.push(SEL.menu.hideAllParts);
      const rows = Array.from(doc.querySelectorAll('.os-list-item')).filter((x) => gd.isPartRow(x));
      rows.slice(0, 2).forEach((r) => r.classList.add(SEL.hiddenRowClass));
    }, { capture: true });
    expect(await gd.hideParts()).toBe(false);
    expect(hiddenRows()).toBe(2);
    doc.querySelector('.feature-dialog').remove();
    // Still recorded as hidden by Ghost Draft: restoring hides the rest, then shows them all.
    expect(await gd.restoreParts()).toBe(true);
    expect(hiddenRows()).toBe(0);
    expect(presses).toEqual([SEL.menu.hideAllParts, SEL.menu.hideAllParts, SEL.menu.showAllParts]);
  }, 20000);

  it('hides only the parts that show, and shows only those again: a view the user chose comes back', async () => {
    const { doc, gd, presses, hiddenRows, partRows } = studio({ hidden: ['Part 2'] });
    const others = partRows().map((x) => x.querySelector('.os-list-item-name').textContent.trim()).filter((n) => n !== 'Part 2');
    expect(await gd.hideParts()).toBe(true);
    expect(hiddenRows()).toBe(3);
    // One press on the heading's eye hides the rest.
    expect(presses).toEqual([SEL.menu.hideAllParts]);
    doc.querySelector('.feature-dialog').remove();
    expect(await gd.restoreParts()).toBe(true);
    // Shown again one by one: the heading's eye would show Part 2 as well.
    expect(presses).toEqual([SEL.menu.hideAllParts, ...others]);
    expect(partRows().filter((x) => x.classList.contains(SEL.hiddenRowClass)).map((x) => x.querySelector('.os-list-item-name').textContent)).toEqual(['Part 2']);
    expect(await gd.restoreParts()).toBe(null);
  });

  it('goes by the heading, not only by the rows in the page (0.67.0)', async () => {
    // Every row in the page is hidden, and the heading still says that some part shows: one further down the list.
    const { doc, gd, presses } = studio({ hidden: ['Part 1', 'Part 2', 'Part 3'] });
    doc.querySelectorAll('.os-list-item').forEach((x) => gd.isPartRow(x) && x.classList.add(SEL.hiddenRowClass));
    const eye = doc.querySelector(SEL.partsHeadingEye);
    eye.setAttribute('data-bs-original-title', SEL.menu.hideAllParts);
    expect(await gd.setAllParts(false)).toBe(true);
    expect(presses).toEqual([SEL.menu.hideAllParts]);
    // Already all hidden: nothing to press.
    expect(await gd.setAllParts(false)).toBe(true);
    expect(presses).toHaveLength(1);
  });

  /** The studio with a "Surfaces (n)" group under the parts. Its rows are only in the page while it is open. */
  function withSurfaces({ hidden = [], open = false, ...rest } = {}) {
    const page = studio(rest);
    const { doc, partRows, presses } = page;
    const names = ['Surface 1', 'Surface 2'];
    partRows().at(-1).insertAdjacentHTML('afterend', '<div class="os-list-item ns-list-item-not-selectable"><div class="node-expander"><svg></svg></div>' +
      '<span class="os-list-item-name">Surfaces (2)</span><span class="ns-visibility-icon"></span></div>');
    const heading = Array.from(doc.querySelectorAll('.' + SEL.notSelectableClass)).find((x) => /Surfaces/.test(x.textContent));
    const icon = heading.querySelector('svg');
    const away = new Set(hidden);
    const titled = () => heading.querySelector(SEL.rowEye).setAttribute('data-bs-original-title', away.size === names.length ? 'Show all surfaces' : SEL.menu.hideAllSurfaces);
    const rows = () => names.map((n) => Array.from(doc.querySelectorAll('.os-list-item')).find((x) => x.textContent === n)).filter(Boolean);
    const show = () => {
      rows().forEach((x) => x.remove());
      if (!icon.classList.contains('expanded')) return;
      heading.insertAdjacentHTML('afterend', names.map((n) => row(n, away.has(n)).replace('icon-part', 'icon-surface')).join(''));
      for (const x of rows()) {
        x.querySelector(SEL.rowEye).addEventListener('click', () => {
          presses.push(x.textContent);
          if (!away.delete(x.textContent)) away.add(x.textContent);
          x.classList.toggle(SEL.hiddenRowClass);
          titled();
        });
      }
    };
    heading.querySelector('.node-expander').addEventListener('click', () => {
      icon.classList.toggle('expanded');
      show();
    });
    if (open) icon.classList.add('expanded');
    show();
    titled();
    return { ...page, away, isOpen: () => icon.classList.contains('expanded') };
  }

  it('hides the surfaces too, and closes their group again (0.79.0)', async () => {
    const { doc, gd, away, presses, hiddenRows, isOpen } = withSurfaces();
    expect(await gd.hideParts()).toBe(true);
    expect(hiddenRows()).toBe(3);
    expect(Array.from(away)).toEqual(['Surface 1', 'Surface 2']);
    expect(await gd.hideParts()).toBe(true);
    expect(presses).toEqual([SEL.menu.hideAllParts, 'Surface 1', 'Surface 2']);
    doc.querySelector('.feature-dialog').remove();
    expect(await gd.restoreParts()).toBe(true);
    expect([hiddenRows(), away.size, isOpen()]).toEqual([0, 0, false]);
    expect(await gd.restoreParts()).toBe(null);
  });

  it('leaves a surface the user hid, and a group the user opened, as they are (0.79.0)', async () => {
    const { doc, gd, away, presses, isOpen } = withSurfaces({ hidden: ['Surface 1'], open: true });
    expect(await gd.hideParts()).toBe(true);
    expect(away.size).toBe(2);
    doc.querySelector('.feature-dialog').remove();
    expect(await gd.restoreParts()).toBe(true);
    expect(Array.from(away)).toEqual(['Surface 1']);
    expect(isOpen()).toBe(true);
    expect(presses.filter((p) => /^Surface/.test(p))).toEqual(['Surface 2', 'Surface 2']);
  });

  it('does not open the group when every surface is hidden already (0.79.0)', async () => {
    const { gd, presses, isOpen } = withSurfaces({ hidden: ['Surface 1', 'Surface 2'] });
    expect(await gd.hideParts()).toBe(true);
    expect(isOpen()).toBe(false);
    expect(presses).toEqual([SEL.menu.hideAllParts]);
  });

  it('only hides parts inside an open sketch', async () => {
    const { gd, presses } = studio({ sketch: false });
    expect(await gd.hideParts()).toBe(false);
    expect(presses).toEqual([]);
  });
});

describe('inputs, sketch text and printing gaps (0.94.0)', () => {
  // The classes and texts of the panel, its list and the dialog as read live; the frame around them is made up.
  function panel({ refuse = false } = {}) {
    const row = (name) => '<div class="os-parameter-list-item"><span class="os-param-label">' + name + '</span><input></div>';
    const all = setup('<div class="configuration-tables-pane"><i class="dropdown-toggle-split"></i><div id="inputs"></div></div>');
    const { doc, window } = all;
    instant(window);
    const seen = { cancelled: 0 };
    doc.querySelector(SEL.configuration.add).addEventListener('click', () => {
      doc.querySelector(SEL.configuration.pane).insertAdjacentHTML('beforeend', '<a class="dropdown-item">Configuration variable</a>');
      doc.querySelector(SEL.configuration.item).addEventListener('click', (e) => {
        e.target.remove();
        doc.body.insertAdjacentHTML('beforeend', '<div class="configuration-setup-dialog">' + SEL.configuration.types.map((t) => '<b>' + t + '</b>').join('') +
          ['Name', 'Minimum', 'Maximum', 'Default'].map(row).join('') +
          '<button class="button-ok' + (refuse ? ' disabled' : '') + '"></button><button class="backbone-cancel"></button></div>');
        const dialog = doc.querySelector(SEL.configuration.dialog);
        dialog.querySelectorAll('b').forEach((b) => b.addEventListener('click', () => { seen.type = b.textContent; }));
        dialog.querySelector('.backbone-cancel').addEventListener('click', () => { seen.cancelled++; dialog.remove(); });
        dialog.querySelector('.button-ok').addEventListener('click', () => {
          seen.values = Array.from(dialog.querySelectorAll('input')).map((i) => i.value);
          doc.getElementById('inputs').insertAdjacentHTML('beforeend', '<p>' + seen.values[0] + ' </p>');
          dialog.remove();
        });
      });
    });
    return Object.assign(all, { seen });
  }

  it('makes an input with its type, limits and default, and takes no name twice', async () => {
    const { gd, seen } = panel();
    expect(await gd.configInput({ name: 'Magnet_d', value: 10, min: 3, max: 20 })).toEqual({ ok: true, name: 'Magnet_d', type: 'Length', value: 10 });
    expect(seen).toMatchObject({ type: 'Length', values: ['Magnet_d', '3 mm', '20 mm', '10 mm'] });
    expect((await gd.configInput({ name: 'Magnet_d', value: 10 })).reason).toMatch(/already/);
    expect(await gd.configInput({ name: 'Team', type: 'Text', value: '33950' })).toMatchObject({ ok: true });
    expect(seen.values).toEqual(['Team', '', '', '33950']);
  });

  it('closes the dialog when Onshape does not take the values', async () => {
    const { gd, doc, seen } = panel({ refuse: true });
    expect(await gd.configInput({ name: 'n', type: 'Integer', value: 4 })).toMatchObject({ ok: false, reason: expect.stringMatching(/does not take/) });
    expect(seen.cancelled).toBe(1);
    expect(doc.querySelector(SEL.configuration.dialog)).toBe(null);
  });

  it('refuses what it cannot make before touching the page', async () => {
    const { gd } = setup();
    const input = async (o) => (await gd.configInput(o)).reason;
    expect(await input({ name: 'a b', value: 1 })).toMatch(/name needs/);
    expect(await input({ name: 'a', type: 'Colour', value: 1 })).toMatch(/type must be/);
    expect(await input({ name: 'a', value: '5' })).toMatch(/a number/);
    expect(await input({ name: 'a', type: 'Text', value: 'x', min: 1 })).toMatch(/Text has none/);
    expect((await gd.sketchText({ text: ' ', height: 5 })).reason).toMatch(/text needs/);
    expect((await gd.sketchText({ text: 'A', height: 0 })).reason).toMatch(/height needs/);
    expect((await gd.sketchText({ text: 'A', height: 5 })).reason).toMatch(/Open a sketch/);
    expect((await gd.boolean({ parts: ['Part 1'], offset: 0.2 })).reason).toMatch(/offset is for Subtract/);
    expect((await gd.boolean({ parts: ['Part 1'], operation: 'Subtract', targets: ['Part 2'], offset: 0 })).reason).toMatch(/offset is for Subtract/);
    expect(gd.variableProblem({ name: 'w', value: 3, measure: { view: 'Top', at: [0, 0] } })).toMatch(/leave value/);
    expect(gd.variableProblem({ name: 'w', measure: { view: 'Top' } })).toMatch(/measure needs/);
    expect(gd.variableProblem({ name: 'w', measure: { view: 'Top', at: [0, 5] } })).toBe(null);
    expect(gd.openDialog()).toBeFalsy();
  });
});
