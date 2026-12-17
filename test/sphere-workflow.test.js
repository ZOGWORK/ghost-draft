import { it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);
const plan = require('../scripts/sphere-workflow');
const shape = { radius: 25, count: 8, depth: 1, ringOuter: 6, ringInner: 5, starOuter: 4, starInner: 2 };

it('executes the documented MCP client example outside the checkout', () => {
  const data = JSON.parse(execFileSync(process.execPath, [resolve('scripts/example-sphere.js')], {
    cwd: resolve('test'), encoding: 'utf8', timeout: 15000,
  }));
  const { result } = data;
  expect(result.mode).toBe('planning-only');
  expect(result.projections.front.axis.pick).toEqual([0, -50]);
  expect(result.projections.front.pxPerMm).toBe(4);
  expect(result.projections.tangent.pxPerMm).toBe(20);
  expect(result.projections.tangent.vertices[0]).toEqual([30, -65]);
  expect(result.projections.tangent.vertices.at(-1)).toEqual([30, -65]);
  expect(result.projections.tangent.circles.at(-1)).toEqual({ role: 'grooveOuter', rim: [150, 15] });
  expect(result.tangentPlane.center).toEqual([25, 0, 0]);
  expect(result.pattern.spacingDegrees).toBe(45);
  expect(result.pattern.instances).toHaveLength(8);
  expect(result.volumeMm3.blank).toBeCloseTo(65449.847);
  expect(result.volumeMm3.remaining[0]).toBeCloseTo(65172.712);
}, 20000);

it('keeps view projections optional and part names distinct', () => {
  const result = plan({ ...shape, name: 'Ball' });
  expect(result.projections).toEqual({});
  const names = [...Object.values(result.blank.names), result.tangentPlane.name,
    ...Object.values(result.sketch.names), result.pattern.name];
  expect(new Set(names).size).toBe(6);
  expect(names.every((name) => name.startsWith('Ball'))).toBe(true);
  expect(result.cut.regions).toEqual(['starInterior', 'grooveAnnulus']);
  expect(result.sketch.comparison).toBeUndefined();
});

it('checks the far side of a groove even when every requested pick is visible', () => {
  const tangentView = { viewport: [500, 200], references: [
    { mm: [0, 0], px: [0, 50] }, { mm: [5, 0], px: [50, 50] }, { mm: [0, 5], px: [0, 0] },
  ] };
  expect(() => plan({ ...shape, tangentView })).toThrow(/Outer groove/);
});

it('does not return a partial workflow for an invalid pattern', () => {
  expect(() => plan({ ...shape, depth: 0.01 })).toThrow(/surface/);
});
