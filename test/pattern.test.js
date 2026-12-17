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
