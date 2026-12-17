import { it, expect } from 'vitest';
import { createRequire } from 'node:module';
const pattern = createRequire(import.meta.url)('../src/pattern');
const { starProfile } = pattern;
const design = { starOuter: 4, starInner: 2, ringInner: 5, ringOuter: 6 };
const sample = () => ({
  state: 'defined',
  // Independently rounded coordinates, starting at a valley and walking counterclockwise.
  vertices: [[1.176, 1.618], [0, 4], [-1.176, 1.618], [-3.804, 1.236], [-1.902, -0.618],
    [-2.351, -3.236], [0, -2], [2.351, -3.236], [1.902, -0.618], [3.804, 1.236], [1.176, 1.618]],
  rings: [{ center: [0, 0], radius: 6 }, { center: [0, 0], radius: 5 }],
});

it.each([3, 5, 8, 64])('plans a closed %i-tip profile with only two cutting circles', (points) => {
  const input = { ...design, points, starInner: 1.5 };
  const plan = starProfile(input);
  const sphere = pattern({ ...input, radius: 25, depth: 1, count: 8 });
  expect(plan.vertices).toEqual(sphere.engraving.star);
  expect(plan.edges).toHaveLength(2 * points);
  expect(plan.edges.at(-1)).toEqual([2 * points - 1, 0]);
  expect(plan.circles.filter((c) => !c.construction).map((c) => c.diameter)).toEqual([10, 12]);
  expect(plan.constructionSpokes[0].direction).toEqual({ vertical: 'up' });
  for (let i = 1; i < points * 2; i++) {
    const spoke = plan.constructionSpokes[i];
    expect(spoke.guide).toBe(i % 2 ? 'valleys' : 'tips');
    expect(spoke.direction).toEqual({ clockwiseFrom: i - 1, degrees: 180 / points });
  }
  expect(plan.comparison).toBeUndefined();
});

it('accepts reversed traversal, cyclic starts and unordered circles without editing observations', () => {
  const observed = sample();
  const original = JSON.stringify(observed);
  expect(starProfile({ ...design, observed }).comparison.matches).toBe(true);
  expect(JSON.stringify(observed)).toBe(original);
  observed.vertices.reverse();
  expect(starProfile({ ...design, observed }).comparison.matches).toBe(true);
});

it.each([
  ['state', (o) => { o.state = 'underdefined'; }],
  ['closure', (o) => { o.vertices.at(-1)[0] += 0.01; }],
  ['vertices', (o) => { o.vertices = o.vertices.map(([x, y]) => [-y, x]); }],
  ['vertices', (o) => { o.vertices[3] = o.vertices[1]; }],
  ['vertices', (o) => { o.vertices[1][1] -= 0.01; }],
  ['grooveInner', (o) => { o.rings[1].center = [0.03, 0]; }],
  ['grooveOuter', (o) => { o.rings[0].radius = 6.1; }],
])('identifies a mismatch in %s', (key, change) => {
  const observed = sample();
  change(observed);
  const result = starProfile({ ...design, observed }).comparison;
  expect(result.matches).toBe(false);
  expect(result.failures).toContain(key);
});

it.each([{ points: 2 }, { starInner: 3.9 }, { ringInner: 4 }, { starOuter: '4' },
  { name: '' }, { ringOuter: Infinity }, { observed: { ...sample(), rings: [] } },
  { observed: { ...sample(), vertices: Array(11) } }])('rejects inconsistent inputs %j', (patch) => {
  expect(() => starProfile({ ...design, ...patch })).toThrow();
});

it('refuses a collinear valley at the floating-point boundary in both planners', () => {
  const input = { ...design, points: 3 };
  expect(() => starProfile(input)).toThrow(/concave/);
  expect(() => pattern({ ...input, radius: 25, depth: 1, count: 8 })).toThrow(/concave/);
});
