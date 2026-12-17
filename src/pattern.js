/* exported spherePattern, sphereProfile, starProfile */
// Pure construction plan. The observations must come from independent measurements.
function sphereProfile({ radius, name = 'Sphere', observed }) {
  const blank = 4 * Math.PI * radius ** 3 / 3;
  if (!Number.isFinite(radius) || radius <= 0 || !Number.isFinite(blank) || blank <= 0) {
    throw new Error('Expected a positive radius with representable volume');
  }
  if (typeof name !== 'string' || !name || name !== name.trim() || /[\r\n\t]|\s\s/.test(name)) {
    throw new Error('Expected a nonempty feature name');
  }
  const profile = { from: [0, -radius], through: [radius, 0], to: [0, radius], revolveDegrees: 360 };
  // The arc and line have nine scalar degrees of freedom. Two joined endpoints
  // remove four, vertical removes one, midpoint removes two, center on axis
  // removes one, and the driving radius removes the last one.
  const plan = {
    units: 'mm', profile, volumeMm3: blank,
    names: { sketch: name + ' profile', revolve: name },
    axis: { from: profile.to.slice(), to: profile.from.slice(), pick: [0, radius / 2] },
    constraints: [
      { relation: 'vertical', entities: ['axis'] },
      { relation: 'midpoint', entities: ['origin', 'axis'] },
      { relation: 'coincident', entities: ['arc.from', 'axis.to'] },
      { relation: 'coincident', entities: ['arc.to', 'axis.from'] },
      { relation: 'pointOnLine', entities: ['arc.center', 'axis'] },
      { relation: 'radius', entities: ['arc'], valueMm: radius },
    ],
  };
  if (observed === undefined) return plan;
  if (!observed || typeof observed !== 'object' || Array.isArray(observed)) throw new Error('Expected observations');
  const failures = [];
  if (observed.state !== 'defined') failures.push('state');
  // Either endpoint order describes the same geometry. Keep the arc midpoint
  // signed so a left-hand profile cannot silently pass as a right-hand one.
  const distance = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const pair = (p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  const toleranceMm = Math.min(0.002, radius * 0.001);
  let axisEnds;
  for (const key of ['axisEnds', 'arcEnds']) {
    const ends = observed[key];
    if (!Array.isArray(ends) || ends.length !== 2 || !pair(ends[0]) || !pair(ends[1])) {
      throw new Error('Expected two measured points for ' + key);
    }
    const ordered = ends[0][1] < ends[1][1] ? ends : [ends[1], ends[0]];
    if (key === 'axisEnds') axisEnds = ordered;
    else if (ordered.some((p, i) => distance(p, axisEnds[i]) > toleranceMm)) failures.push('closure');
    if (distance(ordered[0], profile.from) > toleranceMm || distance(ordered[1], profile.to) > toleranceMm) {
      failures.push(key);
    }
  }
  if (!pair(observed.arcMidpoint)) throw new Error('Expected a measured arc midpoint');
  if (distance(observed.arcMidpoint, profile.through) > toleranceMm) failures.push('arcMidpoint');
  const hasVolume = observed.volumeMm3 !== undefined;
  if (hasVolume) {
    if (!Number.isFinite(observed.volumeMm3) || observed.volumeMm3 <= 0) throw new Error('Invalid measured volume');
    if (Math.abs(observed.volumeMm3 - blank) > blank * 0.0001) failures.push('volumeMm3');
  }
  plan.comparison = { stage: hasVolume ? 'solid' : 'profile', matches: !failures.length, failures, toleranceMm };
  return plan;
}

function starVertices(starOuter, starInner, points) {
  const star = Array.from({ length: 2 * points }, (_, i) => {
    const a = Math.PI * i / points;
    const r = i % 2 ? starInner : starOuter;
    return [r * Math.sin(a), r * Math.cos(a)];
  });
  star.push(star[0].slice());
  return star;
}

// Plan a closed, upright star and annulus on a local sketch plane. The origin
// represents the independently located center of the pocket, not the camera center.
function starProfile({ starOuter, starInner, ringOuter, ringInner, points = 5, name = 'Star', observed }) {
  const radii = [starInner, starOuter, ringInner, ringOuter];
  if (!radii.every((r, i) => Number.isFinite(r) && Number.isFinite(2 * r) && r > 0 && (!i || r > radii[i - 1]))) {
    throw new Error('Expected positive nested radii with representable diameters');
  }
  if (!Number.isInteger(points) || points < 3 || points > 64) throw new Error('Expected 3-64 star points');
  const valleyDepth = starOuter * Math.cos(Math.PI / points) - starInner;
  if (valleyDepth <= 8 * Number.EPSILON * starOuter) throw new Error('Star must have concave valleys');
  if (typeof name !== 'string' || !name || name !== name.trim() || /[\r\n\t]|\s\s/.test(name)) {
    throw new Error('Expected a nonempty feature name');
  }
  const vertices = starVertices(starOuter, starInner, points);
  const n = 2 * points;
  const pitch = 180 / points;
  const roles = ['valleys', 'tips', 'grooveInner', 'grooveOuter'];
  const circles = radii.map((r, i) => ({
    role: roles[i], center: [0, 0], diameter: 2 * r, construction: i < 2,
  }));
  const spokes = Array.from({ length: n }, (_, i) => ({
    vertex: i, guide: i % 2 ? 'valleys' : 'tips',
    direction: i ? { clockwiseFrom: i - 1, degrees: pitch } : { vertical: 'up' },
  }));
  const plan = {
    units: 'mm', names: { sketch: name + ' profile', cut: name + ' pocket' },
    circles, constructionSpokes: spokes, vertices,
    edges: spokes.map(({ vertex }) => [vertex, (vertex + 1) % n]),
    regions: ['starInterior', 'grooveAnnulus'],
  };
  if (observed === undefined) return plan;
  const pair = (p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  const distance = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  if (!observed || !Array.isArray(observed.vertices) || observed.vertices.length !== n + 1 ||
      !Array.from(observed.vertices).every(pair)) throw new Error('Expected an ordered loop including the closing point');
  if (!Array.isArray(observed.rings) || observed.rings.length !== 2 ||
      !Array.from(observed.rings).every((r) => r && pair(r.center) && Number.isFinite(r.radius) && r.radius > 0)) {
    throw new Error('Expected two measured ring centers and radii');
  }
  // Avoid accepting the wrong vertex, a convex polygon or overlapping rings on tiny profiles.
  const toleranceMm = Math.min(0.002, valleyDepth / 8, (ringInner - starOuter) / 8,
    (ringOuter - ringInner) / 8, starInner * Math.sin(Math.PI / points) / 8);
  if (!(toleranceMm > 0)) throw new Error('Insufficient numerical precision');
  const failures = [];
  if (observed.state !== 'defined') failures.push('state');
  const actual = observed.vertices;
  if (distance(actual[0], actual[n]) > toleranceMm) failures.push('closure');
  // Traversal may start at any corner, in either direction. Do not rotate or
  // translate the measured points to force agreement with the intended profile.
  let matches = false;
  for (let start = 0; start < n && !matches; start++) {
    if (distance(actual[0], vertices[start]) > toleranceMm) continue;
    matches = [1, -1].some((direction) => actual.every((v, i) =>
      distance(v, vertices[(start + direction * i + n) % n]) <= toleranceMm));
  }
  if (!matches) failures.push('vertices');
  const rings = observed.rings.slice().sort((a, b) => a.radius - b.radius);
  rings.forEach((ring, i) => {
    if (distance(ring.center, [0, 0]) > toleranceMm || Math.abs(ring.radius - radii[i + 2]) > toleranceMm) {
      failures.push(roles[i + 2]);
    }
  });
  plan.comparison = { matches: !failures.length, failures, toleranceMm };
  return plan;
}

// Plan a flat-bottom radial engraving. Coordinates are millimeters in the tangent plane.
// No browser dependency or CAD side effects.
function spherePattern({ radius, count, depth, ringOuter, ringInner, starOuter, starInner, points = 5, observed }, SEL) {
  const sizes = [radius, depth, ringOuter, ringInner, starOuter, starInner];
  if (!sizes.every((v) => Number.isFinite(v) && v > 0) || !(radius > ringOuter &&
      ringOuter > ringInner && ringInner > starOuter && starOuter > starInner && radius > depth)) {
    throw new Error('Expected positive nested radii and depth less than sphere radius');
  }
  if (!Number.isInteger(count) || count < 2 || count > 360 ||
      !Number.isInteger(points) || points < 3 || points > 64) {
    throw new Error('Expected 2-360 instances and 3-64 star points');
  }
  if (starOuter * Math.cos(Math.PI / points) - starInner <= 8 * Number.EPSILON * starOuter) throw new Error('Star must have concave valleys');
  const floor = radius - depth;
  // A cut stays within its angular sector even at the bottom of the pocket.
  if (Math.atan2(ringOuter, floor) >= Math.PI / count) throw new Error('Adjacent pockets could overlap');
  const sag = (r) => r * (r / radius) / (1 + Math.sqrt(1 - (r / radius) ** 2));
  if (depth <= sag(ringOuter)) throw new Error('Cut does not reach the surface across the entire ring');

  const star = starVertices(starOuter, starInner, points);
  const instances = Array.from({ length: count }, (_, i) => {
    const angle = 2 * Math.PI * i / count;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return { degrees: i * 360 / count, center: [radius * c, radius * s, 0],
      outward: [c, s, 0], right: [-s, c, 0], up: [0, 0, 1] };
  });

  // Integrate the sphere above the flat floor. Substituting z = sqrt(R^2 - r^2)
  // changes the radial area weight r dr into -z dz. Work with sag to avoid
  // subtracting nearly equal large sphere volumes for shallow cuts.
  function meanPenetration(innerSag, outerSag) {
    const span = outerSag - innerSag;
    const sumZ = (radius - innerSag) + (radius - outerSag);
    return ((depth - innerSag) + (depth - outerSag)) / 2 + span * (span / sumZ) / 6;
  }
  const ringArea = Math.PI * (ringOuter - ringInner) * (ringOuter + ringInner);
  const ringRemoved = ringArea * meanPenetration(sag(ringInner), sag(ringOuter));

  // All 2*points triangles from the center to each edge are congruent. Along
  // the first edge interpolate q(t). Radial slices u*q(t) carry weight 2u du,
  // exactly the disk average above. This average is concave in t because each
  // spherical height is concave. Trapezoids bound it below and midpoints above.
  const starArea = points * starOuter * starInner * Math.sin(Math.PI / points);
  function slice(t) {
    const r = Math.hypot(t * star[1][0], (1 - t) * starOuter + t * star[1][1]);
    return meanPenetration(0, sag(r));
  }
  const panels = 256;
  let lower = (slice(0) + slice(1)) / 2;
  let upper = 0;
  for (let i = 0; i < panels; i++) {
    if (i) lower += slice(i / panels);
    upper += slice((i + 0.5) / panels);
  }
  const min = ringRemoved + starArea * (lower / panels);
  const max = ringRemoved + starArea * (upper / panels);
  const { profile, volumeMm3: blank } = sphereProfile({ radius });
  const pad = 32 * Number.EPSILON * blank;
  const afterCuts = (n) => [blank - n * max - pad, blank - n * min + pad];
  const afterSeed = afterCuts(1);
  const remaining = afterCuts(count);
  if (!(remaining[0] > 0 && remaining[0] <= remaining[1] && remaining[1] < afterSeed[0] &&
      afterSeed[0] <= afterSeed[1] && afterSeed[1] < blank)) {
    throw new Error('Sizes outside numerical range');
  }
  const result = {
    units: 'mm',
    profile,
    engraving: { star, ringRadii: [ringInner, ringOuter], depth, instances },
    volumeMm3: { blank, ringRemoved, removedPerCut: [min, max], afterSeed, remaining },
  };
  if (observed !== undefined) {
    result.comparison = compareEngraving(observed, count, afterCuts, SEL);
  }
  return result;
}

// Preserve trailing zeroes in the display text. A rounded reading is compatible
// with an interval of volumes, not necessarily one uniquely resolved cut count.
function compareEngraving(observed, count, afterCuts, SEL) {
  const stages = [['blank', 0], ['afterSeed', 1], ['remaining', count]];
  const keys = observed && typeof observed === 'object' && !Array.isArray(observed) ? Object.keys(observed) : [];
  if (!keys.length || keys.length > stages.length ||
      !stages.slice(0, keys.length).every(([key]) => keys.includes(key))) {
    throw new Error('Supply blank, then afterSeed, then remaining in order without gaps');
  }
  const checks = [];
  for (const [stage, cuts] of stages.slice(0, keys.length)) {
    const raw = observed[stage];
    const match = typeof raw === 'string' && raw.length <= 96 && SEL.volumeMm3.exec(raw);
    if (!match) throw new Error('Expected a cubic millimeter display string for ' + stage);
    const value = Number(match[1].replace(/,/g, ''));
    const decimals = (match[1].split('.')[1] || '').length;
    const halfStep = 0.5 * 10 ** -decimals;
    if (!(value > 0) || !Number.isFinite(value) || value + halfStep === value) {
      throw new Error('Unusable volume or precision for ' + stage);
    }
    // Onshape's kernel reading is not exact (a true 8000 mm3 block reads 7999.99929), so allow
    // one part per million on top of display rounding.
    const slack = halfStep + value * 1e-6;
    const measured = [value - slack, value + slack];
    const overlaps = ([lo, hi]) => measured[0] <= hi && measured[1] >= lo;
    const expected = afterCuts(cuts);
    const adjacent = [cuts - 1, cuts + 1].filter((n) => n >= 0 && overlaps(afterCuts(n)));
    const status = !overlaps(expected) ? 'mismatch' : adjacent.length ? 'ambiguous' : 'consistent';
    checks.push({ stage, cuts, measured, expected, adjacent, status });
  }
  return {
    complete: checks.length === stages.length,
    matches: checks.every((check) => check.status === 'consistent'),
    checks,
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = (input) => spherePattern(input, module.require('./selectors'));
if (typeof module !== 'undefined' && module.exports) module.exports.sphereProfile = sphereProfile;
if (typeof module !== 'undefined' && module.exports) module.exports.starProfile = starProfile;
