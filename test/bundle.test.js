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
  for (const name of ['projectPicks', 'spherePattern', 'sphereProfile', 'previewPlan', 'runPlan', 'planStatus', 'planReport', 'stopPlan', 'newSketch', 'rectangle', 'constrain', 'closeSketch', 'extrude', 'feature', 'describeDialog', 'fill', 'editFeature', 'massProperties']) {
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
