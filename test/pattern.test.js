import { it, expect } from 'vitest';
import { createRequire } from 'node:module';
const spherePattern = createRequire(import.meta.url)('../src/pattern');
const example = { radius: 25, count: 8, depth: 1, ringOuter: 6, ringInner: 5, starOuter: 4, starInner: 2 };
it('places closed stars in tangent planes around the equator', () => {
  const { engraving, volumeMm3 } = spherePattern(example);
  expect(engraving.star).toHaveLength(11);
  expect(engraving.star[10]).toEqual(engraving.star[0]);
  expect(engraving.instances).toHaveLength(8);
  for (const { center, right } of engraving.instances) {
    expect(Math.hypot(...center)).toBeCloseTo(25);
    expect(center[0] * right[0] + center[1] * right[1]).toBeCloseTo(0);
  }
  expect(volumeMm3.blank).toBeCloseTo(65449.847);
  expect(volumeMm3.remaining[0]).toBeLessThan(volumeMm3.remaining[1]);
  expect(volumeMm3.remaining[1]).toBeLessThan(volumeMm3.blank);
});
it.each([{ depth: 0.1 }, { count: 18 }, { count: 2.5 }, { ringInner: 4 }, { starInner: 3.9 },
  { radius: Infinity }, { points: 2 }, { depth: -1 }])('rejects impossible layouts %j', (patch) => {
  expect(() => spherePattern({ ...example, ...patch })).toThrow();
});

const { sphereProfile } = spherePattern;
const observed = { state: 'defined', axisEnds: [[0, 25], [0, -25]],
  arcEnds: [[0, -25], [0, 25]], arcMidpoint: [25, 0] };
it('shares a closed profile with the engraving planner without asserting a measurement', () => {
  const blank = sphereProfile({ radius: 25, name: 'Globe' });
  expect(blank.profile).toEqual(spherePattern(example).profile);
  expect(blank.axis.from).toEqual(blank.profile.to);
  expect(blank.axis.to).toEqual(blank.profile.from);
  expect(blank.axis.pick).toEqual([0, 12.5]);
  expect(blank.names).toEqual({ sketch: 'Globe profile', revolve: 'Globe' });
  expect(blank.constraints.map((c) => c.relation)).toEqual([
    'vertical', 'midpoint', 'coincident', 'coincident', 'pointOnLine', 'radius',
  ]);
  expect(blank.constraints[5].valueMm).toBe(25);
  expect(blank.comparison).toBeUndefined();
});

it('compares sketch geometry separately from the optional solid volume', () => {
  expect(sphereProfile({ radius: 25, observed }).comparison).toMatchObject({ matches: true, stage: 'profile' });
  const solid = sphereProfile({ radius: 25, observed: { ...observed, volumeMm3: 65449.85 } });
  expect(solid.comparison).toMatchObject({ matches: true, stage: 'solid' });
});

it.each([
  [{ state: 'underdefined' }, 'state'],
  [{ arcMidpoint: [-25, 0] }, 'arcMidpoint'],
  [{ axisEnds: [[0, 25], [0, 25]] }, 'axisEnds'],
  [{ arcEnds: [[0, -25], [3, 25]] }, 'arcEnds'],
  [{ axisEnds: [[0.0015, 25], [0, -25]], arcEnds: [[0, -25], [-0.0015, 25]] }, 'closure'],
  [{ volumeMm3: 65000 }, 'volumeMm3'],
])('reports a mismatched sphere observation %j', (patch, reason) => {
  const { comparison } = sphereProfile({ radius: 25, observed: { ...observed, ...patch } });
  expect(comparison.matches).toBe(false);
  expect(comparison.failures).toContain(reason);
});

it.each([{ radius: 0 }, { radius: 1e200 }, { radius: NaN }, { name: '  ' },
  { observed: {} }, { observed: { ...observed, arcMidpoint: [0, NaN] } },
  { observed: { ...observed, volumeMm3: Infinity } }])('rejects bad profile inputs %j', (patch) => {
  expect(() => sphereProfile({ radius: 25, ...patch })).toThrow();
});

// Independent numerical reference: integrate in polar coordinates with the radial
// limit given by the intersection of the ray and a straight star edge.
function simpson(f, a, b, n) {
  const h = (b - a) / n;
  let sum = f(a) + f(b);
  for (let i = 1; i < n; i++) sum += (i % 2 ? 4 : 2) * f(a + i * h);
  return sum * h / 3;
}
function referenceCut({ radius, depth, ringInner, ringOuter, starInner, starOuter, points = 5 }) {
  const angle = Math.PI / points;
  const integrand = (r) => r * (Math.sqrt(radius * radius - r * r) - (radius - depth));
  const annulus = 2 * Math.PI * simpson(integrand, ringInner, ringOuter, 256);
  const star = 2 * points * simpson((theta) => {
    const limit = starOuter * starInner * Math.sin(angle) /
      (starInner * Math.sin(angle - theta) + starOuter * Math.sin(theta));
    return simpson(integrand, 0, limit, 128);
  }, 0, angle, 512);
  return { annulus, total: annulus + star };
}

it.each([
  example,
  { ...example, points: 3, starInner: 1.5, depth: 0.74 },
  { ...example, points: 64, starInner: 3.8 },
  { radius: 10, depth: 6, count: 2, ringInner: 7, ringOuter: 9, starOuter: 6.5, starInner: 3, points: 7 },
])('bounds independent polar integration for %j', (input) => {
  const { blank, removedPerCut, ringRemoved, afterSeed, remaining } = spherePattern(input).volumeMm3;
  const { annulus, total } = referenceCut(input);
  expect(ringRemoved).toBeCloseTo(annulus, 6);
  for (const [range, value] of [[removedPerCut, total], [afterSeed, blank - total],
    [remaining, blank - input.count * total]]) {
    expect(range[0]).toBeLessThanOrEqual(value);
    expect(range[1]).toBeGreaterThanOrEqual(value);
  }
  expect(remaining[1] - remaining[0]).toBeLessThan(total / 1000);
});

it('scales all volume checkpoints cubically and separates a missing copy', () => {
  const x = spherePattern(example).volumeMm3;
  const double = Object.fromEntries(Object.entries(example).map(([k, v]) => [k, k === 'count' ? v : v * 2]));
  const y = spherePattern(double).volumeMm3;
  for (const key of ['removedPerCut', 'afterSeed', 'remaining']) {
    for (let i = 0; i < 2; i++) expect(y[key][i]).toBeCloseTo(8 * x[key][i], 7);
  }
  const short = spherePattern({ ...example, count: 7 }).volumeMm3;
  expect(short.remaining[0]).toBeGreaterThan(x.remaining[1]);
  expect(short.afterSeed).toEqual(x.afterSeed);
});

it('refuses a cut too small to resolve against the blank', () => {
  expect(() => spherePattern({ ...example, radius: 1e10 })).toThrow(/numerical range/);
});
