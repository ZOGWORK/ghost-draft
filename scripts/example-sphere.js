// This client uses the real local MCP server. Only the example view references are synthetic.
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
const { join } = require('node:path');
const { version } = require('../package.json');

async function example() {
  const input = {
    name: 'Globe', radius: 25, count: 8, depth: 1,
    ringOuter: 6, ringInner: 5, starOuter: 4, starInner: 2, points: 5,
    frontView: { viewport: [800, 400], references: [
      { mm: [0, 0], px: [0, 0] }, { mm: [25, 0], px: [100, 0] }, { mm: [0, 25], px: [0, -100] },
    ] },
    tangentView: { viewport: [800, 400], references: [
      { mm: [0, 0], px: [30, 15] }, { mm: [5, 0], px: [130, 15] }, { mm: [0, 5], px: [30, -85] },
    ] },
  };
  const client = new Client({ name: 'ghost-draft-example', version });
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [join(__dirname, 'mcp.js')], env: {},
    }));
    const response = await client.callTool({ name: 'plan_sphere', arguments: input });
    if (response.isError || !response.structuredContent) throw new Error(response.content[0]?.text || 'Plan unavailable');
    console.log(JSON.stringify({
      example: 'Offline planning example. Synthetic view references. No Onshape document was opened.',
      version, input, result: response.structuredContent,
    }, null, 2));
  } finally {
    await client.close();
  }
}

example().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
