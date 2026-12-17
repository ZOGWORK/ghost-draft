/* exported projectPicks */
// Plane-local millimeters (Y up) to viewport-center CSS pixels (Y down).
// Fit only the first two references. Keep the remaining points independent for validation.
function projectPicks(input) {
  'use strict';
  const { viewport, references, targets, marginPx = 0 } = input;
  if (!Number.isFinite(marginPx) || marginPx < 0) throw new Error('Invalid viewport margin');
  const pair = (p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  if (!pair(viewport) || viewport.some((v) => v <= 0)) throw new Error('Invalid viewport size');
  const inside = (p) => pair(p) && Math.abs(p[0]) < viewport[0] / 2 && Math.abs(p[1]) < viewport[1] / 2;
  if (!Array.isArray(references) || references.length < 3 || references.length > 32) {
    throw new Error('Supply 3-32 references including an independent check point');
  }
  for (const ref of references) {
    if (!ref || !pair(ref.mm) || !inside(ref.px)) throw new Error('Invalid or off-screen reference');
  }
  if (!Array.isArray(targets) || !targets.length || targets.length > 1024) throw new Error('Supply 1-1024 targets');
  const [a, b] = references;
  const dx = b.mm[0] - a.mm[0];
  const dy = b.mm[1] - a.mm[1];
  const u = b.px[0] - a.px[0];
  const v = b.px[1] - a.px[1];
  const length = Math.hypot(dx, dy);
  const pixels = Math.hypot(u, v);
  const pxPerMm = pixels / length;
  if (!(length > 0 && pixels >= 50 && pxPerMm > 0 && Number.isFinite(pxPerMm))) {
    throw new Error('Use distinct references at least 50 pixels apart');
  }

  // Rotation and uniform scale with screen Y inverted. No shear or perspective.
  const c = (u * (dx / length) - v * (dy / length)) / length;
  const s = (v * (dx / length) + u * (dy / length)) / length;
  function project([x, y]) {
    const h = x - a.mm[0];
    const k = y - a.mm[1];
    return [a.px[0] + c * h + s * k, a.px[1] + s * h - c * k];
  }

  let maxErrorPx = 0;
  let span = 0;
  for (const ref of references.slice(2)) {
    const [x, y] = project(ref.mm);
    const error = Math.hypot(x - ref.px[0], y - ref.px[1]);
    if (!(error <= 1.5)) throw new Error('Reference mismatch. Recheck orientation, zoom and point identity');
    maxErrorPx = Math.max(maxErrorPx, error);
    const distance = Math.abs((x - a.px[0]) * (v / pixels) - (y - a.px[1]) * (u / pixels));
    span = Math.max(span, distance);
  }
  if (!(span >= 25)) throw new Error('Use a third reference at least 25 pixels away from the baseline');
  const picks = [];
  for (const target of targets) {
    if (!pair(target)) throw new Error('Invalid target at index ' + picks.length);
    const pick = project(target);
    if (!inside(pick) || pick.some((v, i) => viewport[i] / 2 - Math.abs(v) <= marginPx)) {
      throw new Error('Target outside viewport or inside reserved margin at index ' + picks.length);
    }
    picks.push(pick);
  }
  return { pxPerMm, maxErrorPx, picks };
}

if (typeof module !== 'undefined' && module.exports) module.exports = projectPicks;
