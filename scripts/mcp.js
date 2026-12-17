// Local planning tools. Browser interaction belongs to the user's separate browser tool.
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { z } = require('zod');
const { name, version } = require('../package.json');
const SEL = require('../src/selectors');
const { previewPlan } = require('../src/plans')({}, SEL);
const spherePattern = require('../src/pattern');
const projectPicks = require('../src/project');

const server = new McpServer({ name, version });
const size = z.number().positive();
const common = {
  name: z.string().min(1).max(120),
  plane: z.enum(SEL.planes),
  at: z.tuple([z.number(), z.number()]).describe('CSS pixel offsets from the viewport center, positive down'),
  depth: size,
};
const item = z.discriminatedUnion('kind', [
  z.strictObject({ ...common, kind: z.literal('block'), width: size, height: size }),
  z.strictObject({ ...common, kind: z.literal('cylinder'), diameter: size }),
  z.strictObject({ ...common, kind: z.literal('tube'), diameter: size, bore: size }),
]);

function register(tool, description, inputSchema, calculate) {
  server.registerTool(tool, {
    description, inputSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, (input) => {
    try {
      const result = calculate(input);
      return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result };
    } catch (e) {
      return { isError: true, content: [{ type: 'text', text: e.message }] };
    }
  });
}

register('preview_plan', 'Validate origin-anchored solids in mm. Returns input for GhostDraft.runPlan and volume checks. Does not edit Onshape.',
  z.strictObject({ tab: z.string().min(1).max(200).optional(), items: z.array(item).min(1).max(50) }),
  (input) => {
    const result = previewPlan(input);
    if (!result.ok) throw new Error(result.reason);
    return { plan: { tab: result.tab, items: input.items }, checks: result.steps };
  });

const pair = z.tuple([z.number(), z.number()]);
const view = z.strictObject({
  viewport: z.tuple([size, size]).describe('Canvas width and height in CSS pixels'),
  marginPx: z.number().nonnegative().optional().describe('Reserved CSS pixels along each viewport edge for targets'),
  references: z.array(z.strictObject({ mm: pair, px: pair })).min(3).max(32),
});
register('project_picks', 'Convert plane-local mm (Y up) to viewport-center CSS pixels (Y down) using two reference pairs and at least one independent check. Calculation only.',
  view.extend({ targets: z.array(pair).min(1).max(1024) }), projectPicks);

const profileReading = z.strictObject({
  state: z.string(), axisEnds: z.tuple([pair, pair]), arcEnds: z.tuple([pair, pair]),
  arcMidpoint: pair, volumeMm3: size.optional(),
});
register('sphere_profile', 'Plan a constrained semicircle and diameter for a full revolve. Optionally compare independent sketch measurements in local mm and volume in cubic mm. No document access.',
  z.strictObject({
    radius: size, name: z.string().min(1).max(120).optional(),
    observed: profileReading.optional(),
  }), spherePattern.sphereProfile);

const ring = z.strictObject({ center: pair, radius: size });
const sketchReading = z.strictObject({
  state: z.string(), vertices: z.array(pair).min(7).max(129), rings: z.tuple([ring, ring]),
});
register('star_profile', 'Plan a constrained star and concentric annulus. Optionally compare independently measured local vertices and rings in mm. No document access.',
  z.strictObject({
    ringOuter: size, ringInner: size, starOuter: size, starInner: size,
    points: z.number().int().min(3).max(64).optional(), name: z.string().min(1).max(120).optional(),
    observed: sketchReading.optional(),
  }), spherePattern.starProfile);

const dimensions = z.strictObject({
  radius: size, count: z.number().int().min(2).max(360), depth: size,
  ringOuter: size, ringInner: size, starOuter: size, starInner: size,
  points: z.number().int().min(3).max(64).optional(),
});
const displayVolume = z.string().min(1).max(96).describe('Volume text in cubic mm, including units and trailing zeroes');
register('sphere_pattern', 'Plan equatorial star and ring pockets in mm. Optionally compare displayed volumes starting with the blank, then seed cut, then full pattern. No document access.',
  dimensions.extend({
    observed: z.strictObject({
      blank: displayVolume, afterSeed: displayVolume.optional(), remaining: displayVolume.optional(),
    }).optional(),
  }), spherePattern);

register('plan_sphere', 'Prepare one offline construction plan for a sphere with star and ring engravings. Optional frontView and tangentView require independent calibration. No CAD execution.',
  dimensions.extend({
    name: z.string().min(1).max(100).optional(),
    frontView: view.optional(), tangentView: view.optional(),
  }), require('./sphere-workflow'));

register('review_sphere', 'Compare cumulative independent observations to a sphere design. Returns the first blocked or missing stage. Floor centers are measured groove centers in world mm at pocket depth. No CAD access.',
  z.strictObject({
    design: dimensions,
    observed: z.strictObject({
      profile: profileReading.omit({ volumeMm3: true }).optional(),
      blank: displayVolume.optional(),
      sketch: sketchReading.optional(),
      afterSeed: displayVolume.optional(),
      remaining: displayVolume.optional(),
      floorCenters: z.array(z.tuple([z.number(), z.number(), z.number()])).max(360).optional(),
    }),
  }), require('./review-sphere'));

server.connect(new StdioServerTransport()).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
