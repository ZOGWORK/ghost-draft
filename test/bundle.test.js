import { beforeAll, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { cylinderPage } from './fixtures/cylinder-page.js';

let code;
beforeAll(() => {
  execFileSync(process.execPath, ['scripts/bundle.js']);
  code = readFileSync('dist/ghostdraft.inject.js', 'utf8');
});

it('the bundle loads in a page, exposes window.GhostDraft and makes no network calls', () => {
  expect(code).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|document\.cookie/);

  const html = readFileSync('test/fixtures/part-studio.html', 'utf8');
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  const result = dom.window.eval(code);
  expect(result).toMatch(/^Ghost Draft \d+\.\d+\.\d+ loaded$/);
  expect(dom.window.GhostDraft.snapshot().tab).toBe('Agent sandbox');
  // Shortening the source must not lose code: every action is still there
  for (const name of ['readTree', 'projectPicks', 'spherePattern', 'sphereProfile', 'starProfile', 'previewPlan', 'runPlan', 'planStatus', 'planReport', 'stopPlan', 'newSketch', 'rectangle', 'constrain', 'closeSketch', 'extrude', 'feature', 'describeDialog', 'inspectDialog', 'actionInProgress', 'fill', 'editFeature', 'massProperties']) {
    expect(typeof dom.window.GhostDraft[name]).toBe('function');
  }
});

