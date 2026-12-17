const spherePattern = require('../src/pattern');
const projectPicks = require('../src/project');

// With a normal view, the through-point vector selects the occupied half
// of the projected circle. For each screen axis the arc reaches the full
// radius on that side. The opposite extreme is a diameter endpoint.
function clearance(view, center, radiusPx, arc) {
  const distances = view.viewport.map((width, i) => {
    let extent = Math.abs(center[i]) + radiusPx;
    if (arc) {
      const [from, to, through] = arc;
      const sign = through[i] >= center[i] ? 1 : -1;
      extent = Math.max(Math.abs(from[i]), Math.abs(to[i]), sign * center[i] + radiusPx);
    }
    return width / 2 - extent;
  });
  const minimum = Math.min(...distances);
  const epsilon = 16 * Number.EPSILON * Math.max(...view.viewport);
  if (!(minimum > (view.marginPx ?? 0) + epsilon)) {
    throw new Error((arc ? 'Semicircle' : 'Outer groove') + ' reaches the viewport boundary or reserved margin');
  }
  return minimum;
}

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
    const { picks, ...scale } = projectPicks({ ...frontView, targets: [from, to, through, blank.axis.pick, [0, 0]] });
    const clearancePx = clearance(frontView, picks[4], radius * scale.pxPerMm, picks);
    result.projections.front = { ...scale, clearancePx, arc: { from: picks[0], to: picks[1], through: picks[2] },
      axis: { from: picks[1], to: picks[0], pick: picks[3] } };
  }
  if (tangentView) {
    // Check the entire outer circle against the viewport, including a rotated view.
    const radii = sketch.circles.map((c) => [c.diameter / 2, 0]);
    const { picks, ...scale } = projectPicks({
      ...tangentView, targets: [[0, 0], ...radii, ...sketch.vertices],
    });
    const radiusPx = design.ringOuter * scale.pxPerMm;
    const clearancePx = clearance(tangentView, picks[0], radiusPx);
    result.projections.tangent = { ...scale, clearancePx, center: picks[0],
      circles: sketch.circles.map((c, i) => ({ role: c.role, rim: picks[i + 1] })),
      vertices: picks.slice(1 + radii.length) };
  }
  return result;
};
