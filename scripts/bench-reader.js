// Run with node scripts/bench-reader.js [path to an earlier reader.js]
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const selectors = require('../src/selectors');
const doc = new JSDOM(fs.readFileSync('test/fixtures/part-studio.html', 'utf8')).window.document;
const reader = require('../src/reader')(doc, selectors);
const row = reader.findFeature('Extrude 1');
for (let i = 2; i <= 155; i++) {
  const clone = row.cloneNode(true);
  clone.querySelector(selectors.listItemName).textContent = 'Extrude ' + i;
  row.after(clone);
}
doc.querySelector(selectors.featuresTitle).textContent = 'Features (161)';
const previous = process.argv[2] && require(path.resolve(process.argv[2]))(doc, selectors);
function median(fn) {
  for (let i = 0; i < 8; i++) fn();
  const times = [];
  for (let i = 0; i < 51; i++) {
    const start = performance.now();
    fn();
    times.push(performance.now() - start);
  }
  return times.sort((a, b) => a - b)[25];
}
function compare(key) {
  if (previous) require('node:assert/strict').deepEqual(previous[key](), reader[key]());
  const old = previous && median(previous[key]);
  const ms = median(reader[key]);
  console.log(key, ms.toFixed(3), 'ms', old ? (old / ms).toFixed(2) + 'x vs ' + old.toFixed(3) + ' ms' : '');
}
compare('featuresComplete');
compare('snapshot');
const visible = Array.from(doc.querySelectorAll(selectors.listItem))
  .filter((el) => el.classList.contains(selectors.userFeatureClass) && !el.classList.contains(selectors.rollbackBarClass));
for (const el of visible.slice(24)) el.remove();
console.log('28 of 161 features rendered');
compare('featuresComplete');
