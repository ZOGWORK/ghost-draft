import { it, expect } from 'vitest';
import { createRequire } from 'node:module';
const pattern = createRequire(import.meta.url)('../src/pattern');
const design = { radius: 25, count: 8, depth: 1, ringOuter: 6, ringInner: 5, starOuter: 4, starInner: 2 };
const measured = { blank: '65,449.85 mm\u00b3', afterSeed: '65415.205 mm3', remaining: '65,172.71 mm3' };
const compare = (observed) => pattern({ ...design, observed }).comparison;

it('distinguishes a plan, partial evidence and a complete consistent set', () => {
  expect(pattern(design).comparison).toBeUndefined();
  const partial = compare({ blank: measured.blank });
  expect(partial).toMatchObject({ matches: true, complete: false });
  expect(partial.checks).toHaveLength(1);
  const result = compare(measured);
  expect(result).toMatchObject({ matches: true, complete: true });
  expect(result.checks.map((c) => c.cuts)).toEqual([0, 1, 8]);
  // Display rounding (half of 0.001) plus one part per million for the kernel's own error.
  const slack = 0.0005 + 65415.205e-6;
  expect(result.checks[1].measured[0]).toBeCloseTo(65415.205 - slack, 7);
  expect(result.checks[1].measured[1]).toBeCloseTo(65415.205 + slack, 7);
});

it('detects a plausible missing pattern instance', () => {
  const result = compare({ ...measured, remaining: '65207.35 mm3' });
  expect(result.complete).toBe(true);
  expect(result.matches).toBe(false);
  expect(result.checks[2]).toMatchObject({ status: 'mismatch', adjacent: [7] });
});

it('uses trailing zeroes to distinguish measurements with the same numeric value', () => {
  expect(compare({ blank: '65450 mm3' }).matches).toBe(true);
  expect(compare({ blank: '65450.00 mm3' }).matches).toBe(false);
});

it('refuses to confirm a stage when the displayed precision also fits an adjacent count', () => {
  const small = { ...design, radius: 2.5, depth: 0.1, ringOuter: 0.6, ringInner: 0.5, starOuter: 0.4, starInner: 0.2 };
  const observed = { blank: '65 mm3', afterSeed: '65 mm3', remaining: '65 mm3' };
  const { comparison } = pattern({ ...small, observed });
  expect(comparison.matches).toBe(false);
  expect(comparison.checks.map((c) => c.status)).toEqual(['ambiguous', 'ambiguous', 'ambiguous']);
  expect(comparison.checks[1].adjacent).toEqual([0, 2]);
  const precise = { blank: '65.450 mm3', afterSeed: '65.415 mm3', remaining: '65.173 mm3' };
  expect(pattern({ ...small, observed: precise }).comparison.matches).toBe(true);
});

it.each([null, [], {}, { afterSeed: measured.afterSeed }, { blank: measured.blank, remaining: measured.remaining },
  { ...measured, other: '1 mm3' }, { blank: 65450 }, { blank: '65450' }, { blank: '65.45 cm3' },
  { blank: '65,44.00 mm3' }, { blank: '0 mm3' }, { blank: '65450.000000000000000000 mm3' }])(
  'refuses malformed or nonsequential measurements %j', (bad) => {
    expect(() => compare(bad)).toThrow();
  });

it('accepts a blank reading off by the kernel error that display rounding alone would refuse', () => {
  // A true 65449.847 mm3 sphere read 0.006 mm3 low, as Onshape's kernel can.
  const result = compare({ blank: '65,449.841 mm3' });
  expect(result.checks[0].status).not.toBe('mismatch');
});
