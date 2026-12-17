/* exported createPlans */
function createPlans(api, SEL) {
  'use strict';

  let running = false;
  let stopping = false;
  let current = null;
  // Run keys survive report eviction, so even a late duplicate cannot replay a partial edit.
  const used = new Set();
  const reports = new Map();
  let sequence = 0;
  let latest = null;
  let progress = null;

  function planReport(runId = latest) {
    if (progress && progress.runId === runId) return JSON.parse(JSON.stringify(progress));
    if (reports.has(runId)) return JSON.parse(reports.get(runId));
    return { runId, status: used.has(runId) ? 'expired' : 'unknown' };
  }

  function finish(result) {
    const runId = progress.runId;
    const status = result.ok ? 'completed' : 'stopped';
    const report = { runId, status, ...result };
    reports.set(runId, JSON.stringify(report));
    if (reports.size > 5) reports.delete(reports.keys().next().value);
    return report;
  }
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
    return { running, stopping, runId: latest, current: current && { ...current } };
  }

  function stopPlan() {
    stopping = running;
    return planStatus();
  }

  async function runPlan(plan, options = {}) {
    if (!options || typeof options !== 'object' || Array.isArray(options) ||
        Object.keys(options).some((key) => key !== 'runId')) {
      return { ok: false, reason: 'Expected options with only runId' };
    }
    const requested = options.runId;
    if (requested !== undefined && (typeof requested !== 'string' || !/^[A-Za-z0-9_-]{1,96}$/.test(requested))) {
      return { ok: false, reason: 'Invalid runId' };
    }
    if (used.has(requested)) return { ok: false, runId: requested, reason: 'Duplicate runId. Inspect planReport before continuing.' };
    if (running) return { ok: false, reason: 'A plan is already running' };
    const preview = previewPlan(plan);
    if (!preview.ok) return preview;
    running = true;
    const { tab, steps } = preview;
    const completed = [];
    const trace = [];
    latest = requested;
    if (latest === undefined) {
      do { latest = 'auto-' + (++sequence); } while (used.has(latest));
    }
    used.add(latest);
    progress = { runId: latest, status: 'running', tab, total: steps.length, completed, trace };
    let before;
    let part;
    let measuredBefore;
    let expectedBefore;
    let last;

    let originalTab;
    // Set once the plan has seen no dialog open, so a failure only cancels a dialog the plan opened.
    let ownsDialogs = false;
    function sameTab() {
      const tabs = api.tabs();
      return originalTab && api.findTab(tab) === originalTab &&
        tabs.filter((t) => t.active).length === 1 && tabs.some((t) => t.active && t.name === tab) &&
        tabs.filter((t) => t.name === tab).length === 1;
    }

    function guard() {
      check(!stopping, 'Stop requested');
      check(sameTab(), 'Wrong or ambiguous tab');
    }

    function tree() {
      guard();
      const { features, parts, complete, partCount } = api.readTree();
      check(complete && partCount === parts.length, 'Incomplete tree or part list');
      const rows = new Map(features.map((row) => [row.name, row]));
      const names = new Set([...rows.keys(), ...parts]);
      check(names.size === features.length + parts.length, 'Ambiguous tree names');
      return { rows, parts, names };
    }

    function sameParts(previous, next) {
      return previous.parts.length === next.parts.length &&
        previous.parts.every((name) => next.parts.includes(name));
    }

    function healthy(view, name) {
      const f = view.rows.get(name);
      check(f && f.kind === 'user' && !f.error && !f.warning && !f.suppressed && !f.states.includes('underdefined'), 'Missing or unhealthy feature ' + name);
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
      check(!previous.names.has(from) && after.rows.size === previous.rows.size + 1 &&
        Array.from(previous.rows.keys()).every((key) => after.rows.has(key)), 'Unexpected tree change');
      healthy(after, from);
      if (from === name) return after;
      check(!after.names.has(name), 'Name already exists ' + name);
      await call('renameFeature', from, name);
      const renamed = tree();
      check(sameParts(after, renamed) && !renamed.names.has(from) && renamed.rows.size === after.rows.size &&
        Array.from(previous.rows.keys()).every((key) => renamed.rows.has(key)), 'Unexpected tree change during rename');
      healthy(renamed, name);
      return renamed;
    }

    try {
      originalTab = api.findTab(tab);
      guard();
      check(!api.openDialog(), 'Close the existing dialog first');
      ownsDialogs = true;
      before = api.snapshot();
      progress.before = before;
      let prior = tree();
      for (const s of steps) {
        check(!prior.names.has(s.name) && !prior.names.has(s.profile), 'Name already exists for ' + s.name);
      }
      for (const s of steps) {
        current = { name: s.name, action: 'preflight' };
        progress.current = current;
        check(!api.openDialog() && !prior.names.has(s.profile) && !prior.names.has(s.name), 'Unexpected dialog or name conflict');
        if (s.cut) check(prior.parts.includes(part), 'Bore target disappeared');
        await call('newSketch', s.plane);
        const drawn = await call(s.shape.width ? 'rectangle' : 'circle', { ...s.shape, at: s.at, anchor: 'origin' });
        check(drawn.state === 'defined' && await api.sketchState() === 'defined', 'Sketch is not fully defined');
        const closed = await call('closeSketch');
        check(closed.state === 'defined', 'Closed sketch is not fully defined');
        const base = await nameNew(closed, s.profile, prior);
        check(sameParts(prior, base), 'Unexpected part change during sketch');
        const params = { sketch: s.profile, depth: s.depth, operation: SEL.operations.newSolid };
        if (s.cut) Object.assign(params, { operation: SEL.operations.remove, scope: part });
        const solid = await call('extrude', params);
        const after = await nameNew(solid, s.name, base);
        const added = after.parts.filter((p) => !base.parts.includes(p));
        check(added.length === (s.cut ? 0 : 1) && base.parts.every((p) => after.parts.includes(p)), 'Unexpected part change');
        if (!s.cut) part = added[0];
        const mass = await call('massProperties', part);
        const match = SEL.volumeMm3.exec(mass.volume);
        check(match, 'Expected an unambiguous volume in cubic millimeters');
        const measured = Number(match[1].replace(/,/g, ''));
        check(measured > 0 && Math.abs(measured - s.volume) <= s.volume * 0.0001,
          'Volume mismatch for ' + part + ', expected ' + s.volume + ', saw ' + measured);
        if (s.cut) {
          // Judge a cut by what it removed: a small bore can be inside the whole part's tolerance.
          const removed = measuredBefore - measured;
          const want = expectedBefore - s.volume;
          check(removed > 0 && Math.abs(removed - want) <= Math.max(want * 0.0001, measuredBefore * 0.000002),
            'Cut ' + s.name + ' removed ' + removed + ', expected ' + want);
        }
        measuredBefore = measured;
        expectedBefore = s.volume;
        // Refresh once after measuring. All checks through the next preflight are synchronous.
        prior = tree();
        check(sameParts(after, prior) && prior.rows.size === after.rows.size &&
          Array.from(after.rows.keys()).every((key) => prior.rows.has(key)), 'Unexpected tree change during measurement');
        for (const step of completed) {
          healthy(prior, step.profile);
          healthy(prior, step.name);
        }
        healthy(prior, s.profile);
        healthy(prior, s.name);
        completed.push({ name: s.name, profile: s.profile, part, expected: s.volume, measured });
      }
      return finish({ ok: true, completed, trace, before, after: api.snapshot() });
    } catch (e) {
      // A second failure while reading a broken page must not hide the original problem.
      let after = null;
      let readError;
      let cancelled = false;
      try {
        if (!(last && last.tabLost) && sameTab()) {
          // A half-made sketch left open blocks the next action and hides the failure in the tree.
          if (ownsDialogs && api.openDialog() && api.cancelDialog) {
            await api.cancelDialog();
            cancelled = !api.openDialog();
          }
          after = api.snapshot();
        }
      } catch (read) {
        readError = read.message;
      }
      return finish({ ok: false, reason: e.message, failed: current, last, completed, trace, before,
        after, readError, cancelled });
    } finally {
      progress = null;
      running = stopping = false;
      current = null;
    }
  }
  return { previewPlan, runPlan, planStatus, planReport, stopPlan };
}

if (typeof module !== 'undefined' && module.exports) module.exports = createPlans;
