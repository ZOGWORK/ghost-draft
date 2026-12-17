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
