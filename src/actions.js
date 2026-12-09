/*
 * Ghost Draft modelling actions: drive the Onshape UI from inside the page, then check the result.
 *
 * Every action
 *   - finds what it presses by reading the page (tooltip, row name, dialog label), never fixed positions;
 *   - dispatches the full pointer/mouse sequence a real press makes (Onshape menus ignore a bare click());
 *   - returns { ok, made, snapshot, ... } where `made` lists the feature rows that appeared and `ok` is true
 *     only when exactly the expected new features are in the tree with no error flag.
 *
 * Sketch geometry is drawn at canvas positions given in CSS pixels from the viewport centre, so call
 * newSketch() first (it sets the plane's named view); exact sizes come from typed dimensions, not from
 * where the pointer landed.
 */
/* exported createActions */
function createActions(doc, win, SEL, reader) {
  'use strict';

  const sleep = (ms) => new Promise((resolve) => win.setTimeout(resolve, ms));

  async function waitFor(check, timeout = 8000, step = 150) {
    const end = Date.now() + timeout;
    for (;;) {
      const v = check();
      if (v) return v;
      if (Date.now() > end) return null;
      await sleep(step);
    }
  }

  function visible(el) {
    return !!(el && (el.offsetParent || el.getClientRects().length));
  }

  // ---------- input primitives ----------

  function mouseEvent(type, init) {
    const Ctor = type.startsWith('pointer') && win.PointerEvent ? win.PointerEvent : win.MouseEvent;
    return new Ctor(type, init);
  }

  /** A full press (over, move, down, up, click) on an element, or at a point inside it. */
  function press(el, opts = {}) {
    if (!el) throw new Error('press: nothing to press');
    const r = el.getBoundingClientRect();
    const x = opts.x !== undefined ? opts.x : r.left + r.width / 2;
    const y = opts.y !== undefined ? opts.y : r.top + r.height / 2;
    // Dispatch on the element itself: the topmost node at that point is often an SVG <use> inside a
    // toolbar button, and some tools (Boolean) ignore presses that start there.
    const target = opts.target || el;
    const base = {
      bubbles: true, cancelable: true, composed: true, view: win, clientX: x, clientY: y,
      button: opts.button || 0, pointerId: 1, pointerType: 'mouse', isPrimary: true,
      shiftKey: !!opts.shift, ctrlKey: !!opts.ctrl,
    };
    const down = Object.assign({}, base, { buttons: opts.button === 2 ? 2 : 1 });
    const up = Object.assign({}, base, { buttons: 0 });
    for (const t of ['pointerover', 'mouseover', 'pointermove', 'mousemove', 'pointerdown', 'mousedown']) {
      target.dispatchEvent(mouseEvent(t, down));
    }
    for (const t of ['pointerup', 'mouseup']) target.dispatchEvent(mouseEvent(t, up));
    if (opts.button === 2) target.dispatchEvent(mouseEvent('contextmenu', up));
    else target.dispatchEvent(mouseEvent('click', up));
    return target;
  }

  function key(k, mods = {}) {
    const target = doc.activeElement || doc.body;
    const codes = { Escape: 27, Enter: 13, Tab: 9 };
    const keyCode = codes[k] || k.toUpperCase().charCodeAt(0);
    const code = k.length === 1 ? (/\d/.test(k) ? 'Digit' + k : 'Key' + k.toUpperCase()) : k;
    for (const t of ['keydown', 'keypress', 'keyup']) {
      target.dispatchEvent(
        new win.KeyboardEvent(t, Object.assign({ key: k, code, keyCode, which: keyCode, bubbles: true, cancelable: true }, mods)),
      );
    }
  }

  /** Type a value into an Angular-bound input and commit it with Enter. */
  async function setField(input, value) {
    input.focus();
    const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set;
    setter.call(input, value);
    input.dispatchEvent(new win.Event('input', { bubbles: true }));
    input.dispatchEvent(new win.Event('change', { bubbles: true }));
    for (const t of ['keydown', 'keypress', 'keyup']) {
      input.dispatchEvent(new win.KeyboardEvent(t, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    }
    await sleep(600);
  }

  // ---------- finding things ----------

  function tool(name) {
    const el = Array.from(doc.querySelectorAll(SEL.toolbarTool.split(' ').pop()))
      .filter(visible)
      .find((t) => reader.toolName(reader.tooltip(t)) === name);
    if (!el) throw new Error('No toolbar tool named "' + name + '" is showing');
    return el;
  }

  function byTooltip(text) {
    return Array.from(doc.querySelectorAll('[' + SEL.tooltipAttrs.slice(0, 3).join('],[') + ']')).find(
      (e) => reader.tooltip(e) === text,
    );
  }

  function rowLabel(name) {
    const all = Array.from(doc.querySelectorAll(SEL.listItem));
    const row = all.find((el) => reader.text(el.querySelector(SEL.listItemName)) === name);
    if (!row) throw new Error('No row named "' + name + '" in the feature or part list (long lists: filter first)');
    return row.querySelector(SEL.listItemLabel) || row;
  }

  /** The scrolling box around the feature and part list, or null when it all fits. */
  function listScroller() {
    let el = doc.querySelector(SEL.listItem);
    while (el && el !== doc.body) {
      const style = win.getComputedStyle(el);
      if (el.scrollHeight > el.clientHeight + 5 && /(auto|scroll)/.test(style.overflowY)) return el;
      el = el.parentElement;
    }
    return null;
  }

  /**
   * rowLabel for a row that may be scrolled out of the page: the list is virtualized, so only rows near
   * the visible part exist. Steps the list from the top until the row appears.
   */
  async function revealRow(name) {
    try {
      return rowLabel(name);
    } catch (missing) {
      const box = listScroller();
      if (!box) throw missing;
      for (let top = 0; top <= box.scrollHeight; top += Math.max(100, box.clientHeight * 0.8)) {
        box.scrollTop = top;
        box.dispatchEvent(new win.Event('scroll'));
        await sleep(300);
        try {
          return rowLabel(name);
        } catch {
          // not rendered at this scroll position yet
        }
      }
      throw missing;
    }
  }

  function openDialog() {
    return Array.from(doc.querySelectorAll(SEL.featureDialog)).find(
      (d) => visible(d) && !d.matches(SEL.massDialog),
    );
  }

  function dialogText() {
    const d = openDialog();
    return d ? reader.text(d) : null;
  }

  /**
   * The element holding a dialog parameter, found by its label. `label` is the exact text, a RegExp, or
   * a list of either (Onshape words some labels differently by context, e.g. "Parts, surfaces, or curves
   * to split").
   */
  function dialogParam(label) {
    const d = openDialog();
    if (!d) throw new Error('No feature dialog is open');
    const wanted = [].concat(label);
    const l = Array.from(d.querySelectorAll(SEL.dialogLabel)).find((e) =>
      wanted.some((w) => (w instanceof RegExp ? w.test(reader.text(e)) : reader.text(e) === w)),
    );
    if (!l) throw new Error('No field labelled ' + wanted.join(' / ') + ' in the open dialog');
    return l.closest(SEL.dialogParamItem) || l.parentElement;
  }

  function viewport() {
    const c = Array.from(doc.querySelectorAll(SEL.viewport)).filter(visible).sort(
      (a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight,
    )[0];
    if (!c) throw new Error('No 3D viewport found');
    const r = c.getBoundingClientRect();
    return { el: c, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
  }

  function move(vp, x, y) {
    const init = { bubbles: true, cancelable: true, view: win, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true };
    vp.el.dispatchEvent(mouseEvent('pointermove', init));
    vp.el.dispatchEvent(mouseEvent('mousemove', init));
  }

  /** Press the viewport at a point given in px from its centre, moving the pointer there first. */
  async function pressCanvas(vp, dx, dy) {
    const x = vp.cx + dx;
    const y = vp.cy + dy;
    move(vp, x, y);
    await sleep(120);
    press(vp.el, { x, y, target: vp.el });
    await sleep(250);
  }

  // ---------- result checking ----------

  /**
   * Deselect everything. Onshape selections accumulate (pressing a part adds it to the selection), and the
   * Escape key does not clear them while focus is elsewhere, so selected rows are pressed again to toggle
   * them off until none is left.
   */
  async function clearSelection() {
    for (let i = 0; i < 3; i++) {
      const selected = Array.from(doc.querySelectorAll(SEL.listItem + '.' + SEL.selectedClass));
      if (!selected.length) return true;
      for (const r of selected) {
        press(r.querySelector(SEL.listItemLabel) || r);
        await sleep(200);
      }
    }
    return !doc.querySelector(SEL.listItem + '.' + SEL.selectedClass);
  }

  function userNames() {
    return reader.userFeatures().map((f) => f.name);
  }

  /**
   * Wait for the new feature row, then judge the result. `expectParts(before, after)` optionally checks the
   * part count, because a feature can regenerate without error and still do nothing useful.
   */
  async function settle(before, expectPrefix, extra = {}, expectParts = null, partsBefore = null) {
    const made = await waitFor(() => {
      const now = reader.userFeatures().filter((f) => !before.includes(f.name));
      return now.length ? now : null;
    }, 10000);
    await sleep(400);
    const fresh = reader.userFeatures().filter((f) => !before.includes(f.name));
    const bad = fresh.filter((f) => f.error || f.warning);
    const named = fresh.filter((f) => !expectPrefix || f.name.indexOf(expectPrefix) === 0);
    const partsAfter = reader.partCount();
    const partsOk = !expectParts || expectParts(partsBefore, partsAfter);
    const ok = !!made && fresh.length === 1 && named.length === 1 && !bad.length && !openDialog() && partsOk;
    return Object.assign(
      {
        ok,
        made: fresh.map((f) => f.name + (f.error ? ' [error: ' + f.message + ']' : f.warning ? ' [warning: ' + f.message + ']' : '')),
        partsBefore,
        partsAfter,
        snapshot: reader.snapshot(),
      },
      extra,
    );
  }

  async function confirmDialog() {
    const d = openDialog();
    if (!d) throw new Error('No feature dialog to confirm');
    press(d.querySelector(SEL.dialogOk));
    await waitFor(() => !openDialog(), 8000);
  }

  async function cancelDialog() {
    const d = openDialog();
    if (d) press(d.querySelector(SEL.dialogCancel));
    await waitFor(() => !openDialog(), 5000);
  }

  // ---------- tabs ----------

  /** Insert a new Part Studio tab and rename it. Asks nothing: the agent must have the user's OK first. */
  async function createPartStudio(name) {
    if (reader.findTab(name)) return { ok: false, reason: 'A tab named "' + name + '" already exists' };
    const before = reader.tabs().map((t) => t.name);
    press(doc.querySelector(SEL.addTabButton));
    const item = await waitFor(() =>
      Array.from(doc.querySelectorAll(SEL.menuItem)).find((e) => visible(e) && reader.text(e) === SEL.createPartStudioText),
    );
    if (!item) return { ok: false, reason: 'The Insert new tab menu did not show "Create Part Studio"' };
    press(item);
    const created = await waitFor(() => reader.tabs().find((t) => t.active && !before.includes(t.name)), 15000);
    if (!created) return { ok: false, reason: 'No new active tab appeared' };
    const renamed = await renameTab(created.name, name);
    return Object.assign(renamed, { created: created.name });
  }

  async function renameTab(from, to) {
    const tab = reader.findTab(from);
    if (!tab) return { ok: false, reason: 'No tab named "' + from + '"' };
    press(tab.querySelector(SEL.tabName), { button: 2 });
    const item = await waitFor(() =>
      Array.from(doc.querySelectorAll(SEL.contextMenuItem)).find((e) => visible(e) && reader.text(e) === 'Rename'),
    );
    if (!item) return { ok: false, reason: 'The tab menu had no Rename item' };
    press(item.firstElementChild || item);
    const input = await waitFor(() => {
      const i = doc.querySelector(SEL.renameTabInput);
      return visible(i) ? i : null;
    });
    if (!input) return { ok: false, reason: 'The tab name box did not open' };
    await setField(input, to);
    const done = await waitFor(() => reader.findTab(to));
    return { ok: !!done, tabs: reader.tabs() };
  }

  // ---------- sketches ----------

  /** Start a sketch on a plane picked by name from the feature list (Top, Front, Right or any plane). */
  let sketchBefore = null;

  async function newSketch(plane) {
    await clearSelection();
    sketchBefore = userNames();
    press(await revealRow(plane));
    await sleep(300);
    press(tool('Create new sketch'));
    const d = await waitFor(() => openDialog());
    const txt = d ? reader.text(d) : '';
    const onPlane = new RegExp('Sketch plane\\s*' + plane.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(txt);
    if (!onPlane) await cancelDialog();
    else viewFor(plane);
    await sleep(900);
    return { ok: onPlane, dialog: txt };
  }

  /**
   * Look straight at a default plane through its named view (Top, Front, Right), so canvas offsets map to
   * sketch directions and two sketches on the same plane share one camera. Other planes fall back to "n",
   * which must then be pressed only once: pressed again it flips to the far side of the plane.
   */
  function viewFor(plane) {
    const v = SEL.namedViews[plane];
    if (!v) {
      key('n');
      return;
    }
    const target = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : doc.body;
    for (const t of ['keydown', 'keyup']) {
      target.dispatchEvent(
        new win.KeyboardEvent(t, { key: v.key, code: v.code, keyCode: v.keyCode, which: v.keyCode, shiftKey: true, bubbles: true, cancelable: true }),
      );
    }
  }

  async function dimension(vp, at, place, value) {
    const dim = tool(SEL.sketchTools.dimension);
    if (!dim.classList.contains('is-active')) press(dim);
    await sleep(250);
    await pressCanvas(vp, at[0], at[1]);
    await pressCanvas(vp, place[0], place[1]);
    const box = await waitFor(() => {
      const b = doc.querySelector(SEL.canvasValueBox);
      return visible(b) ? b : null;
    }, 3000);
    if (!box) {
      key('Escape');
      await sleep(200);
      return { ok: false, value, reason: 'No value box opened: the press missed the geometry' };
    }
    const measured = box.value;
    await setField(box, value);
    const closed = !visible(doc.querySelector(SEL.canvasValueBox));
    return { ok: closed, value, measured };
  }

  /** Screen scale of the current view, from a drawn length in px and Onshape's measured value in mm. */
  function pxPerMm(px, measured) {
    const mm = parseFloat(measured);
    return mm > 0 ? px / mm : null;
  }

  /** The open sketch's row state: 'error: <message>', 'underdefined', or 'defined'. */
  async function sketchState() {
    const d = openDialog();
    const name = d && (/^(Sketch \d+)/.exec(reader.text(d)) || [])[1];
    if (!name) return null;
    const find = () => reader.features().find((x) => x.name === name);
    if (!find()) {
      try {
        await revealRow(name);
      } catch {
        return null;
      }
    }
    const f = find();
    if (!f) return null;
    if (f.error) return 'error: ' + f.message;
    return f.states.includes('underdefined') ? 'underdefined' : 'defined';
  }

  /**
   * Apply a sketch constraint tool (SEL.constraints) to picks, in the order the tool expects. A pick is a
   * viewport point [dx, dy] in px from the centre (on the curve or point to constrain) or a row name from
   * the feature list, such as 'Origin' or 'Front'.
   *
   * ok is false when the sketch can no longer be solved afterwards; the constraint is then undone. Onshape
   * accepts a constraint that is redundant but consistent without complaint, so ok does not prove the
   * constraint was new: check state ('defined' once nothing can move).
   */
  async function constrain(name, picks) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    if (!SEL.constraints.includes(name)) return { ok: false, reason: 'Unknown constraint "' + name + '"' };
    const vp = viewport();
    const t = tool(name);
    if (!t.classList.contains('is-active')) press(t);
    await sleep(300);
    // Canvas picks first, then rows: pressing in the viewport scrolls the (virtualized) feature list back
    // to the sketch, which takes a row revealed earlier out of the page again.
    for (const p of picks) if (typeof p !== 'string') await pressCanvas(vp, p[0], p[1]);
    for (const p of picks) {
      if (typeof p === 'string') {
        press(await revealRow(p));
        await sleep(400);
      }
    }
    await sleep(500);
    key('Escape');
    await sleep(300);
    const state = await sketchState();
    if (state && state.indexOf('error') === 0) {
      // An over-constrained sketch cannot be solved; undo this constraint so the sketch stays usable.
      press(tool('Undo'));
      await sleep(900);
      return { ok: false, constraint: name, state, undone: true, stateAfterUndo: await sketchState() };
    }
    return { ok: !!state, constraint: name, state };
  }

  function withUnits(v) {
    return typeof v === 'number' ? v + ' mm' : String(v);
  }

  /**
   * Model coordinates [x, y, z] in mm of the sketch point under a viewport press, read from Onshape's
   * selection readout ("Point: 0.000mm 19.060mm -24.919mm"). Presses the point again afterwards to
   * deselect it, since selections in a sketch accumulate. null when the press did not select exactly one
   * point.
   */
  async function pointAt(vp, x, y) {
    await pressCanvas(vp, x, y);
    const readout = () => reader.text(doc.querySelector(SEL.selectionReadout));
    const text = await waitFor(() => (/^Point:/.test(readout()) ? readout() : null), 2500);
    await pressCanvas(vp, x, y);
    await sleep(300);
    if (!text) return null;
    const nums = (text.match(/-?[\d.]+(?=\s*mm)/g) || []).map(Number);
    return nums.length === 3 ? nums : null;
  }

  /**
   * Where the Origin is on screen, from two drawn points: their model coordinates give a signed px-per-mm
   * for each screen axis (whatever the plane), and from those the Origin's position. null if a read fails.
   */
  async function locateOrigin(vp, p, q) {
    const a = await pointAt(vp, p[0], p[1]);
    const b = a && (await pointAt(vp, q[0], q[1]));
    if (!a || !b) return null;
    // On a default plane one coordinate is the same for every point; the other two map to the screen axes.
    const moved = [0, 1, 2].filter((i) => Math.abs(b[i] - a[i]) > 1e-6);
    if (moved.length !== 2) return null;
    // Top shows X across and Y up, Front X and Z, Right Y and Z: the lower axis runs across the screen.
    const [hx, vy] = moved;
    const sx = (q[0] - p[0]) / (b[hx] - a[hx]);
    const sy = (q[1] - p[1]) / (b[vy] - a[vy]);
    return { x: p[0] - a[hx] * sx, y: p[1] - a[vy] * sy, sx, sy, pxPerMm: Math.abs(sx) };
  }

  /**
   * Corner rectangle with typed width and height.
   * at: bottom-left corner in px from the viewport centre (x right, y down). size: on-screen size before
   * the dimensions set it. Draw it near the final size (size = [width, height] times pxPerMm from an
   * earlier action on the same view) so the edges barely move when the values are typed.
   * anchor: 'origin' then makes the bottom-left corner coincident with the Origin; with the two
   * dimensions that leaves the sketch fully defined (state 'defined', checked into ok).
   */
  async function rectangle({ width, height, at = [-300, 150], size = [180, 90], anchor }) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const vp = viewport();
    const [ax, ay] = at;
    press(tool(SEL.sketchTools.rectangle));
    await sleep(300);
    await pressCanvas(vp, ax, ay);
    for (let i = 1; i <= 6; i++) move(vp, vp.cx + ax + (i * size[0]) / 6, vp.cy + ay - (i * size[1]) / 6);
    await pressCanvas(vp, ax + size[0], ay - size[1]);
    key('Escape');
    await sleep(300);
    const dims = [];
    // Press the edges a third of the way along, not at their midpoints: a midpoint can sit exactly on a
    // plane's edge-on line through the origin, and the Dimension tool then grabs the plane instead.
    const wx = ax + size[0] / 3;
    const hy = ay - size[1] / 3;
    let w = null;
    let scale = null;
    if (width !== undefined) {
      w = await dimension(vp, [wx, ay], [wx, ay + 60], withUnits(width));
      if (w.ok) scale = pxPerMm(size[0], w.measured);
      dims.push(w);
    }
    // Setting the width moved the left edge, the right edge, or both by half; it is not known which.
    const shift = w && w.ok && scale && typeof width === 'number' ? (parseFloat(w.measured) - width) * scale : 0;
    const tries = shift ? [0, shift, -shift, shift / 2, -shift / 2] : [0];
    if (height !== undefined) {
      let h = null;
      for (const dx of tries) {
        h = await dimension(vp, [ax + dx, hy], [ax + dx - 70, hy], withUnits(height));
        if (h.ok) break;
      }
      dims.push(h);
    }
    key('Escape');
    await sleep(300);
    let anchored = null;
    if (anchor === 'origin') {
      for (const dx of tries) {
        anchored = await constrain('Coincident', [[ax + dx, ay], SEL.origin]);
        if (anchored.ok && anchored.state === 'defined') break;
      }
    }
    const state = await sketchState();
    return {
      ok: dims.every((d) => d && d.ok) && (!anchored || anchored.ok) && (anchor !== 'origin' || state === 'defined'),
      dimensions: dims,
      anchored,
      state,
      pxPerMm: scale,
    };
  }

  /**
   * Centre-point circle. at: centre in px from the viewport centre. diameter: typed value (leave it out to
   * size the circle by a constraint such as Equal or Tangent instead). anchor: 'origin' makes the centre
   * coincident with the Origin (applied last).
   */
  async function circle({ diameter, at = [0, 0], radiusPx = 60, anchor }) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const vp = viewport();
    const [x, y] = at;
    press(tool(SEL.sketchTools.circle));
    await sleep(300);
    await pressCanvas(vp, x, y);
    for (let i = 1; i <= 5; i++) move(vp, vp.cx + x + (i * radiusPx) / 5, vp.cy + y);
    await pressCanvas(vp, x + radiusPx, y);
    key('Escape');
    await sleep(300);
    const dims = [];
    if (diameter !== undefined) {
      // Press the edge at 45 degrees and drop the label a fixed 40 px further out: a label placed close to
      // a small circle lands back on it and the value box never opens.
      const k = radiusPx * Math.SQRT1_2;
      const out = (radiusPx + 40) * Math.SQRT1_2;
      dims.push(await dimension(vp, [x + k, y - k], [x + out, y - out], withUnits(diameter)));
    }
    key('Escape');
    await sleep(300);
    const anchored = anchor === 'origin' ? await constrain('Coincident', [[x, y], SEL.origin]) : null;
    // The view does not move while sketching, so this scale lets a later viewport pick (an edge for a
    // fillet, say) be computed from the typed sizes instead of guessed from a screenshot.
    const scale = dims[0] && dims[0].ok ? pxPerMm(2 * radiusPx, dims[0].measured) : null;
    return {
      ok: dims.every((d) => d.ok) && (!anchored || anchored.ok),
      dimensions: dims,
      anchored,
      state: await sketchState(),
      pxPerMm: scale,
    };
  }

  /** Line between two canvas points, with an optional typed length. */
  async function line({ from, to, length }) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const vp = viewport();
    press(tool(SEL.sketchTools.line));
    await sleep(300);
    await pressCanvas(vp, from[0], from[1]);
    for (let i = 1; i <= 5; i++) move(vp, vp.cx + from[0] + ((to[0] - from[0]) * i) / 5, vp.cy + from[1] + ((to[1] - from[1]) * i) / 5);
    await pressCanvas(vp, to[0], to[1]);
    key('Escape');
    await sleep(300);
    if (length === undefined) return { ok: true, dimensions: [] };
    const mx = (from[0] + to[0]) / 2;
    const my = (from[1] + to[1]) / 2;
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    const nx = -(to[1] - from[1]) / len;
    const ny = (to[0] - from[0]) / len;
    const d = await dimension(vp, [mx, my], [mx + 50 * nx, my + 50 * ny], withUnits(length));
    key('Escape');
    await sleep(300);
    return { ok: d.ok, dimensions: [d] };
  }

  /** 3-point arc: start, end, then a point the arc passes through. Optional typed radius. */
  async function arc({ from, to, through, radius }) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const vp = viewport();
    press(tool(SEL.sketchTools.arc));
    await sleep(300);
    await pressCanvas(vp, from[0], from[1]);
    await pressCanvas(vp, to[0], to[1]);
    await pressCanvas(vp, through[0], through[1]);
    key('Escape');
    await sleep(300);
    if (radius === undefined) return { ok: true, dimensions: [] };
    const d = await dimension(vp, through, [through[0] * 1.3, through[1] * 1.3], withUnits(radius));
    key('Escape');
    return { ok: d.ok, dimensions: [d] };
  }

  /** Spline through canvas points; finished with Escape. */
  async function spline({ points }) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const vp = viewport();
    press(tool(SEL.sketchTools.spline));
    await sleep(300);
    for (const p of points) await pressCanvas(vp, p[0], p[1]);
    key('Escape');
    await sleep(300);
    key('Escape');
    return { ok: true };
  }

  /** Accept the open sketch and check it landed in the feature tree. */
  async function closeSketch() {
    const before = sketchBefore || [];
    sketchBefore = null;
    await confirmDialog();
    return settle(before, 'Sketch');
  }

  // ---------- features ----------

  async function chooseOption(text) {
    const d = openDialog();
    const el = Array.from(d.querySelectorAll('*')).find(
      (e) => visible(e) && e.childElementCount === 0 && reader.text(e) === text,
    );
    if (!el) throw new Error('No option "' + text + '" in the open dialog');
    press(el);
    await sleep(300);
  }

  function entries(param) {
    return Array.from(param.querySelectorAll(SEL.selectionEntry)).map((e) => reader.text(e).replace(/\s*×$/, ''));
  }

  /**
   * Put feature-list or part-list rows into a dialog's selection field, and only those rows.
   * - The field is pressed until Onshape marks it as the one receiving picks.
   * - Rows already in the field are not pressed again (pressing a picked row removes it).
   * - Entries Onshape pre-filled from the current selection but that were not asked for are removed.
   * Planes show up as "<name> plane". Throws when a pick does not land.
   */
  async function pickInto(label, rows) {
    const want = [].concat(rows);
    const param = dialogParam(label);
    const list = param.querySelector(SEL.selectionList) || param;
    const focused = () => !!param.querySelector('.' + SEL.selectionFocusClass) || param.classList.contains(SEL.selectionFocusClass);
    for (let i = 0; i < 3 && !focused(); i++) {
      press(list);
      await sleep(300);
    }
    const isWanted = (entry) => want.some((r) => entry === r || entry === r + ' plane');
    for (const e of Array.from(param.querySelectorAll(SEL.selectionEntry))) {
      if (!isWanted(reader.text(e).replace(/\s*×$/, ''))) {
        press(e.querySelector(SEL.selectionEntryDelete) || e);
        await sleep(300);
      }
    }
    for (const r of want) {
      const has = () => entries(param).some((e) => e === r || e === r + ' plane');
      if (has()) continue;
      press(await revealRow(r));
      if (!(await waitFor(has, 3000))) throw new Error('Picking "' + r + '" into ' + [].concat(label).join(' / ') + ' did not land');
    }
    return entries(param);
  }

  async function setNumber(label, value) {
    const input = dialogParam(label).querySelector(SEL.numberField);
    if (!input) throw new Error('Field "' + label + '" has no number box');
    await setField(input, withUnits(value));
    // Onshape's read-back of the committed value, e.g. "Radius: 2 mm"
    return input.getAttribute(SEL.automationText) || input.value;
  }

  /** Extrude a sketch by name. operation: New, Add, Remove or Intersect. */
  /** Onshape's preview notices that are showing now, as text. */
  function notices() {
    return Array.from(doc.querySelectorAll(SEL.noticeMessage)).filter(visible).map((e) => reader.text(e));
  }

  /** Press the open dialog's direction arrow (the one beside the end type). */
  async function flipDirection() {
    const d = openDialog();
    const use = d && Array.from(d.querySelectorAll('use')).find(
      (u) => (u.getAttribute('href') || u.getAttribute('xlink:href')) === SEL.flipDirectionIcon,
    );
    if (!use) throw new Error('No direction arrow in the open dialog');
    press(use.parentElement.closest('[class*="button"]') || use.parentElement);
    await sleep(1200);
  }

  /**
   * Extrude a sketch by name. operation: New, Add, Remove or Intersect. scope: parts the Add/Remove/Intersect
   * acts on (Onshape: "Merge scope"); a Remove without one fails with "No merge scope selected."
   * flip: true to extrude the other way. For Remove and Intersect, when Onshape's preview says the tools
   * and targets do not intersect, the direction is flipped once by itself (a sketch on a plane under a
   * part cuts away from it by default); ok stays false if the notice is still there.
   */
  async function extrude({ sketch, depth, operation, scope, flip }) {
    await clearSelection();
    const before = userNames();
    const partsBefore = reader.partCount();
    press(await revealRow(sketch));
    await sleep(300);
    press(tool('Extrude'));
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Extrude dialog did not open' };
    if (operation) await chooseOption(operation);
    const set = await setNumber('Depth', depth);
    const scopePicked = scope ? await pickInto('Merge scope', scope) : [];
    let flipped = false;
    if (flip) {
      await flipDirection();
      flipped = true;
    }
    await sleep(1200);
    const misses = () => notices().some((n) => SEL.noIntersectPattern.test(n));
    if (!flip && (operation === 'Remove' || operation === 'Intersect') && misses()) {
      await flipDirection();
      flipped = true;
    }
    const notice = notices();
    const missed = misses();
    await confirmDialog();
    // "New" must add a part. With no operation given Onshape picks one itself (Add when the extrude
    // touches an existing part), so the part count is not checked then.
    const result = await settle(
      before, 'Extrude', { depth: set, scopePicked, flipped, notice },
      operation === 'New' ? (b, a) => a > b : null, partsBefore,
    );
    if (missed) result.ok = false;
    return result;
  }

  /**
   * Revolve a sketch a full turn about an axis picked in the viewport (px from centre), for example a
   * construction line drawn in the same sketch. Onshape's default revolve type is a full turn.
   */
  async function revolve({ sketch, axisAt }) {
    await clearSelection();
    const before = userNames();
    press(await revealRow(sketch));
    await sleep(300);
    press(tool('Revolve'));
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Revolve dialog did not open' };
    const axis = dialogParam('Revolve axis');
    press(axis.querySelector(SEL.selectionList) || axis);
    await sleep(300);
    await pressCanvas(viewport(), axisAt[0], axisAt[1]);
    const axisPicked = entries(axis);
    await confirmDialog();
    return settle(before, 'Revolve', { axisPicked });
  }

  /** Mirror parts about a plane, both picked from the lists by name. */
  async function mirror({ parts, plane }) {
    await clearSelection();
    const before = userNames();
    const partsBefore = reader.partCount();
    press(tool('Mirror'));
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Mirror dialog did not open' };
    const picked = await pickInto('Entities to mirror', parts);
    const planePicked = await pickInto('Mirror plane', plane);
    await confirmDialog();
    return settle(before, 'Mirror', { picked, planePicked }, (b, a) => a > b, partsBefore);
  }

  /** Split parts with a plane, both picked from the lists by name. */
  async function split({ parts, plane }) {
    await clearSelection();
    const before = userNames();
    const partsBefore = reader.partCount();
    press(tool('Split'));
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Split dialog did not open' };
    const picked = await pickInto([/^Parts.* to split$/], parts);
    const toolPicked = await pickInto('Entity to split with', plane);
    await confirmDialog();
    return settle(before, 'Split', { picked, toolPicked }, (b, a) => a > b, partsBefore);
  }

  /** Boolean the named parts. operation: Union, Subtract or Intersect. */
  async function boolean({ parts, operation = 'Union', targets }) {
    await clearSelection();
    const before = userNames();
    const partsBefore = reader.partCount();
    press(tool('Boolean'));
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Boolean dialog did not open' };
    if (operation !== 'Union') await chooseOption(operation);
    const picked = await pickInto('Tools', parts);
    const targetPicked = targets ? await pickInto('Targets', targets) : [];
    await confirmDialog();
    return settle(
      before, 'Boolean', { picked, targetPicked },
      operation === 'Union' ? (b, a) => a < b : null, partsBefore,
    );
  }

  /** Fillet edges picked in the viewport (px from centre) with a typed radius. */
  async function fillet({ edgesAt, radius }) {
    await clearSelection();
    const before = userNames();
    press(tool('Fillet'));
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Fillet dialog did not open' };
    const vp = viewport();
    for (const p of edgesAt) await pressCanvas(vp, p[0], p[1]);
    const set = await setNumber('Radius', radius);
    await confirmDialog();
    return settle(before, 'Fillet', { radius: set });
  }

  /**
   * Shell. With `parts` it uses Onshape's Hollow mode (parts picked from the part list, no viewport pick);
   * with `faceAt` it removes the face under that viewport point (px from centre).
   */
  async function shell({ parts, faceAt, thickness }) {
    await clearSelection();
    const before = userNames();
    press(tool('Shell'));
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Shell dialog did not open' };
    let picked = [];
    if (parts) {
      press(dialogParam('Hollow').querySelector('input') || dialogParam('Hollow'));
      await waitFor(() => {
        try {
          return dialogParam('Parts to hollow');
        } catch {
          return null;
        }
      }, 3000);
      picked = await pickInto('Parts to hollow', parts);
    } else {
      const vp = viewport();
      await pressCanvas(vp, faceAt[0], faceAt[1]);
    }
    const set = await setNumber('Shell thickness', thickness);
    await confirmDialog();
    return settle(before, 'Shell', { picked, thickness: set });
  }

  /** Rename a feature through its row's context menu. */
  async function renameFeature(from, to) {
    press(await revealRow(from), { button: 2 });
    const item = await waitFor(() =>
      Array.from(doc.querySelectorAll(SEL.contextMenuItem)).find((e) => visible(e) && /^Rename/.test(reader.text(e))),
    );
    if (!item) return { ok: false, reason: 'The feature menu had no Rename item' };
    press(item.firstElementChild || item);
    const input = await waitFor(() => {
      const a = doc.activeElement;
      return a && a.tagName === 'INPUT' && visible(a) ? a : null;
    });
    if (!input) return { ok: false, reason: 'No name box opened' };
    await setField(input, to);
    const done = await waitFor(() => reader.features().find((f) => f.name === to));
    return { ok: !!done && !reader.features().some((f) => f.name === from), snapshot: reader.snapshot() };
  }

  // ---------- measuring ----------

  /**
   * Volume, surface area and mass of a part, read from Onshape's Mass and section properties panel through
   * its data-automation-tooltip-text attributes ("Volume: 7999.99929 mm³"). The panel is closed first and
   * after, and the part is only pressed when it is not already selected (pressing a selected part removes
   * it from the measured set).
   */
  async function massProperties(part) {
    // The first read right after a feature regenerates can come back empty, so try twice.
    const first = await readMassProperties(part);
    return first.ok ? first : readMassProperties(part);
  }

  async function readMassProperties(part) {
    const dlg = () => doc.querySelector(SEL.massDialog);
    const shown = () => visible(dlg());
    const close = async () => {
      if (!shown()) return;
      press(dlg().querySelector(SEL.dialogCancel));
      await waitFor(() => !shown(), 3000);
    };
    await close();
    // Only this part may be selected: other selected parts would be measured together with it
    await clearSelection();
    press(await revealRow(part));
    await sleep(300);
    press(byTooltip(SEL.massPropertiesTooltip));
    await waitFor(shown, 5000);
    const read = await waitFor(() => {
      if (!shown()) return null;
      const out = {};
      for (const e of dlg().querySelectorAll('[' + SEL.automationText + ']')) {
        const m = /^(Volume|Surface area|Mass):\s*(.*\S)\s*$/.exec(e.getAttribute(SEL.automationText));
        if (m) out[m[1] === 'Surface area' ? 'area' : m[1].toLowerCase()] = m[2];
      }
      return out.volume ? out : null;
    }, 10000);
    await close();
    return read ? Object.assign({ ok: true, part }, read) : { ok: false, part, reason: 'No volume shown' };
  }

  /** Parse "7999.999 mm³" into a number in the unit shown. */
  function quantity(s) {
    const m = /(-?[\d.]+)/.exec(String(s).replace(/,/g, ''));
    return m ? Number(m[1]) : NaN;
  }

  return {
    // Building blocks for features without their own action (see skill/SKILL.md, "Any other feature")
    press, key, setField, waitFor, sleep, clearSelection,
    tool, rowLabel, revealRow, openDialog, dialogParam, pickInto, setNumber, chooseOption, confirmDialog,
    createPartStudio, renameTab,
    newSketch, viewFor, constrain, sketchState, pointAt, locateOrigin, rectangle, circle, line, arc, spline, closeSketch,
    extrude, revolve, mirror, split, boolean, fillet, shell, renameFeature,
    massProperties, quantity, dialogText, cancelDialog, notices, flipDirection,
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = createActions;