it.each(['SKILL.md', 'designing-parts.md'])('every action skill/%s calls exists in the bundle', (file) => {
  const guide = readFileSync('skill/' + file, 'utf8');
  const dom = new JSDOM(readFileSync('test/fixtures/part-studio.html', 'utf8'), { runScripts: 'outside-only' });
  dom.window.eval(code);
  const called = [...new Set([...guide.matchAll(/\b(?:G|GhostDraft)\.([a-zA-Z]+)\(/g)].map((m) => m[1]))];
  expect(called.length).toBeGreaterThan(10);
  expect(called.filter((name) => typeof dom.window.GhostDraft[name] !== 'function')).toEqual([]);
});

const plan = { items: [
  { name: 'Axle', kind: 'cylinder', plane: 'Top', at: [-120, 60], diameter: 10, depth: 10 },
] };

it('runs a cylinder through the injected bundle, DOM events and independent tree reads', async () => {
  const { window, api, log } = cylinderPage(code);
  try {
    const doc = window.document;
    const query = doc.querySelectorAll.bind(doc);
    let scans = 0;
    doc.querySelectorAll = (selector) => {
      if (selector === '.os-list-item') scans++;
      return query(selector);
    };
    const run = api.runPlan(plan, { runId: 'fixture' });
    expect(() => window.eval(code)).toThrow(/plan is running/);
    const result = await run;
    expect(log.errors).toEqual([]);
    expect(result.ok, JSON.stringify(result)).toBe(true);
    // Before shared tree checkpoints this fixture required 77 full list scans.
    expect(scans).toBeLessThanOrEqual(38);
    expect(result.after.featureCount).toBe(result.before.featureCount + 2);
    expect(result.after.features.slice(-2)).toEqual(['Axle profile', 'Axle']);
    expect(result.after.parts).toEqual(['Part 1', 'Part 2']);
    expect(log.picks.slice(0, 2)).toEqual([['Center point circle', 300, 300], ['Center point circle', 360, 300]]);
    expect(log.picks.at(-1)).toEqual(['Coincident', 300, 300]);
    expect(log.diameter).toBe('10 mm');
    expect(log.depth).toBe('10 mm');
    expect(log.names).toEqual([['Sketch 2', 'Axle profile'], ['Extrude 2', 'Axle']]);
    expect(log.extruded).toEqual(['Axle profile']);
    expect(log.measured).toEqual(['Part 2']);
    expect(api.planReport('fixture').completed[0].measured).toBeCloseTo(785.39816, 5);
  } finally {
    window.close();
  }
});

it.each(['missing', 'duplicate name', 'multiple active'])('blocks %s tabs before any modelling input', async (fault) => {
  const { window, api } = cylinderPage(code);
  try {
    const doc = window.document;
    const tab = api.findTab('Agent sandbox');
    if (fault === 'missing') tab.remove();
    if (fault === 'duplicate name') {
      const copy = tab.cloneNode(true);
      copy.classList.remove('active');
      tab.after(copy);
    }
    if (fault === 'multiple active') api.findTab('Main Assembly').classList.add('active');
    const events = [];
    for (const type of ['pointerdown', 'keydown', 'click']) doc.addEventListener(type, () => events.push(type));
    expect(await api.newSketch('Top')).toMatchObject({ ok: false, tabLost: true, cancelled: false });
    expect(events).toEqual([]);
    expect(api.actionInProgress()).toBeNull();
  } finally {
    window.close();
  }
});

it.each(['extrude', 'circle', 'closeSketch'])('stops during %s without sending input or Cancel to a replacement tab', async (action) => {
  const { window, api, log } = cylinderPage(code);
  try {
    const doc = window.document;
    const tab = api.findTab('Agent sandbox');
    const timer = window.setTimeout;
    let changed = false;
    const events = [];
    for (const type of ['pointerdown', 'keydown', 'click', 'input', 'change', 'mousemove']) {
      doc.addEventListener(type, () => { if (changed) events.push(type); });
    }
    function change() {
      changed = true;
      tab.replaceWith(tab.cloneNode(true));
    }
    window.setTimeout = (fn, ms) => {
      if (!changed && action !== 'closeSketch' && api.actionInProgress() === action && api.openDialog()) change();
      timer(fn, ms);
    };
    doc.addEventListener('pointerdown', () => {
      if (action === 'closeSketch' && api.actionInProgress() === action && !changed) change();
    });
    const result = await api.runPlan(plan);
    expect(changed).toBe(true);
    expect(result).toMatchObject({ ok: false, after: null, failed: { action }, last: { tabLost: true, cancelled: false } });
    expect(events).toEqual([]);
    expect(api.openDialog()).toBeTruthy();
    expect(log.confirms).toEqual(action === 'extrude' ? ['Sketch 2'] : []);
    expect(api.actionInProgress()).toBeNull();
  } finally {
    window.close();
  }
});

it.each([['the same id', 'e1', true], ['another id', 'e2', false]])('goes on in a tab drawn anew only with the same id: %s (0.92.0)', async (_, id, ok) => {
  const { window, api } = cylinderPage(code);
  try {
    const tab = api.findTab('Agent sandbox');
    tab.setAttribute('data-id', 'e1');
    const timer = window.setTimeout;
    let changed = false;
    window.setTimeout = (fn, ms) => {
      if (!changed && api.actionInProgress() === 'newSketch' && api.openDialog()) {
        changed = true;
        const again = tab.cloneNode(true);
        again.setAttribute('data-id', id);
        // Onshape takes the old one away first: for a moment there is none.
        const place = tab.parentNode;
        const next = tab.nextSibling;
        tab.remove();
        timer(() => place.insertBefore(again, next), 150);
      }
      return timer(fn, ms);
    };
    const r = await api.newSketch('Top');
    expect(changed).toBe(true);
    expect(!!r.ok).toBe(ok);
    expect(!!r.tabLost).toBe(!ok);
  } finally {
    window.close();
  }
});

it('does not report an origin-anchored circle as drawn while its sketch stays underdefined', async () => {
  const { window, api } = cylinderPage(code, { anchor: false });
  try {
    expect((await api.newSketch('Top')).ok).toBe(true);
    const drawn = await api.circle({ diameter: 10, at: [-120, 60], anchor: 'origin' });
    expect(drawn.state).toBe('underdefined');
    expect(drawn.ok).toBe(false);
  } finally {
    window.close();
  }
});

it('closes the sketch a failed plan opened', async () => {
  const { window, api } = cylinderPage(code, { anchor: false });
  try {
    const result = await api.runPlan(plan, { runId: 'cancel-own' });
    expect(result).toMatchObject({ ok: false, cancelled: true });
    expect(api.openDialog()).toBeFalsy();
  } finally {
    window.close();
  }
});

it.each([
  [{ anchor: false }, [], 'circle'],
  [{ depthReset: true }, ['Sketch 2'], 'extrude'],
  [{ volume: '800' }, ['Sketch 2', 'Extrude 2'], 'massProperties'],
])('stops the injected plan at the right commit boundary for %j', async (options, commits, action) => {
  const { window, api, log } = cylinderPage(code, options);
  try {
    const result = await api.runPlan(plan, { runId: 'failed' });
    expect(log.errors).toEqual([]);
    expect(result.ok).toBe(false);
    expect(result.failed.action, JSON.stringify(result)).toBe(action);
    expect(result.completed).toEqual([]);
    expect((await api.runPlan(plan, { runId: 'failed' })).reason).toMatch(/Duplicate/);
    expect(log.confirms).toEqual(commits);
  } finally {
    window.close();
  }
});

it.each([
  ['ignored pick', 'sole selected row'],
  ['extra selected row', 'sole selected row'],
  ['changed target', 'changed during measurement'],
  ['duplicate readings', 'Multiple volumes'],
  ['stuck panel', 'Could not close'],
  ['missing panel', 'did not open'],
])('rejects a plausible mass reading with %s and never repeats the pick', async (fault, reason) => {
  const { window, api, log } = cylinderPage(code);
  const doc = window.document;
  const trigger = doc.querySelector('[data-bs-original-title="Display mass and section properties"]');
  let opens = 0;
  let picks = 0;
  try {
    doc.addEventListener('click', (e) => {
      const row = e.target.closest('.os-list-item');
      if (row?.querySelector('.os-list-item-name')?.textContent !== 'Part 2') return;
      picks++;
      if (fault === 'ignored pick') row.classList.remove('selected');
      if (fault === 'extra selected row') row.previousElementSibling.classList.add('selected');
    });
    if (fault === 'missing panel') trigger.onclick = null;
    trigger.addEventListener('click', () => {
      opens++;
      const panel = doc.querySelector('.mass-property-dialog');
      if (fault === 'changed target') {
        const row = doc.querySelector('.os-list-item.selected');
        row.classList.remove('selected');
        row.previousElementSibling.classList.add('selected');
      }
      if (fault === 'duplicate readings') panel.append(panel.querySelector('input').cloneNode());
      if (fault === 'stuck panel') panel.querySelector('button').onclick = null;
    });
    const result = await api.runPlan(plan);
    expect(log.errors).toEqual([]);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain(reason);
    expect(result.failed.action).toBe('massProperties');
    expect(result.completed).toEqual([]);
    expect(result.last.volume).toBeUndefined();
    expect(picks).toBe(1);
    expect(opens).toBe(reason === 'sole selected row' ? 0 : 1);
  } finally {
    window.close();
  }
});

it('retries an empty reading once with a fresh panel and the same selected part', async () => {
  const { window, api, log } = cylinderPage(code);
  const doc = window.document;
  let opens = 0;
  try {
    doc.querySelector('[data-bs-original-title="Display mass and section properties"]').addEventListener('click', () => {
      if (++opens === 1) doc.querySelector('.mass-property-dialog input').remove();
    });
    const result = await api.runPlan(plan);
    expect(log.errors).toEqual([]);
    expect(result.ok, result.reason).toBe(true);
    expect(log.measured).toEqual(['Part 2']);
    expect(opens).toBe(2);
    expect(doc.querySelector('.mass-property-dialog')).toBeNull();
  } finally {
    window.close();
  }
});

it('refuses an old panel that cannot close and never treats a feature as a part', async () => {
  const { window, api, log } = cylinderPage(code);
  try {
    const doc = window.document;
    doc.body.insertAdjacentHTML('beforeend', '<div class="mass-property-dialog">' +
      '<button class="ns-dialog-button-cancel"></button><input data-automation-tooltip-text="Volume: 785.39816 mm3"></div>');
    const stale = await api.massProperties('Part 1');
    expect(stale.ok).toBe(false);
    expect(stale.reason).toContain('Could not close');
    doc.querySelector('.mass-property-dialog').remove();
    const wrong = await api.massProperties('Sketch 1');
    expect(wrong.ok).toBe(false);
    expect(wrong.reason).toContain('not a rendered part');
    expect(log.measured).toEqual([]);
    expect(doc.querySelector('.os-list-item.selected')).toBeNull();
  } finally {
    window.close();
  }
});

it.each([
  ['missed sketch', 'requested sketch'],
  ['changed operation', 'operation did not stay New'],
  ['ambiguous operation', 'operation did not stay New'],
  ['changed profile', 'requested extrusion profile'],
  ['added profile', 'requested extrusion profile'],
  ['missing profile', 'requested extrusion profile'],
])('prevents extrusion on %s despite an otherwise correct part and volume', async (fault, reason) => {
  const { window, api, log } = cylinderPage(code);
  const doc = window.document;
  try {
    doc.addEventListener('click', (event) => {
      const row = event.target.closest('.os-list-item');
      if (fault === 'missed sketch' && row?.querySelector('.os-list-item-name')?.textContent === 'Axle profile') {
        row.classList.remove('selected');
      }
    });
    doc.addEventListener('change', (event) => {
      if (!event.target.matches('.os-param-number')) return;
      const [newOption, addOption] = doc.querySelectorAll('.option');
      const profile = doc.querySelector('.os-param-selection-list-entry');
      if (fault === 'changed operation') newOption.classList.remove('os-active');
      if (fault.includes('operation')) addOption.classList.add('os-active');
      if (fault === 'changed profile') profile.textContent = 'Faces of Axle profile 2';
      if (fault === 'added profile') profile.after(profile.cloneNode(true));
      if (fault === 'missing profile') profile.remove();
    });
    const result = await api.runPlan(plan);
    expect(log.errors).toEqual([]);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain(reason);
    expect(log.confirms).toEqual(['Sketch 2']);
    expect(result.after.parts).toEqual(['Part 1']);
    expect(api.openDialog()).toBeFalsy();
    if (fault === 'missed sketch') expect(log.extruded).toBeUndefined();
    else {
      expect(result.last.cancelled).toBe(true);
      const evidence = api.planReport().last.diagnostics;
      expect(evidence.choices[0].options).toEqual(['New', 'Add']);
      if (fault === 'changed operation') expect(evidence.choices[0].active).toEqual(['Add']);
      if (fault === 'changed profile') expect(evidence.fields[0].value).toEqual(['Faces of Axle profile 2']);
    }
  } finally {
    window.close();
  }
});

it('refuses a scoped Remove if the scope changes after picking', async () => {
  const { window, api, log } = cylinderPage(code);
  const doc = window.document;
  try {
    doc.addEventListener('click', (event) => {
      if (!event.target.getAttribute('data-bs-original-title')?.startsWith('Extrude (')) return;
      const dialog = doc.querySelector('.feature-dialog');
      dialog.querySelector('.option').textContent = 'Remove';
      dialog.insertAdjacentHTML('beforeend', '<div class="os-parameter-list-item">' +
        '<label class="os-param-query-list-label">Merge scope</label>' +
        '<div class="os-param-selection-list os-param-query-list-focus">' +
        '<span class="os-param-selection-list-entry">Part 1</span></div></div>');
    });
    const timer = window.setTimeout;
    window.setTimeout = (fn, ms) => {
      if (ms === 1200) doc.querySelector('.os-param-query-list-focus span').textContent = 'Part 2';
      timer(fn, ms);
    };
    const result = await api.extrude({ sketch: 'Sketch 1', depth: 10, operation: 'Remove', scope: 'Part 1' });
    expect(log.errors).toEqual([]);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('merge scope changed');
    expect(log.confirms).toEqual([]);
    expect(api.openDialog()).toBeFalsy();
  } finally {
    window.close();
  }
});

it('prevents reinjection and a second dispatch during an independent action', async () => {
  const { window, api, log } = cylinderPage(code);
  try {
    const first = api.newSketch('Top');
    expect(api.actionInProgress()).toBe('newSketch');
    expect(() => window.eval(code)).toThrow(/action is running/);
    expect(window.GhostDraft).toBe(api);
    const overlap = await api.extrude({ sketch: 'Sketch 1', depth: 5 });
    expect(overlap.busy).toBe(true);
    expect((await first).ok).toBe(true);
    expect(api.actionInProgress()).toBeNull();
    expect((await api.feature('Extrude')).dialogBlocked).toBe(true);
    expect(log.extruded).toBeUndefined();
    expect(log.confirms).toEqual([]);
    expect(log.errors).toEqual([]);
    expect(await api.sketchState()).toBe('underdefined');
  } finally {
    window.close();
  }
});

// Synthetic Revolve responses. The bundle still performs all selections and tree reads.
function revolvePage(fault) {
  const page = cylinderPage(code);
  const { window, log } = page;
  const doc = window.document;
  const one = (s) => doc.querySelector(s);
  const tool = one('[data-bs-original-title^="Revolve"]');
  const canvas = one('canvas');
  if (fault === 'missed sketch') {
    doc.addEventListener('click', (e) => e.target.closest('.os-list-item')?.classList.remove('selected'));
  }
  tool.onclick = () => {
    log.revolveOpened = true;
    doc.body.insertAdjacentHTML('beforeend', '<div class="feature-dialog">' +
      '<div class="os-param-tabs"><div class="option">New</div><div class="option os-active">Add</div></div>' +
      '<div class="os-parameter-list-item"><label class="os-param-query-list-label">Revolve axis</label>' +
      '<div class="os-param-selection-list"></div></div>' +
      '<button class="ns-dialog-button-ok"></button><button class="ns-dialog-button-cancel"></button></div>');
    const list = one('.os-param-selection-list');
    list.onclick = () => { if (fault !== 'focus') list.classList.add('os-param-query-list-focus'); };
    one('.option').onclick = () => {
      one('.os-active').classList.remove('os-active');
      one('.option').classList.add('os-active');
    };
    one('.ns-dialog-button-cancel').onclick = () => one('.feature-dialog').remove();
    one('.ns-dialog-button-ok').onclick = () => {
      log.confirms.push('Revolve');
      one('.feature-dialog').remove();
      one('.ns-rollbackbar-holder').insertAdjacentHTML('beforebegin',
        '<div class="os-list-item ns-user-feature"><span class="os-list-item-name">Revolve 1</span></div>');
      one('.features-title').textContent = 'Features (8)';
      if (fault !== 'no new part') {
        one('.os-parts-heading-item .os-list-item-name').textContent = 'Parts (2)';
        one('.os-parts-heading-item').insertAdjacentHTML('afterend',
          '<div class="os-list-item"><span class="os-list-item-name">Part 2</span></div>');
      }
    };
    canvas.addEventListener('click', () => {
      if (fault === 'missed axis') return;
      const entry = doc.createElement('div');
      entry.className = 'os-param-selection-list-entry';
      entry.textContent = fault === 'wrong axis' ? 'Other line' : 'Line of Sketch 1';
      list.append(entry);
      if (fault === 'two axes') list.append(entry.cloneNode(true));
      if (fault === 'reset operation') one('.os-active').classList.remove('os-active');
      if (fault === 'reset axis') {
        const original = window.setTimeout;
        window.setTimeout = (fn, ms) => {
          if (ms === 400) entry.textContent = 'Other line';
          original(fn, ms);
        };
      }
    });
  };
  return page;
}

const revolveInput = { sketch: 'Sketch 1', axisAt: [0, -50], axisLabel: 'Line of Sketch 1', operation: 'New' };

it('projects a sphere axis pick and checks the new revolve feature and part count', async () => {
  const { api, log, window } = revolvePage();
  try {
    const blank = api.sphereProfile({ radius: 25 });
    const { picks } = api.projectPicks({ viewport: [800, 400], references: [
      { mm: [0, 0], px: [0, 0] }, { mm: [25, 0], px: [100, 0] }, { mm: [0, 25], px: [0, -100] },
    ], targets: [blank.axis.pick] });
    const result = await api.revolve({ ...revolveInput, axisAt: picks[0] });
    expect(log.errors).toEqual([]);
    expect(result).toMatchObject({ ok: true, made: ['Revolve 1'], axisPicked: ['Line of Sketch 1'],
      partsBefore: 1, partsAfter: 2 });
    expect(log.picks).toEqual([['Revolve', 420, 190]]);
    expect(log.confirms).toEqual(['Revolve']);
  } finally {
    window.close();
  }
});

it.each(['missed sketch', 'focus', 'missed axis', 'wrong axis', 'two axes', 'reset operation', 'reset axis'])(
  'does not confirm a revolve on %s', async (fault) => {
    const { api, log, window } = revolvePage(fault);
    try {
      const result = await api.revolve(revolveInput);
      expect(log.errors).toEqual([]);
      expect(result.ok).toBe(false);
      expect(log.confirms).toEqual([]);
      expect(api.openDialog()).toBeFalsy();
      if (fault === 'missed sketch') expect(log.revolveOpened).toBeUndefined();
      else expect(result.cancelled).toBe(true);
    } finally {
      window.close();
    }
  });

it('does not report success when a New revolve commits without an extra part', async () => {
  const { api, log, window } = revolvePage('no new part');
  try {
    const result = await api.revolve(revolveInput);
    expect(result).toMatchObject({ ok: false, made: ['Revolve 1'], partsBefore: 1, partsAfter: 1,
      reason: 'The part count went from 1 to 1, not as this operation should' });
    expect(log.confirms).toEqual(['Revolve']);
  } finally {
    window.close();
  }
});

it('rejects unsupported revolve options and malformed picks before any input', async () => {
  const { api, log, window } = revolvePage();
  try {
    for (const patch of [{ operation: 'Remove' }, { axisLabel: '' }, { axisAt: [NaN, 0] }]) {
      expect((await api.revolve({ ...revolveInput, ...patch })).ok).toBe(false);
    }
    expect(log.revolveOpened).toBeUndefined();
    expect(window.document.querySelector('.selected')).toBeNull();
  } finally {
    window.close();
  }
});

it('preserves the original revolve call when no operation or axis label was supplied', async () => {
  const { api, log, window } = revolvePage('no new part');
  try {
    const result = await api.revolve({ sketch: 'Sketch 1', axisAt: [10, 20] });
    expect(result).toMatchObject({ ok: true, made: ['Revolve 1'], axisPicked: ['Line of Sketch 1'] });
    expect(log.picks).toEqual([['Revolve', 430, 260]]);
    expect(log.errors).toEqual([]);
  } finally {
    window.close();
  }
});

it('compares staged sphere measurements inside the injected script without Node dependencies', () => {
  const { window } = new JSDOM('', { runScripts: 'outside-only' });
  try {
    window.eval(code);
    const result = window.GhostDraft.spherePattern({
      radius: 25, count: 8, depth: 1, ringOuter: 6, ringInner: 5, starOuter: 4, starInner: 2,
      observed: { blank: '65449.85 mm3', afterSeed: '65415.21 mm3', remaining: '65172.71 mm3' },
    });
    expect(result.comparison).toMatchObject({ complete: true, matches: true });
  } finally {
    window.close();
  }
});
