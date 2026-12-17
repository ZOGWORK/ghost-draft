import { it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

it('the bundle loads in a page, exposes window.GhostDraft and makes no network calls', () => {
  execFileSync(process.execPath, ['scripts/bundle.js']);
  const code = readFileSync('dist/ghostdraft.inject.js', 'utf8');
  expect(code).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|document\.cookie/);

  const html = readFileSync('test/fixtures/part-studio.html', 'utf8');
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  const result = dom.window.eval(code);
  expect(result).toMatch(/^Ghost Draft \d+\.\d+\.\d+ loaded$/);
  expect(dom.window.GhostDraft.snapshot().tab).toBe('Agent sandbox');
  // Shortening the source must not lose code: every action is still there
  for (const name of ['projectPicks', 'spherePattern', 'sphereProfile', 'previewPlan', 'runPlan', 'planStatus', 'planReport', 'stopPlan', 'newSketch', 'rectangle', 'constrain', 'closeSketch', 'extrude', 'feature', 'describeDialog', 'fill', 'editFeature', 'massProperties']) {
    expect(typeof dom.window.GhostDraft[name]).toBe('function');
  }
});
