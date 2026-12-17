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
  for (const name of ['projectPicks', 'spherePattern', 'sphereProfile', 'previewPlan', 'runPlan', 'planStatus', 'planReport', 'stopPlan', 'newSketch', 'rectangle', 'constrain', 'closeSketch', 'extrude', 'feature', 'describeDialog', 'inspectDialog', 'actionInProgress', 'fill', 'editFeature', 'massProperties']) {
    expect(typeof dom.window.GhostDraft[name]).toBe('function');
  }
});

const plan = { items: [
  { name: 'Axle', kind: 'cylinder', plane: 'Top', at: [-120, 60], diameter: 10, depth: 10 },
] };

it('runs a cylinder through the injected bundle, DOM events and independent tree reads', async () => {
  const { window, api, log } = cylinderPage(code);
  try {
    const run = api.runPlan(plan, { runId: 'fixture' });
    expect(() => window.eval(code)).toThrow(/plan is running/);
    const result = await run;
    expect(log.errors).toEqual([]);
    expect(result.ok, JSON.stringify(result)).toBe(true);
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
