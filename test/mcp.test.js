import { it, expect } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { resolve } from 'node:path';

it('discovers planning tools over stdio, previews a cylinder and rejects an impossible bore', async () => {
  const client = new Client({ name: 'test', version: '1.0.0' });
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [resolve('scripts/mcp.js')], env: {},
    }));
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(['plan_sphere', 'preview_plan', 'project_picks', 'review_sphere', 'sphere_pattern', 'sphere_profile', 'star_profile']);
    const review = (observed) => client.callTool({ name: 'review_sphere', arguments: {
      design: { radius: 25, count: 8, depth: 1, ringOuter: 6, ringInner: 5, starOuter: 4, starInner: 2 }, observed,
    } });
    expect((await review({})).structuredContent.stage).toBe('profile');
    expect((await review({ remaining: '123 mm3' })).isError).toBe(true);
    const profile = { state: 'defined', axisEnds: [[0, -25], [0, 25]], arcEnds: [[0, 25], [0, -25]], arcMidpoint: [25, 0] };
    expect((await review({ profile, blank: '65449.85 mm3' })).structuredContent.stage).toBe('sketch');
    expect((await review({ profile: { ...profile, volumeMm3: 1 } })).isError).toBe(true);
    const star = await client.callTool({ name: 'star_profile', arguments: {
      ringOuter: 6, ringInner: 5, starOuter: 4, starInner: 2,
    } });
    expect(star.structuredContent.edges).toHaveLength(10);
    const blank = await client.callTool({ name: 'sphere_profile', arguments: {
      radius: 25, observed: { state: 'underdefined', axisEnds: [[0, -25], [0, 25]],
        arcEnds: [[0, 25], [0, -25]], arcMidpoint: [25, 0] },
    } });
    expect(blank.structuredContent.comparison.failures).toEqual(['state']);
    const mapped = await client.callTool({ name: 'project_picks', arguments: {
      viewport: [600, 400], references: [
        { mm: [0, 0], px: [10, 20] }, { mm: [10, 0], px: [110, 20] }, { mm: [0, 10], px: [10, -80] },
      ], targets: [[5, 5]],
    } });
    expect(mapped.structuredContent.picks).toEqual([[60, -30]]);
    const clipped = await client.callTool({ name: 'project_picks', arguments: {
      viewport: [600, 400], marginPx: 20, references: [
        { mm: [0, 0], px: [10, 20] }, { mm: [10, 0], px: [110, 20] }, { mm: [0, 10], px: [10, -80] },
      ], targets: [[28, 0]],
    } });
    expect(clipped.isError).toBe(true);
    expect(clipped.content[0].text).toContain('reserved margin');
    const cylinder = { name: 'Axle', kind: 'cylinder', diameter: 10, depth: 25, plane: 'Front', at: [-100, 80] };
    const preview = (item) => client.callTool({ name: 'preview_plan', arguments: { items: [item] } });
    const good = await preview(cylinder);
    expect(good.structuredContent.plan.tab).toBe('Agent sandbox');
    expect(good.structuredContent.checks[0].volume).toBeCloseTo(625 * Math.PI);
    expect((await preview({ ...cylinder, kind: 'tube', bore: 10 })).isError).toBe(true);
    expect((await preview({ ...cylinder, operation: 'Remove' })).isError).toBe(true);
    const sphere = await client.callTool({ name: 'sphere_pattern', arguments: {
      radius: 25, count: 8, depth: 1, ringOuter: 6, ringInner: 5, starOuter: 4, starInner: 2,
      observed: { blank: '65449.85 mm3', afterSeed: '65415.21 mm3', remaining: '65172.71 mm3' },
    } });
    expect(sphere.structuredContent.comparison).toMatchObject({ complete: true, matches: true });
    expect(sphere.structuredContent.engraving.instances).toHaveLength(8);
    const { blank: volume, afterSeed, remaining } = sphere.structuredContent.volumeMm3;
    expect(afterSeed[1]).toBeLessThan(volume);
    expect(remaining[1]).toBeLessThan(afterSeed[0]);
  } finally {
    await client.close();
  }
}, 15000);
