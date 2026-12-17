/* exported createPlans */
function createPlans(api, SEL) {
  'use strict';

  let running = false;
  let stopping = false;
  let current = null;
  const positive = (n) => Number.isFinite(n) && n > 0;
  const point = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
  function check(ok, reason) {
    if (!ok) throw new Error(reason);
  }

  // Compile every item before touching the page. Only allow new solids and a bore in our own cylinder.
  function compile({ tab = 'Agent sandbox', items, ...extra }) {
    check(!Object.keys(extra).length, 'Unknown plan field');
    check(typeof tab === 'string' && tab.trim(), 'Expected a tab name');
    check(Array.isArray(items) && items.length && items.length <= 50, 'Expected 1-50 items');
    const names = new Set();
    const steps = [];
    for (const item of items) {
      const { name, kind, plane, at, depth, width, height, diameter, bore } = item;
      check(typeof name === 'string' && name && name === name.trim() && !/\s\s|[\r\n\t]/.test(name), 'Invalid name');
      check(['block', 'cylinder', 'tube'].includes(kind), 'Unknown solid ' + kind);
      const block = kind === 'block';
      const keys = ['name', 'kind', 'plane', 'at', 'depth'].concat(block ? ['width', 'height'] :
        kind === 'tube' ? ['diameter', 'bore'] : ['diameter']);
      check(Object.keys(item).every((k) => keys.includes(k)), 'Unknown field on ' + name);
      check(SEL.planes.includes(plane) && point(at), 'Expected plane and viewport point for ' + name);
      check(positive(depth) && (block ? positive(width) && positive(height) : positive(diameter)), 'Invalid sizes for ' + name);
      const area = block ? width * height : Math.PI * (diameter / 2) ** 2;
      steps.push({ name, plane, at: at.slice(), depth, shape: block ? { width, height } : { diameter }, volume: area * depth });
      if (kind === 'tube') {
        check(positive(bore) && bore < diameter, 'Bore must be smaller than outside diameter');
        steps.push({ name: name + ' bore', plane, at: at.slice(), depth, shape: { diameter: bore },
          cut: true, volume: (area - Math.PI * (bore / 2) ** 2) * depth });
      }
    }
    for (const step of steps) {
      check(positive(step.volume), 'Invalid calculated volume');
      step.profile = step.name + ' profile';
      for (const name of [step.name, step.profile]) {
        check(!names.has(name), 'Duplicate name ' + name);
        names.add(name);
      }
    }
    return { tab, steps };
  }

  function previewPlan(plan) {
    try {
      return { ok: true, ...compile(plan) };
    } catch (e) {
      return { ok: false, reason: e.message };
    }
  }

  function planStatus() {
    return { running, stopping, current: current && { ...current } };
  }

  function stopPlan() {
    stopping = running;
    return planStatus();
  }

  async function runPlan(plan) {
    if (running) return { ok: false, reason: 'A plan is already running' };
    const preview = previewPlan(plan);
    if (!preview.ok) return preview;
    running = true;
    const { tab, steps } = preview;
    const completed = [];
    const trace = [];
    let before;
    let part;
    let last;

    function guard() {
      check(!stopping, 'Stop requested');
      check(api.activeTab() === tab && api.tabs().filter((t) => t.name === tab).length === 1, 'Wrong or ambiguous tab');
    }

    function tree() {
      guard();
      const rows = api.features();
      const parts = api.parts();
      check(api.featuresComplete() && api.partCount() === parts.length, 'Incomplete tree or part list');
      const names = rows.map((r) => r.name).concat(parts);
      check(new Set(names).size === names.length, 'Ambiguous tree names');
      return { rows, parts, names };
    }

    function healthy(name) {
      const f = tree().rows.find((r) => r.name === name && r.kind === 'user');
      check(f && !f.error && !f.warning && !f.suppressed && !f.states.includes('underdefined'), 'Missing or unhealthy feature ' + name);
    }

    async function call(action, ...args) {
      guard();
      current.action = action;
      const start = Date.now();
      last = null;
      try {
        last = await api[action](...args);
        check(last && last.ok === true, last && last.reason || action + ' failed');
        guard();
        return last;
      } finally {
        trace.push({ ...current, ms: Date.now() - start, ok: !!last && last.ok === true });
      }
    }

    async function nameNew(result, name, previous) {
      check(result.made && result.made.length === 1, 'Expected one new feature');
      const from = result.made[0];
      const after = tree();
      check(!previous.names.includes(from) && after.rows.length === previous.rows.length + 1 &&
        previous.rows.every((r) => after.rows.some((a) => a.name === r.name)), 'Unexpected tree change');
      healthy(from);
      if (from !== name) {
        check(!after.names.includes(name), 'Name already exists ' + name);
        await call('renameFeature', from, name);
        healthy(name);
      }
    }

    try {
      guard();
      check(!api.openDialog(), 'Close the existing dialog first');
      before = api.snapshot();
      const initial = tree();
      for (const s of steps) {
        check(!initial.names.includes(s.name) && !initial.names.includes(s.profile), 'Name already exists for ' + s.name);
      }
      for (const s of steps) {
        current = { name: s.name, action: 'preflight' };
        const prior = tree();
        check(!api.openDialog() && !prior.names.includes(s.profile) && !prior.names.includes(s.name), 'Unexpected dialog or name conflict');
        if (s.cut) check(prior.parts.includes(part), 'Bore target disappeared');
        await call('newSketch', s.plane);
        const drawn = await call(s.shape.width ? 'rectangle' : 'circle', { ...s.shape, at: s.at, anchor: 'origin' });
        check(drawn.state === 'defined' && await api.sketchState() === 'defined', 'Sketch is not fully defined');
        const closed = await call('closeSketch');
        check(closed.state === 'defined', 'Closed sketch is not fully defined');
        await nameNew(closed, s.profile, prior);
        const base = tree();
        const params = { sketch: s.profile, depth: s.depth, operation: SEL.operations.newSolid };
        if (s.cut) Object.assign(params, { operation: SEL.operations.remove, scope: part });
        const solid = await call('extrude', params);
        await nameNew(solid, s.name, base);
        const after = tree();
        const added = after.parts.filter((p) => !base.parts.includes(p));
        check(added.length === (s.cut ? 0 : 1) && base.parts.every((p) => after.parts.includes(p)), 'Unexpected part change');
        if (!s.cut) part = added[0];
        const mass = await call('massProperties', part);
        const match = SEL.volumeMm3.exec(mass.volume);
        check(match, 'Expected an unambiguous volume in cubic millimeters');
        const measured = Number(match[1].replace(/,/g, ''));
        check(measured > 0 && Math.abs(measured - s.volume) <= s.volume * 0.0001,
          'Volume mismatch for ' + part + ', expected ' + s.volume + ', saw ' + measured);
        healthy(s.profile);
        healthy(s.name);
        completed.push({ name: s.name, profile: s.profile, part, expected: s.volume, measured });
      }
      return { ok: true, completed, trace, before, after: api.snapshot() };
    } catch (e) {
      return { ok: false, reason: e.message, failed: current, last, completed, trace, before,
        after: api.activeTab() === tab ? api.snapshot() : null };
    } finally {
      running = stopping = false;
      current = null;
    }
  }
  return { previewPlan, runPlan, planStatus, stopPlan };
}

if (typeof module !== 'undefined' && module.exports) module.exports = createPlans;
