import { it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const createPlans = require('../src/plans');
const SEL = require('../src/selectors');
const block = { kind: 'block', name: 'Plate', plane: 'Top', at: [-220, 100], width: 30, height: 20, depth: 5 };
const tube = { kind: 'tube', name: 'Hub', plane: 'Front', at: [-170, 80], diameter: 20, bore: 10, depth: 10 };
const plan = { items: [block] };

function setup() {
  const rows = [];
  const parts = [];
  const make = (name) => {
    rows.push({ name, kind: 'user', states: [] });
    return { ok: true, made: [name], state: 'defined' };
  };
  const draw = () => ({ ok: true, state: 'defined' });
  const api = {
    activeTab: () => 'Agent sandbox', tabs: () => [{ name: 'Agent sandbox' }],
    openDialog: () => null, snapshot: () => ({ parts: parts.slice() }),
    features: () => rows.slice(), featuresComplete: () => true,
    parts: () => parts.slice(), partCount: () => parts.length,
    newSketch: vi.fn(draw), sketchState: () => 'defined', rectangle: vi.fn(draw), circle: vi.fn(draw),
    closeSketch: vi.fn(() => make('Sketch ' + rows.length)),
    renameFeature: vi.fn((from, to) => {
      rows.find((r) => r.name === from).name = to;
      return { ok: true };
    }),
    extrude: vi.fn(({ operation }) => {
      if (operation === 'New') parts.push('Part ' + (parts.length + 1));
      return make('Extrude ' + rows.length);
    }),
    massProperties: vi.fn(() => ({ ok: true, volume: '3,000.000 mm\u00b3' })),
  };
  return Object.assign(api, createPlans(api, SEL));
}

it('previews without a document and validates later items before the first edit', async () => {
  const api = setup();
  expect(createPlans({}, SEL).previewPlan(plan).steps[0].volume).toBe(3000);
  for (const bad of [{ ...tube, bore: 20 }, { ...tube, at: [NaN, 2] }, { ...tube, name: 'Plate profile' },
    { ...tube, depth: -1 }, { ...tube, kind: 'editFeature' }, { ...tube, extra: true }]) {
    expect((await api.runPlan({ items: [block, bad] })).ok).toBe(false);
  }
  expect(api.newSketch).not.toHaveBeenCalled();
});

it('runs four named solids in one request with independent volume checks', async () => {
  const api = setup();
  const items = [1, 2, 3, 4].map((n) => ({ ...block, name: 'Plate ' + n }));
  const result = await api.runPlan({ items });
  expect(result.ok).toBe(true);
  expect(result.trace).toHaveLength(28);
  expect(result.completed[3]).toMatchObject({ part: 'Part 4', measured: 3000 });
  expect(api.features().map((r) => r.name)).toEqual(items.flatMap((i) => [i.name + ' profile', i.name]));
});

it('checks both tube volumes and scopes the cut to the new part', async () => {
  const api = setup();
  api.massProperties.mockReturnValueOnce({ ok: true, volume: '3141.59 mm3' })
    .mockReturnValueOnce({ ok: true, volume: '2356.19 mm3' });
  const result = await api.runPlan({ items: [tube] });
  expect(result.ok).toBe(true);
  expect(api.extrude).toHaveBeenLastCalledWith({ sketch: 'Hub bore profile', operation: 'Remove', scope: 'Part 1', depth: 10 });
});

it.each([
  ['activeTab', 'Another tab'], ['featuresComplete', false], ['openDialog', {}],
  ['partCount', null], ['parts', ['Plate']], ['tabs', [{ name: 'Agent sandbox' }, { name: 'Agent sandbox' }]],
])('rejects unsafe preflight for %s', async (key, value) => {
  const api = setup();
  api[key] = () => value;
  if (key === 'parts') api.partCount = () => 1;
  expect((await api.runPlan(plan)).ok).toBe(false);
  expect(api.newSketch).not.toHaveBeenCalled();
});

it('does not commit an underdefined sketch or advance on a tab change', async () => {
  const api = setup();
  api.sketchState = () => 'underdefined';
  expect((await api.runPlan(plan)).reason).toMatch(/fully defined/);
  expect(api.closeSketch).not.toHaveBeenCalled();
  api.newSketch.mockImplementation(() => {
    api.activeTab = () => 'Other';
    return { ok: true };
  });
  expect((await api.runPlan(plan)).after).toBeNull();
  expect(api.rectangle).toHaveBeenCalledTimes(1);
});

it.each(['3 cm3', '30 mm3', '3000', '3,00 mm3', '3000 mm3 extra'])('stops on wrong volume %s', async (volume) => {
  const api = setup();
  api.massProperties.mockReturnValue({ ok: true, volume });
  const result = await api.runPlan({ items: [block, tube] });
  expect(result.ok).toBe(false);
  expect(result.last.volume).toBe(volume);
  expect(api.newSketch).toHaveBeenCalledTimes(1);
});

it('preserves diagnostics on exceptions and releases the lock', async () => {
  const api = setup();
  api.newSketch.mockRejectedValueOnce(new Error('No view'));
  expect(await api.runPlan(plan)).toMatchObject({ ok: false, reason: 'No view', failed: { action: 'newSketch' } });
  expect((await api.runPlan(plan)).ok).toBe(true);
});

it('refuses overlapping runs and stops at an action boundary', async () => {
  const api = setup();
  const first = api.runPlan(plan);
  expect(api.planStatus().running).toBe(true);
  api.stopPlan();
  expect((await api.runPlan(plan)).reason).toMatch(/already running/);
  expect((await first).reason).toMatch(/Stop requested/);
  expect(api.rectangle).not.toHaveBeenCalled();
  expect(api.planStatus().running).toBe(false);
});
