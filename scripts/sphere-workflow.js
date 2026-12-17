const spherePattern = require('../src/pattern');
const projectPicks = require('../src/project');

// Join the existing pure planners without copying their geometry or treating
// synthetic coordinates as observed CAD data.
module.exports = function sphereWorkflow(input) {
  const { name = 'Globe', frontView, tangentView, ...design } = input;
  const { engraving, volumeMm3 } = spherePattern(design);
  const { radius, count, depth, ...motif } = design;
  const blank = spherePattern.sphereProfile({ radius, name });
  const sketch = spherePattern.starProfile({ ...motif, name: name + ' badge' });
  const result = {
    mode: 'planning-only',
    units: 'mm',
    blank,
    tangentPlane: { name: name + ' tangent', ...engraving.instances[0] },
    sketch,
    cut: { depth, inward: true, regions: sketch.regions },
    pattern: { name: name + ' pattern', countIncludingSeed: count, spacingDegrees: 360 / count,
      axis: [0, 0, 1], instances: engraving.instances },
    volumeMm3,
    projections: {},
  };
  if (frontView) {
    const { from, to, through } = blank.profile;
    const { picks, ...scale } = projectPicks({ ...frontView, targets: [from, to, through, blank.axis.pick] });
    result.projections.front = { ...scale, arc: { from: picks[0], to: picks[1], through: picks[2] },
      axis: { from: picks[1], to: picks[0], pick: picks[3] } };
  }
  if (tangentView) {
    // Check the entire outer circle against the viewport, including a rotated view.
    const radii = sketch.circles.map((c) => [c.diameter / 2, 0]);
    const { picks, ...scale } = projectPicks({
      ...tangentView, targets: [[0, 0], ...radii, ...sketch.vertices],
    });
    const radiusPx = design.ringOuter * scale.pxPerMm;
    if (picks[0].some((v, i) => Math.abs(v) + radiusPx >= tangentView.viewport[i] / 2)) {
      throw new Error('Outer groove extends outside the tangent viewport');
    }
    result.projections.tangent = { ...scale, center: picks[0],
      circles: sketch.circles.map((c, i) => ({ role: c.role, rim: picks[i + 1] })),
      vertices: picks.slice(1 + radii.length) };
  }
  return result;
};
