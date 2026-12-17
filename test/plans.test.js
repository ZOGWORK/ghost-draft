import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const createPlans = require('../src/plans');
const SEL = require('../src/selectors');
const block = { kind: 'block', name: 'Plate', plane: 'Top', at: [-220, 100], width: 30, height: 20, depth: 5 };
const tube = { kind: 'tube', name: 'Hub', plane: 'Front', at: [-170, 80], diameter: 20, bore: 10, depth: 10 };
const plan = { items: [block] };

function setup() {
  const tabNode = {};
  const rows = [];
  const parts = [];
  const make = (name) => {
    rows.push({ name, kind: 'user', states: [] });
    return { ok: true, made: [name], state: 'defined' };
  };
  const draw = () => ({ ok: true, state: 'defined' });
  const api = {
    activeTab: () => 'Agent sandbox', findTab: () => tabNode,
    tabs: () => [{ name: api.activeTab(), active: true }],
    openDialog: () => null, snapshot: () => ({ parts: parts.slice() }),
    features: () => rows.slice(), featuresComplete: () => true,
    parts: () => parts.slice(), partCount: () => parts.length,
    readTree: vi.fn(() => ({
      features: api.features(), parts: api.parts(), complete: api.featuresComplete(), partCount: api.partCount(),
    })),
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

it('refreshes the tree once at each plan checkpoint', async () => {
  const api = setup();
  expect((await api.runPlan(plan)).ok).toBe(true);
  expect(api.readTree).toHaveBeenCalledTimes(6);
});

it.each(['error', 'parts', 'extra row'])('rejects drift during measurement involving %s', async (change) => {
  const api = setup();
  api.massProperties.mockImplementation(() => {
    if (change === 'error') api.features()[0].error = true;
    if (change === 'parts') {
      api.parts = () => [];
      api.partCount = () => 0;
    }
    if (change === 'extra row') {
      const rows = api.features();
      api.features = () => [...rows, { name: 'Unexpected' }];
    }
    return { ok: true, volume: '3000 mm3' };
  });
  expect(await api.runPlan({ items: [block, tube] })).toMatchObject({ ok: false, completed: [] });
  expect(api.newSketch).toHaveBeenCalledTimes(1);
});

it('rechecks previous steps when a later feature regenerates the tree', async () => {
  const api = setup();
  api.massProperties.mockReturnValueOnce({ ok: true, volume: '3000 mm3' }).mockImplementation(() => {
    api.features()[0].warning = true;
    return { ok: true, volume: '3000 mm3' };
  });
  const result = await api.runPlan({ items: [block, { ...block, name: 'Second' }] });
  expect(result.ok).toBe(false);
  expect(result.reason).toContain('Plate profile');
  expect(result.completed).toHaveLength(1);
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

it('does not trust a same-named tab substituted between actions', async () => {
  const api = setup();
  api.sketchState = () => {
    api.findTab = () => ({});
    return 'defined';
  };
  expect(await api.runPlan(plan)).toMatchObject({ ok: false, after: null, reason: 'Wrong or ambiguous tab' });
  expect(api.closeSketch).not.toHaveBeenCalled();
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

it('closes the sketch it opened when a step fails, but never a dialog that was open before', async () => {
  const api = setup();
  let open = null;
  api.openDialog = () => open;
  api.cancelDialog = vi.fn(async () => { open = null; });
  api.newSketch.mockImplementation(() => { open = {}; return { ok: true }; });
  api.sketchState = () => 'underdefined';
  const result = await api.runPlan(plan);
  expect(result).toMatchObject({ ok: false, cancelled: true });
  expect(api.cancelDialog).toHaveBeenCalledTimes(1);

  open = {};
  const blocked = await api.runPlan(plan);
  expect(blocked).toMatchObject({ ok: false, cancelled: false });
  expect(api.cancelDialog).toHaveBeenCalledTimes(1);
});

it('stops when a small bore removed nothing, though the part is within its own tolerance', async () => {
  const api = setup();
  const thin = { ...tube, diameter: 20, bore: 0.15, depth: 10 };
  api.massProperties.mockReturnValue({ ok: true, volume: '3,141.593 mm3' });
  const result = await api.runPlan({ items: [thin] });
  expect(result.ok).toBe(false);
  expect(result.reason).toMatch(/removed/);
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

describe('plan result recovery', () => {
  it('keeps the live report separate from editable caller data and blocks duplicate dispatch', async () => {
    const api = setup();
    const opts = { runId: 'hub-01' };
    const pending = api.runPlan(plan, opts);
    const active = api.planReport(opts.runId);
    expect(active).toMatchObject({ status: 'running', total: 1, current: { action: 'newSketch' } });
    active.current.action = 'tampered';
    active.trace.push({});
    expect(api.planReport().current.action).toBe('newSketch');
    expect((await api.runPlan(plan, opts)).reason).toMatch(/Duplicate/);
    const result = await pending;
    expect(result.status).toBe('completed');
    expect(result.trace).toHaveLength(7);
    result.completed.length = 0;
    expect(api.planReport(opts.runId).completed).toHaveLength(1);
    expect((await api.runPlan({ items: [tube] }, opts)).reason).toMatch(/Duplicate/);
    expect(api.newSketch).toHaveBeenCalledTimes(1);
  });

  it('retains partial success and the original error when final read-back breaks', async () => {
    const api = setup();
    api.newSketch.mockImplementationOnce(() => ({ ok: true })).mockImplementationOnce(() => {
      api.snapshot = () => { throw new Error('Reader unavailable'); };
      throw new Error('Sketch interrupted');
    });
    const opts = { runId: 'partial' };
    await api.runPlan({ items: [block, tube] }, opts);
    expect(api.planReport('partial')).toMatchObject({
      status: 'stopped', completed: [{ name: 'Plate' }], failed: { action: 'newSketch', name: 'Hub' },
      after: null, reason: 'Sketch interrupted', readError: 'Reader unavailable',
    });
    expect((await api.runPlan(plan, opts)).reason).toMatch(/Duplicate/);
    expect(api.extrude).toHaveBeenCalledTimes(1);
    expect(api.planStatus().running).toBe(false);
  });

  it('evicts old reports without permitting replay and avoids auto ID collisions', async () => {
    const api = setup();
    api.openDialog = () => ({});
    await api.runPlan(plan, { runId: 'auto-1' });
    for (let i = 0; i < 5; i++) await api.runPlan(plan);
    expect(api.planReport('auto-1').status).toBe('expired');
    expect(api.planReport('auto-2').status).toBe('stopped');
    expect(api.planReport().runId).toBe('auto-6');
    expect((await api.runPlan(plan, { runId: 'auto-1' })).reason).toMatch(/Duplicate/);
    expect(api.planReport('never').status).toBe('unknown');
  });

  it('refuses malformed options before starting a report or touching the page', async () => {
    const api = setup();
    for (const options of [null, 'job', { runId: '' }, { runId: 1 }, { runID: 'typo' }]) {
      expect((await api.runPlan(plan, options)).ok).toBe(false);
    }
    expect(api.planReport().status).toBe('unknown');
    expect(api.newSketch).not.toHaveBeenCalled();
  });
});
