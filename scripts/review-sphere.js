const pattern = require('../src/pattern');

const stages = ['profile', 'blank', 'sketch', 'afterSeed', 'remaining', 'floorCenters'];

// A flat-bottom annular groove has a circle center on its floor plane. The
// planned tangent point is one cut depth farther out. Bin by angle, then check
// actual 3D distance so a point in the right sector alone never suffices.
function compareCenters(design, centers, instances) {
  const { radius, depth, count } = design;
  const floor = radius - depth;
  const toleranceMm = Math.min(0.002, depth / 8, floor * Math.sin(Math.PI / count) / 8);
  if (!(toleranceMm > 0)) throw new Error('Insufficient placement precision');
  const seen = new Set();
  const unexpected = [];
  centers.forEach(([x, y, z], index) => {
    const slot = (Math.round(Math.atan2(y, x) * count / (2 * Math.PI)) + count) % count;
    const [c, s] = instances[slot].outward;
    if (seen.has(slot) || !(Math.hypot(x - floor * c, y - floor * s, z) <= toleranceMm)) {
      unexpected.push(index);
    } else seen.add(slot);
  });
  const missingDegrees = instances.filter((_, i) => !seen.has(i)).map((instance) => instance.degrees);
  return { matches: !unexpected.length && !missingDegrees.length, toleranceMm, unexpected, missingDegrees };
}

module.exports = function reviewSphere({ design, observed }) {
  const { radius, count, depth, ...motif } = design;
  const n = Object.keys(observed).length;
  if (n > stages.length || stages.slice(0, n).some((key) => observed[key] === undefined)) {
    throw new Error('Supply cumulative observations without gaps in order ' + stages.join(', '));
  }
  const volumes = {};
  for (const key of ['blank', 'afterSeed', 'remaining']) {
    if (observed[key] !== undefined) volumes[key] = observed[key];
  }
  const plan = pattern({ ...design, observed: n >= 2 ? volumes : undefined });
  const checks = [];
  for (const stage of stages.slice(0, n)) {
    let result;
    if (stage === 'profile') result = pattern.sphereProfile({ radius, observed: observed.profile }).comparison;
    else if (stage === 'sketch') result = pattern.starProfile({ ...motif, observed: observed.sketch }).comparison;
    else if (stage === 'floorCenters') result = compareCenters({ radius, count, depth }, observed.floorCenters, plan.engraving.instances);
    else {
      const reading = plan.comparison.checks.find((item) => item.stage === stage);
      result = { ...reading, matches: reading.status === 'consistent' };
    }
    checks.push({ ...result, stage });
    if (!result.matches) return { status: 'blocked', stage, checks };
  }
  return n < stages.length ? { status: 'needs-observation', stage: stages[n], checks } :
    { status: 'observations-consistent', stage: null, checks };
};
