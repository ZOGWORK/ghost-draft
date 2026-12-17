import { it, expect } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const project = require('../src/project');
const spherePattern = require('../src/pattern');

const a = { mm: [0, 0], px: [-25, 12] };
const b = { mm: [20, 0], px: [175, 12] };
const c = { mm: [0, 10], px: [-25, -88] };
const input = { viewport: [600, 400], references: [a, b, c], targets: [[1, 2], [0, 0]] };

it('checks independent references and reports the largest residual', () => {
  const check = { mm: [5, 5], px: [25, -37] };
  expect(project({ ...input, references: [a, b, c, check] })).toEqual({
    pxPerMm: 10, maxErrorPx: 1, picks: [[-15, -8], [-25, 12]],
  });
});

it('handles translated, rotated views with a diagonal baseline', () => {
  for (let i = 0; i < 36; i++) {
    const angle = i * Math.PI / 18;
    const co = Math.cos(angle);
    const si = Math.sin(angle);
    const px = ([x, y]) => [30 + 5 * (co * x + si * y), -10 + 5 * (si * x - co * y)];
    const references = [[-8, 7], [13, -4], [11, 11]].map((mm) => ({ mm, px: px(mm) }));
    const result = project({ ...input, references });
    expect(result.pxPerMm).toBeCloseTo(5);
    result.picks.forEach((pick, j) => {
      pick.forEach((v, k) => expect(v).toBeCloseTo(px(input.targets[j])[k]));
    });
  }
});

it('projects the closed star directly from the sphere planner', () => {
  const { engraving } = spherePattern({ radius: 25, count: 8, depth: 1, ringOuter: 6,
    ringInner: 5, starOuter: 4, starInner: 2 });
  const result = project({ ...input, targets: engraving.star });
  expect(result.picks).toHaveLength(11);
  expect(result.picks[0]).toEqual([-25, -28]);
  expect(result.picks[10]).toEqual(result.picks[0]);
});

it.each([
  { references: [a, b] },
  { references: [a, a, c] },
  { references: [a, b, { mm: [8, 0], px: [55, 12] }] },
  { references: [a, b, { mm: [0, 10], px: [-25, 112] }] },
  { references: [a, b, c, { mm: [5, 5], px: [25, -34] }] },
  { references: [a, { mm: [1, 0], px: [-15, 12] }, c] },
  { viewport: [100, 100] },
  { targets: [[0, 0], [32.5, 0]] },
  { targets: [[NaN, 0]] },
  { targets: Array(2) },
])('rejects unusable references or targets %j', (patch) => {
  expect(() => project({ ...input, ...patch })).toThrow();
});

it('applies the reserved viewport margin to picks while allowing edge references', () => {
  const targets = [[32, 0]];
  expect(project({ ...input, targets, marginPx: 4 }).picks).toEqual([[295, 12]]);
  expect(() => project({ ...input, targets, marginPx: 5 })).toThrow(/margin/);
  expect(project({ ...input, marginPx: 135 }).picks[0]).toEqual([-15, -8]);
  for (const marginPx of [-1, NaN, Infinity, null]) {
    expect(() => project({ ...input, marginPx })).toThrow(/margin/);
  }
});
