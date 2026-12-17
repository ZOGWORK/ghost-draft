/* exported spherePattern */
// Plan a flat-bottom radial engraving. Coordinates are millimeters in the tangent plane.
// No browser dependency or CAD side effects.
function spherePattern({ radius, count, depth, ringOuter, ringInner, starOuter, starInner, points = 5 }) {
  const sizes = [radius, depth, ringOuter, ringInner, starOuter, starInner];
  if (!sizes.every((v) => Number.isFinite(v) && v > 0) || !(radius > ringOuter &&
      ringOuter > ringInner && ringInner > starOuter && starOuter > starInner && radius > depth)) {
    throw new Error('Expected positive nested radii and depth less than sphere radius');
  }
  if (!Number.isInteger(count) || count < 2 || count > 360 ||
      !Number.isInteger(points) || points < 3 || points > 64) {
    throw new Error('Expected 2-360 instances and 3-64 star points');
  }
  if (starInner >= starOuter * Math.cos(Math.PI / points)) throw new Error('Star must have concave valleys');
  const floor = radius - depth;
  // A cut stays within its angular sector even at the bottom of the pocket.
  if (Math.atan2(ringOuter, floor) >= Math.PI / count) throw new Error('Adjacent pockets could overlap');
  const sag = (r) => r * (r / radius) / (1 + Math.sqrt(1 - (r / radius) ** 2));
  if (depth <= sag(ringOuter)) throw new Error('Cut does not reach the surface across the entire ring');

  const star = Array.from({ length: 2 * points }, (_, i) => {
    const a = Math.PI * i / points;
    const r = i % 2 ? starInner : starOuter;
    return [r * Math.sin(a), r * Math.cos(a)];
  });
  star.push(star[0].slice());
  const instances = Array.from({ length: count }, (_, i) => {
    const angle = 2 * Math.PI * i / count;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return { degrees: i * 360 / count, center: [radius * c, radius * s, 0],
      outward: [c, s, 0], right: [-s, c, 0], up: [0, 0, 1] };
  });

  // The sphere recedes monotonically with distance from the tangent point.
  // Bound each removed volume by its projected area times minimum/maximum penetration.
  const starArea = points * starOuter * starInner * Math.sin(Math.PI / points);
  const ringArea = Math.PI * (ringOuter - ringInner) * (ringOuter + ringInner);
  const min = starArea * (depth - sag(starOuter)) + ringArea * (depth - sag(ringOuter));
  const max = starArea * depth + ringArea * (depth - sag(ringInner));
  const blank = 4 * Math.PI * radius ** 3 / 3;
  const remaining = [blank - count * max, blank - count * min];
  if (!remaining.every(Number.isFinite) || !(remaining[0] > 0 && remaining[1] < blank)) {
    throw new Error('Sizes outside numerical range');
  }
  return {
    units: 'mm',
    profile: { from: [0, -radius], through: [radius, 0], to: [0, radius], revolveDegrees: 360 },
    engraving: { star, ringRadii: [ringInner, ringOuter], depth, instances },
    volumeMm3: { blank, remaining },
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = spherePattern;
