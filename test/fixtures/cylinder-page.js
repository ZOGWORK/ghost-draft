// Synthetic event responses layered over the sanitized reader fixture. No CAD solver.
// Keep UI behavior independent of the production selectors and action implementations.
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';

export function cylinderPage(code, { anchor = true, volume = '785.39816', depthReset = false } = {}) {
  const html = readFileSync('test/fixtures/part-studio.html', 'utf8');
  const { window } = new JSDOM(html, { runScripts: 'outside-only' });
  const doc = window.document;
  const one = (selector) => doc.querySelector(selector);
  const add = (markup) => {
    doc.body.insertAdjacentHTML('beforeend', markup);
    return doc.body.lastElementChild;
  };
  Object.defineProperty(window.HTMLElement.prototype, 'offsetParent', {
    get() { return this.isConnected ? this.parentNode : null; },
  });
  let now = 0;
  window.Date.now = () => now;
  window.setTimeout = (fn, ms) => { now += ms; fn(); };
  const log = { picks: [], names: [], confirms: [], measured: [], errors: [] };
  window.addEventListener('error', (e) => log.errors.push(e.message));
  const toolbar = one('.os-element-toolbar');
  for (const name of ['Center point circle', 'Dimension', 'Coincident']) {
    toolbar.insertAdjacentHTML('beforeend', '<div class="tool" data-bs-original-title="' + name + '"></div>');
  }
  const canvas = add('<canvas></canvas>');
  canvas.getBoundingClientRect = () => ({ left: 20, top: 40, width: 800, height: 400 });
  let tool;
  let sketch;
  const rowName = (row) => row.querySelector('.os-list-item-name');
  const selected = () => Array.from(doc.querySelectorAll('.os-list-item.selected')).map((r) => rowName(r).textContent);
  function appendFeature(template, name) {
    const row = template.cloneNode(true);
    rowName(row).textContent = name;
    one('.ns-rollbackbar-holder').before(row);
    one('.features-title').textContent = 'Features (' + (name === 'Sketch 2' ? 8 : 9) + ')';
    return row;
  }
  function dialog(name, fields, commit) {
    const box = add('<div class="feature-dialog">' + name + ' ' + fields +
      '<button class="ns-dialog-button-ok"></button><button class="ns-dialog-button-cancel"></button></div>');
    box.querySelector('.ns-dialog-button-ok').onclick = () => {
      log.confirms.push(name);
      commit();
      box.remove();
    };
    box.querySelector('.ns-dialog-button-cancel').onclick = () => box.remove();
    return box;
  }
  toolbar.onclick = (e) => {
    tool = e.target.getAttribute('data-bs-original-title').split(' (')[0];
    if (tool === 'Create new sketch') {
      sketch = appendFeature(one('.ns-user-feature'), 'Sketch 2');
      dialog('Sketch 2', 'Sketch plane ' + selected().join(', ') + ' plane', () => {});
    }
    if (tool === 'Extrude') {
      log.extruded = selected();
      const box = dialog('Extrude 2', '<div class="os-param-tabs"><div class="option">New</div><div class="option">Add</div></div>' +
        '<div class="os-parameter-list-item"><label class="os-param-query-list-label">Faces and sketch regions to extrude</label>' +
        '<div class="os-param-selection-list"><span class="os-param-selection-list-entry"></span></div></div>' +
        '<div class="os-parameter-list-item"><span class="os-param-label">Depth</span>' +
        '<input class="os-param-number" value="1 mm"></div>', () => {
        appendFeature(doc.querySelectorAll('.ns-user-feature')[1], 'Extrude 2');
        const heading = one('.os-parts-heading-item');
        const part = heading.nextElementSibling.cloneNode(true);
        rowName(part).textContent = 'Part 2';
        heading.parentElement.append(part);
        rowName(heading).textContent = 'Parts (2)';
      });
      box.querySelector('.os-param-selection-list-entry').textContent = 'Faces of ' + log.extruded[0];
      box.querySelector('.option').onclick = (event) => event.target.classList.add('os-active');
      box.querySelector('input').onchange = (event) => {
        log.depth = event.target.value;
        if (depthReset) event.target.value = '1 mm';
      };
    }
  };
  canvas.onclick = (e) => {
    log.picks.push([tool, e.clientX, e.clientY]);
    if (tool === 'Dimension' && log.picks.filter(([t]) => t === 'Dimension').length === 2) {
      const box = add('<input class="os-canvas-text-edit" value="12 mm">');
      box.onchange = () => { log.diameter = box.value; box.remove(); };
    }
  };
  doc.addEventListener('click', (e) => {
    const row = e.target.closest('.os-list-item');
    if (!row) return;
    const picked = row.classList.toggle('selected');
    if (anchor && picked && tool === 'Coincident' && rowName(row).textContent === 'Origin') {
      sketch.querySelector('.error-overlay').remove();
    }
  });
  doc.addEventListener('contextmenu', (e) => {
    const row = e.target.closest('.os-list-item');
    const menu = add('<li class="context-menu-item">Rename</li>');
    menu.onclick = () => {
      menu.remove();
      const input = doc.createElement('input');
      row.append(input);
      input.onchange = () => {
        log.names.push([rowName(row).textContent, input.value]);
        rowName(row).textContent = input.value;
        input.remove();
      };
    };
  });
  add('<button data-bs-original-title="Display mass and section properties"></button>').onclick = () => {
    log.measured = selected();
    const panel = add('<div class="mass-property-dialog"><button class="ns-dialog-button-cancel"></button>' +
      selected().map((n) => '<li class="os-param-selection-list-entry">' + n + '<span>&times;</span></li>').join('') +
      '<input data-automation-tooltip-text="Volume: ' + volume + ' mm&#179;"></div>');
    panel.querySelector('button').onclick = () => panel.remove();
  };
  window.eval(code);
  return { window, log, api: window.GhostDraft };
}
