import { it, expect } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { resolve } from 'node:path';

it('discovers both tools over stdio, previews a cylinder and rejects an impossible bore', async () => {
  const client = new Client({ name: 'test', version: '1.0.0' });
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [resolve('scripts/mcp.js')], env: {},
    }));
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(['preview_plan', 'sphere_pattern']);
    const cylinder = { name: 'Axle', kind: 'cylinder', diameter: 10, depth: 25, plane: 'Front', at: [-100, 80] };
    const preview = (item) => client.callTool({ name: 'preview_plan', arguments: { items: [item] } });
    const good = await preview(cylinder);
    expect(good.structuredContent.plan.tab).toBe('Agent sandbox');
    expect(good.structuredContent.checks[0].volume).toBeCloseTo(625 * Math.PI);
    expect((await preview({ ...cylinder, kind: 'tube', bore: 10 })).isError).toBe(true);
    expect((await preview({ ...cylinder, operation: 'Remove' })).isError).toBe(true);
    const sphere = await client.callTool({ name: 'sphere_pattern', arguments: {
      radius: 25, count: 8, depth: 1, ringOuter: 6, ringInner: 5, starOuter: 4, starInner: 2,
    } });
    expect(sphere.structuredContent.engraving.instances).toHaveLength(8);
  } finally {
    await client.close();
  }
}, 15000);
