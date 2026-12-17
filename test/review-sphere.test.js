import { it, expect } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const review = require('../scripts/review-sphere');
const design = { radius: 25, count: 8, depth: 1, ringOuter: 6, ringInner: 5, starOuter: 4, starInner: 2 };
const profile = { state: 'defined', axisEnds: [[0, -25], [0, 25]], arcEnds: [[0, 25], [0, -25]], arcMidpoint: [25, 0] };
const sketch = {
  state: 'defined',
  rings: [{ center: [0, 0], radius: 6 }, { center: [0, 0], radius: 5 }],
  vertices: [[0, 4], [1.176, 1.618], [3.804, 1.236], [1.902, -0.618], [2.351, -3.236],
    [0, -2], [-2.351, -3.236], [-1.902, -0.618], [-3.804, 1.236], [-1.176, 1.618], [0, 4]],
};
const d = 16.971;
const floorCenters = [[24, 0, 0], [0, 24, 0], [-24, 0, 0], [0, -24, 0],
  [d, d, 0], [-d, d, 0], [-d, -d, 0], [d, -d, 0]];
const readings = { profile, blank: '65449.85 mm3', sketch, afterSeed: '65415.21 mm3', remaining: '65172.71 mm3', floorCenters };

it('reports each missing checkpoint, then accepts unordered independent measurements', () => {
  const observed = {};
  for (const [stage, value] of Object.entries(readings)) {
    expect(review({ design, observed })).toMatchObject({ status: 'needs-observation', stage });
    observed[stage] = value;
  }
  const result = review({ design, observed });
  expect(result.status).toBe('observations-consistent');
  expect(result.checks).toHaveLength(6);
});

it.each([
  ['profile', { ...profile, state: 'underdefined' }],
  ['blank', '65440 mm3'],
  ['sketch', { ...sketch, state: 'unknown' }],
  ['afterSeed', readings.blank],
  ['remaining', readings.afterSeed],
])('stops at %s even with later readings', (stage, value) => {
  const result = review({ design, observed: { ...readings, [stage]: value } });
  expect(result).toMatchObject({ status: 'blocked', stage });
  expect(result.checks.at(-1).matches).toBe(false);
});

it.each([
  ['missing', []], ['duplicate', [floorCenters[1]]], ['wrong depth', [[25, 0, 0]]],
  ['off equator', [[24, 0, 0.003]]], ['angular offset', [[24, 0.01, 0]]],
])('detects %s placements even when all volumes match', (_, replacement) => {
  const observed = { ...readings, floorCenters: [...floorCenters.slice(1), ...replacement] };
  const result = review({ design, observed });
  expect(result.status).toBe('blocked');
  expect(result.checks.at(-1)).toMatchObject({ stage: 'floorCenters', missingDegrees: [0] });
});

it('blocks an ambiguous display even if its rounded value fits', () => {
  const small = { radius: 2.5, depth: 0.1, count: 8, ringOuter: 0.6, ringInner: 0.5, starOuter: 0.4, starInner: 0.2 };
  const ends = [[0, -2.5], [0, 2.5]];
  const observed = { profile: { state: 'defined', axisEnds: ends, arcEnds: ends, arcMidpoint: [2.5, 0] }, blank: '65 mm3' };
  const result = review({ design: small, observed });
  expect(result.status).toBe('blocked');
  expect(result.checks.at(-1).status).toBe('ambiguous');
});
