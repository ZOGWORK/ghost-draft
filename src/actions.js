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

  // Pin the original DOM node so even a same-name replacement fails closed, unless it carries the same tab id: Onshape
  // draws the tab anew at a new document's first change (seen live 2026-12-28, a Variable dialog was left open).
  // A lost tab stays lost through error handlers, including dialog cleanup.
  const tabFailure = 'Active tab changed, missing or ambiguous. Inspect the original tab before retrying.';
  let pinned = null;
  function currentTab() {
    const { node, name, id } = pinned;
    if (!node || node.isConnected || !id) return node;
    const again = Array.from(doc.querySelectorAll(SEL.tab)).filter((t) => t.getAttribute(SEL.tabIdAttr) === id);
    if (again.length === 1 && reader.text(again[0].querySelector(SEL.tabName)) === name) pinned.node = again[0];
    return pinned.node;
  }

  function checkTab(full = false) {
    if (!pinned) return;
    const { name } = pinned;
    const node = pinned.lost ? pinned.node : currentTab();
    if (!pinned.lost && node && name && node.isConnected && node.classList.contains(SEL.tabActiveClass) &&
        reader.text(node.querySelector(SEL.tabName)) === name) {
      if (!full) return;
      const tabs = reader.tabs();
      if (tabs.filter((t) => t.active).length === 1 && tabs.filter((t) => t.name === name).length === 1) return;
    }
    pinned.lost = true;
    throw new Error(tabFailure);
  }

  function dispatch(target, event) {
    checkTab();
    target.dispatchEvent(event);
  }

  async function sleep(ms) {
    await new Promise((resolve) => win.setTimeout(resolve, ms));
    // While the tab is drawn anew there is none for a moment.
    for (let i = 0; i < 20 && pinned && !pinned.lost && pinned.id && !currentTab().isConnected; i++) {
      await new Promise((resolve) => win.setTimeout(resolve, 100));
    }
    checkTab(true);
  }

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
    // hovered: the pointer is already there (moved in by the caller), so only the button goes down. Onshape's
    // Trim trims the piece highlighted by a hover, and a press that brings its own over and move events
    // with the button down trims nothing (read live 2026-12-24).
    if (!opts.hovered) for (const t of ['pointerover', 'mouseover', 'pointermove', 'mousemove']) dispatch(target, mouseEvent(t, down));
    for (const t of ['pointerdown', 'mousedown']) dispatch(target, mouseEvent(t, down));
    for (const t of ['pointerup', 'mouseup']) dispatch(target, mouseEvent(t, up));
    if (opts.button === 2) dispatch(target, mouseEvent('contextmenu', up));
    else dispatch(target, mouseEvent('click', up));
    if (opts.double) {
      // The second press of a double click, then the dblclick event itself.
      for (const t of ['pointerdown', 'mousedown']) dispatch(target, mouseEvent(t, Object.assign({}, down, { detail: 2 })));
      for (const t of ['pointerup', 'mouseup', 'click']) dispatch(target, mouseEvent(t, Object.assign({}, up, { detail: 2 })));
      dispatch(target, mouseEvent('dblclick', Object.assign({}, up, { detail: 2 })));
    }
    // The pointer leaves again, as a hand's does. Onshape opens a tooltip on a hover and closes it only then: one stayed
    // for every eye pressed, each placed anew at every scroll, and hiding and showing the parts four times made the list
    // ten times slower until a reload (read live 2026-12-26). On the canvas the hover is what sketch tools go by.
    if (target.tagName !== 'CANVAS') for (const t of ['pointerout', 'mouseout']) dispatch(target, mouseEvent(t, up));
    return target;
  }

  function key(k, mods = {}) {
    const target = doc.activeElement || doc.body;
    const codes = { Escape: 27, Enter: 13, Tab: 9 };
    const keyCode = codes[k] || k.toUpperCase().charCodeAt(0);
    const code = k === ' ' ? 'Space' : k.length === 1 ? (/\d/.test(k) ? 'Digit' + k : 'Key' + k.toUpperCase()) : k;
    for (const t of ['keydown', 'keypress', 'keyup']) {
      dispatch(target,
        new win.KeyboardEvent(t, Object.assign({ key: k, code, keyCode, which: keyCode, bubbles: true, cancelable: true }, mods)),
      );
    }
  }

  /** Type a value into an Angular-bound input and commit it with Enter. */
  // enter: false commits by leaving the field instead. In a feature dialog Onshape can take Enter as
  // OK and commit the whole dialog before the remaining fields are set (seen live with Transform).
  /**
   * Focus or blur an input so the page hears of it. A browser sends no focus or blur event while its window
   * is not the active one, and Onshape commits a typed value on blur: with the user in another window, a
   * typed depth stayed at 25 mm (seen live 2026-12-25). The missing event is sent here.
   */
  function heard(input, type) {
    let fired = false;
    const note = () => { fired = true; };
    input.addEventListener(type, note);
    input[type]();
    input.removeEventListener(type, note);
    if (fired) return;
    dispatch(input, new win.FocusEvent(type));
    if (type === 'focus') dispatch(input, new win.FocusEvent('focusin', { bubbles: true }));
  }

  // leave: false only types, for a search box whose list closes when it loses focus.
  async function setField(input, value, { enter = true, leave = true } = {}) {
    checkTab();
    heard(input, 'focus');
    const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set;
    checkTab();
    setter.call(input, value);
    dispatch(input, new win.Event('input', { bubbles: true }));
    dispatch(input, new win.Event('change', { bubbles: true }));
    if (enter) {
      for (const t of ['keydown', 'keypress', 'keyup']) {
        dispatch(input, new win.KeyboardEvent(t, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
      }
    } else if (leave) {
      checkTab();
      heard(input, 'blur');
      dispatch(input, new win.FocusEvent('focusout', { bubbles: true }));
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

  // Keys that did not bring their tool up, so not tried again: a user can give a key to something else.
  const deadKeys = new Set();

  /**
   * Turn on a sketch tool that is not showing with its key, as a person does. The toolbar then shows it as the active
   * one, which is the check that the key belongs to it here. Returns its element, or null for the tool search.
   */
  async function byKey(name) {
    const stroke = SEL.toolKeys[name];
    if (!stroke || deadKeys.has(name) || !openSketchName()) return null;
    checkTab();
    // Sent to a focused field the key would be typed into it.
    if (doc.activeElement && doc.activeElement !== doc.body && doc.activeElement.blur) doc.activeElement.blur();
    key(...stroke);
    const on = await waitFor(() => {
      try {
        const el = tool(name);
        return el.classList.contains(SEL.activeToolClass) ? el : null;
      } catch {
        return null;
      }
    }, 600, 25);
    if (on) return on;
    deadKeys.add(name);
    key('Escape');
    await sleep(300);
    return null;
  }

  /**
   * Make a toolbar tool the active one. A narrow window folds the tools that do not fit out of the page
   * entirely, so when the tool is not showing it is turned on with its key, or else through Onshape's own
   * "Search tools" box (Alt+C), which lists every tool by name but takes seconds.
   */
  async function activate(name) {
    let el = null;
    try {
      el = tool(name);
    } catch {
      el = null;
    }
    if (el) {
      if (!el.classList.contains(SEL.activeToolClass)) press(el);
      await sleep(250);
      return el;
    }
    const keyed = await byKey(name);
    if (keyed) {
      await sleep(100);
      return keyed;
    }
    const trigger = doc.querySelector(SEL.toolSearchTrigger);
    if (!trigger) throw new Error('No toolbar tool named "' + name + '" is showing, and there is no tool search');
    checkTab();
    if (doc.activeElement && doc.activeElement !== doc.body && doc.activeElement.blur) doc.activeElement.blur();
    press(trigger);
    const input = await waitFor(() =>
      Array.from(doc.querySelectorAll(SEL.toolSearchInput)).find(
        (i) => visible(i) && i.getAttribute('placeholder') === SEL.toolSearchPlaceholder,
      ), 3000);
    if (!input) throw new Error('The tool search box did not open');
    const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set;
    checkTab();
    input.focus();
    checkTab();
    const listed = SEL.toolSearchNames[name] || name;
    setter.call(input, listed);
    dispatch(input, new win.Event('input', { bubbles: true }));
    const hit = await waitFor(() =>
      Array.from(doc.querySelectorAll(SEL.toolbarTool.split(' ').pop())).find(
        (t) => visible(t) && reader.text(t.querySelector(SEL.toolLabel)) === listed,
      ), 3000);
    if (!hit) {
      key('Escape');
      await sleep(300);
      throw new Error('No tool named "' + name + '" in the Onshape tool search');
    }
    press(hit);
    await waitFor(() => !visible(input), 3000);
    await sleep(300);
    return hit;
  }

  function byTooltip(text) {
    return Array.from(doc.querySelectorAll('[' + SEL.tooltipAttrs.slice(0, 3).join('],[') + ']')).find(
      (e) => reader.tooltip(e) === text,
    );
  }

  class AmbiguousRow extends Error {}
  class MissingRow extends Error {}

  /** name: a row's exact name, or a test of the name (a variable's row reads "#t = 6 mm" whatever its value). */
  function rowLabel(name, { part = false } = {}) {
    const test = typeof name === 'function' ? name : (text) => text === name;
    const shown = typeof name === 'function' ? (name.label || 'matching the test') : '"' + name + '"';
    const all = Array.from(doc.querySelectorAll(SEL.listItem));
    const matches = all.filter((el) => test(reader.text(el.querySelector(SEL.listItemName))) &&
      !(part && (el.classList.contains(SEL.userFeatureClass) || el.classList.contains(SEL.defaultFeatureClass))));
    if (matches.length > 1 && !name.last) throw new AmbiguousRow('Multiple rendered rows named ' + shown);
    const row = matches[matches.length - 1];
    if (!row) throw Object.assign(new MissingRow('No row named ' + shown + (part ? ' in the parts list' : ' in the feature or part list')), { row: name });
    return row.querySelector(SEL.listItemLabel) || row;
  }

  /**
   * Scroll a list box and give its rows time to render. The browser sends its own scroll event on the next frame; one
   * is sent here only when that does not come (a tab that is not being painted). Onshape renders the list once per
   * event, 0.7 to 1 s each in a long session, so sending one every time doubled every step (read live 2026-12-25).
   */
  async function scrollBox(box, top, wait) {
    checkTab();
    let heard = false;
    const note = () => { heard = true; };
    const from = box.scrollTop;
    box.addEventListener('scroll', note);
    try {
      box.scrollTop = top;
      if (box.scrollTop !== from) {
        for (let i = 0; i < 3 && !heard; i++) await sleep(50);
        if (!heard) dispatch(box, new win.Event('scroll'));
      }
    } finally {
      box.removeEventListener('scroll', note);
    }
    await sleep(wait);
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
   * The parts list's own scroll box, below the feature list's (read live 2026-12-21: two panes). null
   * when the parts list fits and does not scroll.
   */
  function partsScroller() {
    const items = doc.querySelectorAll(SEL.listItemName);
    const features = listScroller();
    let el = items.length ? items[items.length - 1] : null;
    while (el && el !== doc.body) {
      const style = win.getComputedStyle(el);
      if (el.scrollHeight > el.clientHeight + 5 && /(auto|scroll)/.test(style.overflowY)) return el === features ? null : el;
      el = el.parentElement;
    }
    return null;
  }

  /**
   * Bring the "Parts (n)" heading back into the page. The parts list is virtualized too: scrolled down (to
   * pick a surface, say) it drops the heading, and the part count then reads as unknown.
   */
  async function scrollPartsToTop() {
    const box = partsScroller();
    if (box && box.scrollTop !== 0) await scrollBox(box, 0, 400);
    return box;
  }

  /** The "Parts (n)" count with the heading brought back into the page first; null if still unreadable. */
  async function partCountNow() {
    await scrollPartsToTop();
    return reader.partCount();
  }

  /**
   * Scroll a virtualized list on by one step, down or up. Onshape keeps rows beyond the visible ones in the page (18 for
   * 7, read live 2026-12-25), so a step brings the outermost of them to the other edge. That row has to be in the page
   * again afterwards, else rows between could have been missed: then a short step instead. short: true takes only
   * those. False at the end of the list, and where the list does not move.
   */
  async function stepList(box, { up = false, wait = 300, short = false } = {}) {
    const from = box.scrollTop;
    if (up ? from <= 0 : from + box.clientHeight >= box.scrollHeight - 2) return false;
    const rows = () => Array.from(box.querySelectorAll(SEL.listItem));
    const name = (row) => reader.text(row.querySelector(SEL.listItemName));
    const edge = up ? rows()[0] : rows().pop();
    const edgeName = edge && name(edge);
    const near = Math.max(60, box.clientHeight * 0.8);
    let far = 0;
    if (edgeName && !short) {
      const [b, r] = [box.getBoundingClientRect(), edge.getBoundingClientRect()];
      far = up ? b.bottom - r.bottom : r.top - b.top;
    }
    const go = (by) => scrollBox(box, Math.max(0, from + (up ? -by : by)), wait);
    await go(Math.max(near, far));
    if (far > near && !(await waitFor(() => rows().some((r) => name(r) === edgeName), 1000))) await go(near);
    return box.scrollTop !== from;
  }

  /**
   * rowLabel for a row that may be scrolled out of the page: the list is virtualized, so only rows near
   * the visible part exist. Steps through the list until the row appears: a part's in the parts list first, and a
   * feature's from the end, where the ones being worked with are (Onshape's own planes from the top). A test function
   * with last: true (see variableRow) finds the last row it fits, so a row that happens to be in the page is not enough.
   * part: true says that it is a part's (or a surface's) row, whose own name does not tell: one named "Bracket" was
   * looked for through all 280 features first, 12 s each time (read live 2026-12-26).
   */
  async function revealRow(name, { part = false } = {}) {
    const last = !!(name && name.last);
    try {
      if (last && listScroller()) throw new Error('No row ' + name.label + ' in the feature list');
      return rowLabel(name, { part });
    } catch (missing) {
      if (missing instanceof AmbiguousRow) throw missing;
      // The feature list and the parts list scroll on their own (two panes): both are stepped through.
      const features = listScroller();
      const boxes = [features, partsScroller()].filter(Boolean);
      if (!boxes.length) throw missing;
      if (part || SEL.bodyNamePattern.test(name)) boxes.reverse();
      const fromEnd = last || typeof name === 'string' && name !== SEL.origin && !SEL.planes.includes(name);
      // A second, slower pass: a busy page can render the rows at a scroll position later than 300 ms
      // (seen live twice: "Top" and a just-renamed plane were missed by one pass).
      for (const wait of [300, 900]) {
        for (const box of boxes) {
          const up = fromEnd && box === features;
          await scrollBox(box, up ? box.scrollHeight : 0, wait);
          do {
            try {
              return rowLabel(name, { part });
            } catch (e) {
              if (e instanceof AmbiguousRow) throw e;
              // not rendered at this scroll position yet
            }
          } while (await stepList(box, { up, wait, short: wait > 300 }));
        }
      }
      throw missing;
    }
  }

  /**
   * Do work(label) with a row's label, and return what it returns. A row out of the page is found with the filter box over
   * the list, in 0.1 s where stepping through 315 features took up to 12 s (read live 2026-12-26). The filter stays on
   * during the work, since the row leaves the page with it, and nothing that counts features may run then: the title
   * reads "Features (2 of 315)", an unknown count. Afterwards the box holds what it held and the list is where it was;
   * what the work selected stays selected.
   */
  async function onRow(name, work, { part = false } = {}) {
    const text = typeof name === 'function' ? name.filter : name;
    const box = doc.querySelector(SEL.filterBox);
    let missing = null;
    const here = () => {
      if (name.last && listScroller()) return null;
      try {
        return rowLabel(name, { part });
      } catch (e) {
        if (e instanceof AmbiguousRow) throw e;
        missing = e;
        return null;
      }
    };
    const shown = here();
    if (shown) return work(shown);
    // A list that does not scroll is in the page as a whole.
    if (missing && !listScroller() && !partsScroller()) throw missing;
    if (!box || !text || text === SEL.origin || SEL.planes.includes(text)) return work(await revealRow(name, { part }));
    const type = (value) => {
      checkTab();
      Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(box, value);
      dispatch(box, new win.Event('input', { bubbles: true }));
    };
    const filtered = () => SEL.filteredTitle.test(reader.text(doc.querySelector(SEL.featuresTitle)));
    const before = box.value;
    const from = listScroller();
    const top = from ? from.scrollTop : 0;
    let on = false;
    try {
      type(text);
      // Not there once the filtered list stays the same for three looks.
      let looks = 0;
      let last = null;
      const settled = () => {
        const now = Array.from(doc.querySelectorAll(SEL.listItemName), (e) => reader.text(e)).join('\n');
        looks = now === last ? looks + 1 : 0;
        last = now;
        return looks >= 3;
      };
      on = !!(await waitFor(filtered, 1500, 50));
      if (on) {
        const label = await waitFor(() => here() || (settled() && 'none'), 1500, 50);
        try {
          return await work(label && label !== 'none' ? label : await revealRow(name, { part }));
        } catch (e) {
          // A sign the filter may read in its own way: looked for in the whole list below.
          if (!(e instanceof MissingRow) || e.row !== name || /^[\w .#-]+$/.test(text)) throw e;
        }
      }
    } finally {
      if (box.isConnected) {
        type(before);
        if (on && !before) await waitFor(() => !filtered(), 1500, 50);
        const list = on && top ? listScroller() : null;
        if (list) await scrollBox(list, top, 150);
      }
    }
    return work(await revealRow(name, { part }));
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
    // Clone stateful predicates once so a successful match cannot hide a duplicate.
    const tests = wanted.map((w) => {
      // Some number fields show their value inside the label ("X translation: 0 mm").
      if (!(w instanceof RegExp)) return (text) => w === text || (typeof text === 'string' && text.startsWith(w + ': '));
      const pattern = new RegExp(w.source, w.flags);
      return (text) => {
        pattern.lastIndex = 0;
        return pattern.test(text);
      };
    });
    const matches = new Set();
    function collect(el, text) {
      const row = el.closest(SEL.dialogParamItem) || el.parentElement;
      if (visible(row) && tests.some((test) => test(text))) matches.add(row);
    }
    for (const el of d.querySelectorAll(SEL.dialogLabel)) collect(el, reader.text(el));
    for (const el of d.querySelectorAll('[' + SEL.listLabelAttr + ']')) collect(el, el.getAttribute(SEL.listLabelAttr));
    if (matches.size > 1) throw new Error('Multiple visible fields labelled ' + wanted.join(' / '));
    if (matches.size === 1) return matches.values().next().value;
    throw new MissingField('No field labelled ' + wanted.join(' / ') + ' in the open dialog');
  }

  class MissingField extends Error {}

  function uniqueOption(options, value) {
    const matches = Array.from(options).filter((o) => visible(o) && reader.text(o) === value);
    if (matches.length > 1) throw new Error('Multiple visible options named "' + value + '"');
    return matches[0];
  }

  function viewport() {
    const c = Array.from(doc.querySelectorAll(SEL.viewport)).filter(visible).sort(
      (a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight,
    )[0];
    if (!c) throw new Error('No 3D viewport found');
    // The centre is read afresh on every use: Chrome can show or hide a bar above the page during a
    // run (seen live 2026-12-20: the page lost 40 px of height mid-run), which moves the canvas while
    // Onshape keeps the model centred in it. Points given from the centre then stay on the model.
    const centre = () => {
      const r = c.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    };
    return { el: c, get cx() { return centre()[0]; }, get cy() { return centre()[1]; } };
  }

  // True while a shape is drawn with Shift held (see unsnapped): every pointer event then carries
  // shiftKey, which Onshape reads as "no inferred constraints".
  let shiftHeld = false;
  function move(vp, x, y) {
    const init = {
      bubbles: true, cancelable: true, view: win, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true,
      shiftKey: shiftHeld,
    };
    dispatch(vp.el, mouseEvent('pointermove', init));
    dispatch(vp.el, mouseEvent('mousemove', init));
  }

  /** Drag on the viewport between two points in px from its centre, stopping over the last one long enough to snap to it. */
  async function dragCanvas(vp, from, to) {
    const at = (t) => [vp.cx + from[0] + (to[0] - from[0]) * t, vp.cy + from[1] + (to[1] - from[1]) * t];
    const mouse = (type, [x, y], buttons) => {
      const init = { bubbles: true, cancelable: true, view: win, clientX: x, clientY: y, button: 0, buttons, pointerId: 1, pointerType: 'mouse', isPrimary: true };
      dispatch(vp.el, mouseEvent('pointer' + type, init));
      dispatch(vp.el, mouseEvent('mouse' + type, init));
    };
    // The handle is taken only once the hover has found it.
    for (let k = 4; k >= 0; k--) {
      move(vp, at(0)[0] - k * 2, at(0)[1] - k * 2);
      await sleep(80);
    }
    await sleep(400);
    mouse('down', at(0), 1);
    await sleep(200);
    for (let i = 1; i <= 8; i++) {
      mouse('move', at(i / 8), 1);
      await sleep(60);
    }
    await sleep(500);
    mouse('up', at(1), 0);
    dispatch(vp.el, mouseEvent('click', { bubbles: true, cancelable: true, view: win, clientX: at(1)[0], clientY: at(1)[1], button: 0 }));
    await sleep(500);
  }

  // Two presses in one place within half a second are a double press, which opens or selects something else.
  let lastPress = { at: 0, x: NaN, y: NaN };

  /** Press the viewport at a point given in px from its centre, moving the pointer there first. */
  async function pressCanvas(vp, dx, dy, beforePress, double = false, { hover = 120, settle = 250 } = {}) {
    // Never on the view cube: that turns the view, and every press after it is in the wrong place. The caller finds
    // that its press took nothing, as with any other miss.
    const box = vp.el.getBoundingClientRect();
    if (box.width && onViewCube({ size: [box.width, box.height] }, [dx, dy])) return;
    const x = vp.cx + dx;
    const y = vp.cy + dy;
    move(vp, x, y);
    await sleep(hover);
    const since = Date.now() - lastPress.at;
    if (since < 550 && Math.hypot(x - lastPress.x, y - lastPress.y) < 8) await sleep(550 - since);
    lastPress = { at: Date.now(), x, y };
    if (beforePress) beforePress();
    press(vp.el, { x, y, target: vp.el, double, shift: shiftHeld });
    if (settle) await sleep(settle);
  }

  // A press whose readout is waited for next: that wait is the settling, so a fixed one on top is lost time.
  const READING = { hover: 60, settle: 0 };

  /**
   * Wait until the constraint icons of the last press are gone, before a press beside it that is read. Onshape shows a
   * corner's icons about 40 px from it until 1.2 s after the press, and an icon takes the press meant for what lies under
   * it (read live 2026-12-25: a bracket's corner 30 px from the one before read nothing, five times out of five).
   */
  async function iconsGone(vp, dx, dy) {
    const since = Date.now() - lastPress.at;
    const far = Math.hypot(vp.cx + dx - lastPress.x, vp.cy + dy - lastPress.y);
    if (since < 1300 && far >= 8 && far < 70) await sleep(1300 - since);
  }

  /**
   * Run fn (presses that draw a shape) with Shift held. While drawing, Onshape infers constraints from
   * whatever lies under the pointer: an edge drawn 1 mm from a plane's line snaps onto it, so the shape
   * comes out the wrong size and later dimension picks land on the line (seen live 2026-12-22: an 8 mm
   * side became 7.03 mm). Holding Shift turns inferencing off. Sizes and positions come from typed
   * dimensions anyway, so nothing is lost.
   */
  async function unsnapped(fn) {
    const shiftKey = (type) => dispatch(doc.body, new win.KeyboardEvent(type, {
      key: 'Shift', code: 'ShiftLeft', keyCode: 16, which: 16, shiftKey: type === 'keydown', bubbles: true, cancelable: true,
    }));
    shiftKey('keydown');
    shiftHeld = true;
    try {
      return await fn();
    } finally {
      shiftHeld = false;
      shiftKey('keyup');
    }
  }

  // ---------- result checking ----------

  /**
   * Deselect everything. Onshape selections accumulate (pressing a part adds it to the selection). Space is Onshape's
   * own key for it, and the only thing that reaches a selected row scrolled out of the page: neither the list nor the
   * readout shows that one, and the next part measured was added to it (read live 2026-12-25: 5777 for 5080 mm³).
   * What is still selected after that is pressed again to toggle it off.
   */
  async function clearSelection() {
    checkTab();
    if (doc.activeElement && doc.activeElement !== doc.body && doc.activeElement.blur) doc.activeElement.blur();
    key(' ');
    await sleep(200);
    // Not pressed while it is still going out: that would select it again.
    await waitFor(() => !doc.querySelector(SEL.listItem + '.' + SEL.selectedClass), 600);
    for (let i = 0; i < 3; i++) {
      const selected = Array.from(doc.querySelectorAll(SEL.listItem + '.' + SEL.selectedClass));
      if (!selected.length) break;
      for (const r of selected) {
        press(r.querySelector(SEL.listItemLabel) || r);
        await sleep(200);
      }
    }
    // Rows scrolled out of the page and faces or edges picked in the viewport are not in the list: the
    // selection readout shows them. Escape, sent with nothing focused, clears a Part Studio selection.
    const readout = () => reader.text(doc.querySelector(SEL.selectionReadout));
    for (let i = 0; i < 2 && readout(); i++) {
      checkTab();
      if (doc.activeElement && doc.activeElement !== doc.body && doc.activeElement.blur) doc.activeElement.blur();
      key('Escape');
      await sleep(400);
    }
    return !doc.querySelector(SEL.listItem + '.' + SEL.selectedClass) && !readout();
  }

  function selectionFailure() {
    return { ok: false, reason: 'Previous selection could not be cleared', selectionBlocked: true };
  }

  /** Scroll the feature list to its end, where Onshape adds new features, and let it render. */
  async function scrollListToEnd() {
    const box = listScroller();
    if (!box) return;
    await scrollBox(box, box.scrollHeight, 400);
  }

  /**
   * What to compare a result against: the "Features (n)" count, which covers every row, plus the user
   * feature names rendered now (only used when the count cannot be read).
   */
  function mark() {
    return { count: reader.featureCount(), names: reader.userFeatures().map((f) => f.name) };
  }

  /**
   * Wait for the new feature, then judge the result. The list is virtualized, so rows rendered before and
   * after an action are not comparable: the feature count must rise by exactly one, and the new feature
   * is the last user row once the list is scrolled to its end. `expectParts(before, after)` optionally
   * checks the part count, because a feature can regenerate without error and still do nothing useful.
   */
  async function settle(before, expectPrefix, extra = {}, expectParts = null, partsBefore = null) {
    // confirmDialog already waited for closure. Let guarded report the fields and cancel
    // its own rejected dialog instead of polling for a feature that cannot exist yet.
    if (openDialog()) {
      return { ...extra, ok: false, reason: 'Dialog still open', made: [], partsBefore,
        partsAfter: reader.partCount(), snapshot: reader.snapshot() };
    }
    let fresh;
    let added;
    if (before.count !== null && before.count !== undefined) {
      const grown = await waitFor(() => {
        const n = reader.featureCount();
        return n !== null && n > before.count ? n : null;
      }, 10000);
      added = grown ? grown - before.count : 0;
      await sleep(400);
      await scrollListToEnd();
      const user = reader.userFeatures();
      fresh = added ? user.slice(-added) : [];
    } else {
      await waitFor(() => reader.userFeatures().some((f) => !before.names.includes(f.name)), 10000);
      await sleep(400);
      fresh = reader.userFeatures().filter((f) => !before.names.includes(f.name));
      added = fresh.length;
    }
    const bad = fresh.filter((f) => f.error || f.warning);
    // expectPrefix is the new feature's name prefix, or a test of the feature where Onshape names it
    // after its settings (a hole reads "Ø 5 mm THRU").
    const named = fresh.filter((f) => !expectPrefix ||
      (typeof expectPrefix === 'function' ? expectPrefix(f) : f.name.indexOf(expectPrefix) === 0));
    const partsBox = await scrollPartsToTop();
    const partsAfter = reader.partCount();
    const partsOk = !expectParts || (Number.isInteger(partsBefore) && Number.isInteger(partsAfter) && expectParts(partsBefore, partsAfter));
    // A dialog can take a moment to go once the feature is in the list: give it that before judging.
    const dialogLeft = !!openDialog() && !(await waitFor(() => !openDialog(), 2000));
    const ok = added === 1 && fresh.length === 1 && named.length === 1 && !bad.length && !dialogLeft && partsOk;
    // Every failure says why, so a feature that is in the tree but judged wrong can be told from one
    // that was never made (seen live: an extrude made two parts without an error and reported ok: false).
    const snapshot = reader.snapshot();
    // A feature that ended in error is no use in the tree and is easily left behind: this one, made a moment
    // ago, is taken back. Only a feature that is surely the new one, and only the one step that made it.
    const failed = added === 1 && fresh.length === 1 && fresh[0].error && !dialogLeft && before.count !== null && before.count !== undefined;
    let undone;
    if (failed) {
      await activate(SEL.tools.undo);
      undone = !!(await waitFor(() => reader.featureCount() === before.count, 6000));
    }
    const reason = ok ? undefined
      : added !== 1 ? 'Expected one new feature, the Features count rose by ' + added
        : named.length !== 1 ? 'The new feature ' + (fresh[0] ? fresh[0].name : '?') + ' is not the expected kind'
          : bad.length ? 'The new feature has an ' + (bad[0].error ? 'error' : 'warning') + ': ' + bad[0].message +
            (undone ? ' (undone)' : failed ? ' (Undo did not remove it: it is still in the tree)' : '')
            : dialogLeft ? 'A dialog was still open after the feature was made'
              : 'The part count went from ' + partsBefore + ' to ' + partsAfter + ', not as this operation should';
    // A split leaves its halves where the part was, not at the end of the list, so which is new is not told.
    const more = ok && expectPrefix !== SEL.tools.split && Number.isInteger(partsBefore) ? partsAfter - partsBefore : 0;
    const newParts = more > 0 ? await lastParts(more, partsBox) : undefined;
    return Object.assign(
      {
        ok,
        reason,
        made: fresh.map((f) => f.name + (f.error ? ' [error: ' + f.message + ']' : f.warning ? ' [warning: ' + f.message + ']' : '')),
        partsBefore,
        partsAfter,
        newParts,
        undone,
        snapshot: failed ? reader.snapshot() : snapshot,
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

  /**
   * Cancel a throwaway sketch and wait for the feature count to drop back to `count`: a cancelled
   * sketch stays counted for a moment (seen live), and the next action's "one more feature" check
   * would start from that inflated count and miss its own feature.
   */
  async function cancelSketch(count) {
    measuredView = null;
    await cancelDialog();
    // Seen live 2026-12-25: once, the dialog closed and the empty sketch stayed in the tree. That is not cancelled.
    const gone = count === null || count === undefined || !!(await waitFor(() => reader.featureCount() === count, 5000));
    const closed = !openDialog();
    if (closed) partsTriedIn = null;
    // Onshape shows the parts again by itself; this only makes sure.
    if (closed && sketchParts()) await restoreParts();
    return closed && gone;
  }

  /**
   * Measure the open throwaway sketch with sketchFrame, then cancel it whatever happens: a read that
   * throws (no viewport, a tool that cannot be found) must not leave the sketch open.
   */
  async function frameThenCancel(count) {
    let frame;
    try {
      frame = await sketchFrame();
    } catch (e) {
      frame = { ok: false, reason: e.message };
    } finally {
      await cancelSketch(count);
    }
    return frame;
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
      Array.from(doc.querySelectorAll(SEL.contextMenuItem)).find((e) => visible(e) && reader.text(e) === SEL.menu.rename),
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

  // ---------- units ----------

  /** The length list of the open Workspace units dialog, with the buttons of the dialog around it, or null. */
  function unitsDialog() {
    const list = Array.from(doc.querySelectorAll(SEL.lengthUnitSelect)).find((e) => visible(e));
    // The dialog is the nearest element round the list that has both buttons (works live 2026-12-31).
    for (let e = list && list.closest(SEL.unitOptions); e && e !== doc.body; e = e.parentElement) {
      const [ok, cancel] = [SEL.dialogOk, SEL.dialogCancel].map((s) => Array.from(e.querySelectorAll(s)).filter(visible));
      if (ok.length === 1 && cancel.length === 1) return { list, ok: ok[0], cancel: cancel[0] };
    }
    return null;
  }

  const unitNow = (list) => (list.selectedOptions[0] ? reader.text(list.selectedOptions[0]) : null);

  /** Open the Workspace units dialog from the document menu. Its list fills in a moment after it is there. */
  async function openUnits() {
    const button = doc.querySelector(SEL.documentMenuButton);
    if (!button) return { reason: 'The document menu was not found' };
    press(button);
    const item = await waitFor(() =>
      Array.from(doc.querySelectorAll(SEL.menuItem)).find((e) => visible(e) && SEL.workspaceUnitsPattern.test(reader.text(e))), 3000);
    if (!item) {
      key('Escape');
      return { reason: 'The document menu has no Workspace units: changing them needs edit rights' };
    }
    press(item);
    const dialog = await waitFor(() => {
      const d = unitsDialog();
      return d && unitNow(d.list) ? d : null;
    });
    return dialog ? { dialog } : { reason: 'The Workspace units dialog did not open, or its length list could not be read' };
  }

  async function closeUnits(button) {
    press(button);
    return !!(await waitFor(() => !unitsDialog()));
  }

  /**
   * Set the unit lengths are shown and typed in, for the whole workspace: Ghost Draft reads the page in mm, and a new
   * document can be in inches. The model keeps its size. Asks nothing: the agent must have the user's OK first, as
   * everyone in the document sees the change. ok only when the dialog, opened again, shows the unit.
   *   setUnits()          Millimeter
   *   setUnits('Inch')    back to what it was (`was` in the result)
   */
  async function setUnits(length = SEL.millimeter) {
    if (typeof length !== 'string' || !length.trim()) return { ok: false, reason: 'Expected a unit as Onshape lists it, such as "Millimeter"' };
    const first = await openUnits();
    if (!first.dialog) return { ok: false, reason: first.reason };
    const { list, ok, cancel } = first.dialog;
    const was = unitNow(list);
    if (was === length) return { ok: await closeUnits(cancel), units: was, was, changed: false };
    const option = Array.from(list.options).find((o) => reader.text(o) === length);
    if (!option) {
      const units = Array.from(list.options).map((o) => reader.text(o));
      return { ok: false, reason: 'No length unit "' + length + '"; there are ' + units.join(', '), cancelled: await closeUnits(cancel) };
    }
    // Set without opening the list: the browser draws an open one itself, over the page, and nothing in the page closes it.
    checkTab();
    list.value = option.value;
    for (const t of ['input', 'change']) dispatch(list, new win.Event(t, { bubbles: true }));
    await sleep(300);
    if (unitNow(list) !== length) {
      return { ok: false, reason: 'The length list stayed at ' + unitNow(list), was, cancelled: await closeUnits(cancel) };
    }
    if (!(await closeUnits(ok))) return { ok: false, reason: 'Onshape kept the Workspace units dialog open', was, cancelled: await closeUnits(cancel) };
    // The parts and the variables are written anew.
    await sleep(1000);
    const again = await openUnits();
    if (!again.dialog) return { ok: false, reason: 'The unit was set but could not be read back: ' + again.reason, was };
    const units = unitNow(again.dialog.list);
    const closed = await closeUnits(again.dialog.cancel);
    measuredView = null;
    if (units !== length) return { ok: false, reason: 'The length unit reads ' + units + ' after it was set', units, was };
    return { ok: closed, units, was, changed: true };
  }

  // ---------- sketches ----------

  // Planes made by offsetPlane in this page, by name, with the default plane each is parallel to.
  const planeViews = new Map();
  // The plane of a sketch opened with "n", whose view sketchFrame still has to check; null for a named view.
  let unsureOf = null;

  /**
   * Start a sketch on a plane picked by name from the feature list (Top, Front, Right or any plane).
   * options.view: the default plane ('Top', 'Front' or 'Right') whose named view to look through, for a
   * plane parallel to it. Planes made by offsetPlane in this page know theirs; other planes fall back to
   * "n", whose camera can turn the plane's axes on screen, so sketchFrame may then refuse the view.
   */
  async function newSketch(plane, { view } = {}) {
    measuredView = null;
    if (typeof plane !== 'string' || !plane.trim()) return { ok: false, reason: 'Expected a plane name' };
    if (view !== undefined && !lookFrom(view)) return { ok: false, reason: 'view must be Top, Front or Right' };
    if (!(await clearSelection())) return selectionFailure();
    await onRow(plane, async (label) => {
      press(label);
      notePlanes();
      await sleep(300);
    });
    const count = reader.featureCount();
    await activate(SEL.tools.newSketch);
    const d = await waitFor(() => openDialog());
    const txt = d ? reader.text(d) : '';
    const onPlane = new RegExp('Sketch plane\\s*' + plane.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(txt);
    const look = view || planeViews.get(plane) || plane;
    if (!onPlane) await cancelSketch(count);
    else viewFor(look);
    unsureOf = onPlane && !lookFrom(look) ? plane : null;
    await sleep(900);
    openedOn = onPlane && SEL.namedViews[look] ? { sketch: openSketchName(), view: look } : null;
    return { ok: onPlane, dialog: txt };
  }

  /**
   * A named plane parallel to a default plane, offset along its normal: a place for sketches above or
   * beside the model, such as a roof line or a side face's outline.
   *   offsetPlane({ name: 'Roof', from: 'Top', offset: 40 })
   * The offset runs along the plane's normal (seen live: Top +Z, Front -Y); flip: true presses the
   * dialog's Opposite direction arrow. Made from a default plane, the plane is read back from a
   * throwaway sketch on it: `at` is its position along the normal's world axis (X, Y or Z), and ok
   * needs |at| to equal the offset. Sketches on it then use from's named view.
   */
  async function offsetPlane({ name, from, offset, flip } = {}) {
    if (typeof name !== 'string' || !name.trim()) return { ok: false, reason: 'Expected a plane name' };
    if (typeof from !== 'string' || !from.trim()) return { ok: false, reason: 'Expected from: the plane to offset' };
    if (!(Number.isFinite(offset) && offset > 0) && !(typeof offset === 'string' && offset.trim())) {
      return { ok: false, reason: 'Expected a positive offset' };
    }
    if (flip !== undefined && typeof flip !== 'boolean') return { ok: false, reason: 'flip must be true or false' };
    if (reader.features().some((f) => f.name === name)) return { ok: false, reason: 'A feature named "' + name + '" exists' };
    if (!(await clearSelection())) return selectionFailure();
    const before = mark();
    const partsBefore = await partCountNow();
    await activate(SEL.tools.plane);
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Plane dialog did not open' };
    await sleep(300);
    const set = {};
    try {
      set.entities = await fill(SEL.labels.planeEntities, from);
      set.offset = await setNumber(SEL.labels.offsetDistance, offset);
      if (flip) await flipDirection();
      await sleep(800);
      checkControl(SEL.labels.planeEntities, set.entities, 'selection');
      checkNumber(SEL.labels.offsetDistance, offset);
    } catch (e) {
      return failedDialog(e.message, { set });
    }
    await confirmDialog();
    if (openDialog()) return failedDialog('Onshape did not accept the plane (dialog still open)', { set });
    const made = await settle(before, SEL.tools.plane, { set, flipped: !!flip }, partChecks.same, partsBefore);
    if (!made.ok) return made;
    const renamed = await renameFeature(made.made[0], name);
    if (!renamed.ok) return Object.assign(made, { ok: false, name, renamed, reason: 'The plane was made but not renamed' });
    if (!SEL.namedViews[from]) return Object.assign(made, { ok: true, name, renamed });
    planeViews.set(name, from);
    // Read the plane back: a sketch on it reports its fixed coordinate, then is cancelled.
    const count = reader.featureCount();
    const opened = await newSketch(name);
    const frame = opened.ok ? await frameThenCancel(count) : null;
    const at = frame && frame.ok ? frame.fixed : null;
    const want = Number.isFinite(offset) ? offset : mmOf(offset);
    const ok = at !== null && !openDialog() && (!Number.isFinite(want) || Math.abs(Math.abs(at) - want) <= 1e-3);
    return Object.assign(made, { ok, name, renamed, at, reason: ok ? undefined : 'The plane did not read back ' + want + ' mm from ' + from });
  }

  const lookFrom = (view) => SEL.namedViews[view] || SEL.backViews[view];

  /**
   * Look straight at a default plane through its named view (Top, Front, Right), so canvas offsets map to
   * sketch directions and two sketches on the same plane share one camera. Other planes fall back to "n",
   * which must then be pressed only once: pressed again it flips to the far side of the plane.
   */
  function viewFor(plane) {
    forgetView();
    unsureOf = null;
    const v = lookFrom(plane);
    if (!v) {
      key('n');
      return;
    }
    // Sent to a focused field the key would be typed into it; blur first so Onshape takes it as a shortcut.
    checkTab();
    if (doc.activeElement && doc.activeElement !== doc.body && doc.activeElement.blur) doc.activeElement.blur();
    for (const t of ['keydown', 'keyup']) {
      dispatch(doc.body,
        new win.KeyboardEvent(t, { key: v.key, code: v.code, keyCode: v.keyCode, which: v.keyCode, shiftKey: true, bubbles: true, cancelable: true }),
      );
    }
  }

  /**
   * The front of the view cube as Onshape draws it, a grey value per pixel, or null where the canvas cannot be read.
   * The cube carries the view's name, so this tells which view shows, also while a dialog is open. Read live 2026-12-25:
   * the same picture to the pixel each time a view comes back, 16 or more apart (sameFace) between Top, Front and Right.
   */
  async function cubeFace() {
    try {
      const vp = viewport();
      const canvas = vp.el.tagName === 'CANVAS' ? vp.el : vp.el.querySelector('canvas');
      const r = canvas.getBoundingClientRect();
      const k = canvas.width / r.width;
      const [w, h] = [48, 24];
      const copy = doc.createElement('canvas');
      copy.width = w;
      copy.height = h;
      const pen = copy.getContext('2d');
      return await new Promise((done) => win.requestAnimationFrame(() => {
        try {
          pen.drawImage(canvas, (r.width - 114) * k, 78 * k, w * k, h * k, 0, 0, w, h);
          const d = pen.getImageData(0, 0, w, h).data;
          const face = Array.from({ length: w * h }, (_, i) => (d[4 * i] + d[4 * i + 1] + d[4 * i + 2]) / 3);
          // One flat colour is not a cube: nothing was drawn, or it is somewhere else.
          done(face.some((n) => Math.abs(n - face[0]) > 20) ? face : null);
        } catch {
          done(null);
        }
      }));
    } catch {
      return null;
    }
  }

  /** Whether two pictures of the view cube show the same view. */
  function sameFace(a, b) {
    return !!a && !!b && a.length === b.length && a.reduce((s, n, i) => s + Math.abs(n - b[i]), 0) / a.length < 3;
  }

  /** Turn to a named view and wait until the cube shows the face it had when that view was measured. */
  async function turnTo(view, face) {
    for (let i = 0; i < 2; i++) {
      viewFor(view);
      for (let k = 0; k < 12; k++) {
        await sleep(250);
        if (!sameFace(await cubeFace(), face)) continue;
        await sleep(400);
        if (sameFace(await cubeFace(), face)) return;
      }
    }
    throw new Error('The view did not turn to ' + view);
  }

  /**
   * The canvas value box once Onshape has settled it. The box can open with a rounded value
   * ("49.948 mm") and be replaced a moment later by one with the full value ("49.94771 mm"); a value
   * typed into the first is lost and the drawn size stays (seen live in Chrome on macOS). So the box is
   * taken only when the same element holds the same value twice, 250 ms apart. Returns { box } with
   * box null when none opened. A box still open but never settled is not typed into: Escape commits the
   * new dimension at its measured value, so it is undone, and { box: null, unsettled: true } returned.
   */
  async function settledBox(timeout = 3000) {
    const open = () => {
      const b = doc.querySelector(SEL.canvasValueBox);
      return visible(b) ? b : null;
    };
    let box = await waitFor(open, timeout);
    if (!box) return { box: null };
    for (let i = 0; i < 8; i++) {
      const value = box && box.value;
      await sleep(250);
      const now = open();
      if (box && now === box && now.value === value) return { box };
      box = now;
    }
    // A box that closed by itself left nothing of this press open to undo.
    if (!open()) return { box: null };
    key('Escape');
    await sleep(300);
    await activate(SEL.tools.undo);
    await sleep(900);
    return { box: null, unsettled: true };
  }

  /**
   * Whether a dimension is still at a label point after an undo, and so was not removed by it. Sketch
   * dimensions are drawn on the canvas, not in the page, but a double click on one's label opens its
   * value box (read live 2026-12-19), and one on empty canvas opens nothing. Escape then closes the box
   * without changing the dimension. Only a box near one of the values the tried dimension held counts,
   * so an older dimension whose label happens to lie there is never taken for it.
   */
  async function dimensionLeftAt(vp, place, values) {
    key('Escape');
    key('Escape');
    await sleep(200);
    await pressCanvas(vp, place[0], place[1], null, true);
    const box = await waitFor(() => {
      const b = doc.querySelector(SEL.canvasValueBox);
      return visible(b) ? b : null;
    }, 1200);
    if (!box) return false;
    const mm = mmOf(box.value);
    key('Escape');
    await sleep(300);
    return values.some((v) => Math.abs(mm - v) <= 1e-3);
  }

  // place may be one point or a list of candidates. A label press that lands on other geometry makes
  // Onshape take it as a second entity and wait for a third press, so no value box opens (seen live:
  // a circle's label at 45 degrees fell on a part's corner). Then the next candidate is tried.
  async function dimension(vp, at, place, value) {
    const places = Array.isArray(place[0]) ? place : [place];
    let box = null;
    let spot = null;
    let unsettled = false;
    for (const p of places) {
      spot = p;
      await activate(SEL.sketchTools.dimension);
      await pressCanvas(vp, at[0], at[1]);
      await pressCanvas(vp, p[0], p[1]);
      const got = await settledBox();
      box = got.box;
      unsettled = unsettled || !!got.unsettled;
      if (box) break;
      key('Escape');
      await sleep(300);
    }
    if (!box) {
      return {
        ok: false, value, reason: unsettled ? 'The value box kept changing and never settled: the dimension was undone; try again'
          : 'No value box opened: the press missed the geometry',
      };
    }
    const measured = box.value;
    await setField(box, value);
    const closed = !visible(doc.querySelector(SEL.canvasValueBox));
    return { ok: closed, value, measured, spot };
  }

  /** Screen scale of the current view, from a drawn length in px and Onshape's measured value in mm. */
  // A measured length in mm, whatever unit the document shows ("1.078972 in" is 27.406 mm).
  function mmOf(measured) {
    try {
      const q = scalar(String(measured));
      if (q && (q.kind === 'length' || q.kind === 'unitless')) return q.amount;
    } catch {
      return NaN;
    }
    return NaN;
  }

  function pxPerMm(px, measured) {
    const mm = mmOf(measured);
    return mm > 0 ? px / mm : null;
  }

  /** The open sketch's row state: 'error: <message>', 'underdefined', or 'defined'. */
  /** Name of the open sketch: the dialog starts with it ("Base profile Sketch plane Top plane ..."). */
  function openSketchName() {
    const d = openDialog();
    const m = d && SEL.sketchDialogPattern.exec(reader.text(d));
    return m ? m[1] : null;
  }

  async function sketchState() {
    const name = openSketchName();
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
    const seen = noticeMark();
    await activate(name);
    // Canvas picks first, then rows: pressing in the viewport scrolls the (virtualized) feature list back
    // to the sketch, which takes a row revealed earlier out of the page again.
    const spots = picks.filter((p) => typeof p !== 'string');
    // An icon of the point read just before took the press, and nothing said so: a short upright slot stayed without its
    // Vertical (read live 2026-12-26).
    if (spots.length) await iconsGone(vp, spots[0][0], spots[0][1]);
    for (const p of spots) await pressCanvas(vp, p[0], p[1]);
    for (const p of picks) {
      if (typeof p === 'string') {
        await onRow(p, async (label) => {
          press(label);
          await sleep(400);
        });
      }
    }
    await sleep(500);
    key('Escape');
    await sleep(300);
    const state = await sketchState();
    if (state && state.indexOf('error') === 0) {
      // An over-constrained sketch cannot be solved; undo this constraint so the sketch stays usable.
      await activate(SEL.tools.undo);
      await sleep(900);
      return { ok: false, constraint: name, state, undone: true, stateAfterUndo: await sketchState() };
    }
    // A pick of the wrong kind (a vertex where an edge is needed) is refused with a notice, and the sketch
    // stays solvable, so the state alone would look like success.
    const refused = notices(seen).filter((n) => SEL.unusableEntitiesPattern.test(n));
    if (refused.length) return { ok: false, constraint: name, state, notice: refused, reason: 'Onshape could not use the picks' };
    return { ok: !!state, constraint: name, state };
  }

  function withUnits(v) {
    return typeof v === 'number' ? v + ' mm' : String(v);
  }

  const readout = () => reader.text(doc.querySelector(SEL.selectionReadout));

  /**
   * Let go of everything selected with Space, Onshape's own key for it: the readout is empty about 0.1 s later (read live
   * 2026-12-25), where Escape does nothing in some browsers. Returns whether it is empty. The wait is far longer than
   * that for a busy page: given up on too early, the press that follows selects the thing again.
   */
  async function letGo() {
    // Sent to a focused field the key would be typed into it.
    if (doc.activeElement && doc.activeElement !== doc.body && doc.activeElement.blur) doc.activeElement.blur();
    key(' ');
    return !!(await waitFor(() => !readout(), 1500, 30));
  }

  /**
   * What the readout shows for a press once fits(text) says it is the one asked for, or null. A press that took something
   * else is known by its own readout staying for `linger` ms: the full wait is only for a readout that never comes.
   */
  async function readoutFor(fits, wait, linger = 500) {
    const asked = Date.now();
    let other = '';
    let since = 0;
    const r = await waitFor(() => {
      const text = readout();
      if (text && fits(text)) return { text };
      if (!text || text !== other) {
        other = text;
        since = Date.now();
        return null;
      }
      return Date.now() - since >= linger ? { text: null } : null;
    }, Math.min(wait, patience()), 50);
    if (r && r.text) answers.push(Date.now() - asked);
    // One forgotten for each press without any answer: after a few of them the whole time is waited again.
    if (!r || answers.length > 8) answers.shift();
    return r ? r.text : null;
  }

  /**
   * How long an answer is worth waiting for in this tab: four times the slowest of the last ones. 41 answers in one sketch
   * came within 0.24 s, and four presses that selected nothing took 2.5 s each to give up on (read live 2026-12-26).
   */
  const answers = [];
  const patience = () => (answers.length < 5 ? Infinity : Math.max(800, 4 * Math.max(...answers)));

  /**
   * Drop what a press at (x, y) selected: Space, and Escape for a tool that is still on. The same press again is the
   * fallback, for a selection that stays (seen live: a circle left selected blocked the next extrude's selection check).
   */
  async function deselect(vp, x, y) {
    const dropped = await letGo();
    key('Escape');
    if (!dropped) {
      await pressCanvas(vp, x, y);
      await waitFor(() => !readout(), 1000);
    }
    await sleep(100);
  }

  /**
   * Press at (x, y), read what that selected once fits(text), and let go of it. The readout changes about 0.25 s after
   * the press, so what an earlier press left selected is let go first: its text would be read as this press's (seen
   * live 2026-12-26: a slot's far end read as its near one, and an exact slot was refused). null when it stays.
   */
  async function readPress(vp, x, y, fits, wait, linger) {
    if (readout() && !(await letGo())) {
      key('Escape');
      if (!(await waitFor(() => !readout(), 500, 30))) return null;
    }
    await iconsGone(vp, x, y);
    await pressCanvas(vp, x, y, null, false, READING);
    const text = await readoutFor(fits, wait, linger);
    await deselect(vp, x, y);
    return text;
  }

  /**
   * Model coordinates [x, y, z] in mm of the sketch point under a viewport press, read from Onshape's
   * selection readout ("Point: 0.000mm 19.060mm -24.919mm"). Lets go of it afterwards, since selections in a
   * sketch accumulate. null when the press did not select exactly one point.
   */
  async function pointAt(vp, x, y, wait = 2500, linger = undefined) {
    const text = await readPress(vp, x, y, (t) => /^Point:/.test(t), wait, linger);
    if (!text) return null;
    const nums = (text.match(/-?[\d.]+(?=\s*mm)/g) || []).map(Number);
    return nums.length === 3 ? nums : null;
  }

  /**
   * Diameter in mm of the circle whose edge is under a viewport press, from Onshape's readout
   * ("Diameter:8.000mm"). null when the press did not select one circle.
   */
  async function diameterAt(vp, x, y) {
    const text = await readoutAt(vp, x, y, SEL.diameterReadout);
    const m = text && SEL.diameterReadout.exec(text);
    return m ? Number(m[1]) : null;
  }

  /** The selection readout for a press at (x, y) once it matches pattern (any text when none), or null. */
  async function readoutAt(vp, x, y, pattern, wait = 2500) {
    return readPress(vp, x, y, (t) => !pattern || pattern.test(t), wait);
  }

  /**
   * pointAt, nudged a few px when the exact spot reads nothing: a constraint icon or a dimension's
   * witness line can sit on a point and take the press (seen live: a tangency icon over an arc's end at
   * 3 px/mm). The readout gives the selected point's exact coordinates, so callers that compare them
   * with what they expect are not fooled by a nudge.
   */
  async function pointNear(vp, x, y) {
    for (const [dx, dy] of [[0, 0], [0, -3], [-3, 0], [3, 0], [0, 3]]) {
      const read = await pointAt(vp, x + dx, y + dy);
      if (read) return read;
    }
    return null;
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

  // Calibration line ends as fractions of the canvas size from its centre (x right, y down).
  const FRAME_SPOTS = [
    [[-0.17, 0.11], [0.13, -0.15]],
    [[0.19, 0.17], [-0.11, -0.09]],
    [[-0.21, -0.18], [0.07, 0.14]],
  ];

  /**
   * The open sketch's view, measured rather than assumed: a throwaway line is drawn between two screen
   * points, Onshape's readout gives the model coordinates of its ends, and the line is undone. Returns
   * the Origin's screen position and the signed px per mm along the plane's two axes, which are the
   * plane's world axes in order: Top (X, Y), Front (X, Z), Right (Y, Z). Seen live on Top: 6.4 px/mm,
   * origin 0.5 px from the canvas centre.
   */
  async function sketchFrame() {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const plane = unsureOf;
    const seen = await frameAsSeen();
    if (plane === null || unsureOf !== plane || !Number.isInteger(seen.across)) return seen;
    // "n" keeps whatever turn the camera had: seen live 2026-12-26, one plane came up straight, upside down, from below
    // or not turned at all, after the views Top, Bottom, Top again and isometric. The points read tell which default
    // plane it is parallel to, so that one's named view is used, now and for the next sketch on the plane.
    const view = ['Right', 'Front', 'Top'][seen.across];
    unsureOf = null;
    planeViews.set(plane, view);
    if (seen.ok && seen.sx > 0 && seen.sy < 0) return seen;
    viewFor(view);
    await sleep(900);
    openedOn = { sketch: openSketchName(), view };
    return frameAsSeen();
  }

  /** The view as it is. `across` is the world axis (0, 1, 2 for X, Y, Z) the sketch plane lies across, where it could be read. */
  async function frameAsSeen() {
    const vp = viewport();
    const r = vp.el.getBoundingClientRect();
    // An end that lands on drawn or shown geometry snaps to it (seen live: a hole's centre under the
    // first end gave unequal scales across and up), so other spots are tried before giving up. Each
    // pair spans unequal distances across and up, so swapped axes cannot pass the uniform-scale check.
    let last = null;
    for (const [p, q] of FRAME_SPOTS) {
      last = await frameFrom(vp, r, [p[0] * r.width, p[1] * r.height], [q[0] * r.width, q[1] * r.height]);
      if (last.ok || !last.retry || (unsureOf !== null && Number.isInteger(last.across))) break;
    }
    if (last.retry) delete last.retry;
    return last;
  }

  async function frameFrom(vp, r, p, q) {
    await activate(SEL.sketchTools.line);
    await sleep(300);
    // Unsnapped: an end that snaps to a nearby point (a hole's centre) is read back somewhere else and
    // spoils the scale.
    await unsnapped(async () => {
      await pressCanvas(vp, p[0], p[1]);
      for (let i = 1; i <= 5; i++) move(vp, vp.cx + p[0] + ((q[0] - p[0]) * i) / 5, vp.cy + p[1] + ((q[1] - p[1]) * i) / 5);
      await pressCanvas(vp, q[0], q[1]);
    });
    key('Escape');
    await sleep(300);
    const started = Date.now();
    const a = await pointAt(vp, p[0], p[1]);
    const b = await pointAt(vp, q[0], q[1]);
    // How long to wait below for a point that should be gone: as long as one end took to read, deselecting included.
    const patience = Math.max(1000, Math.min(2500, (Date.now() - started) / 2));
    const lengthOn = async (t = 0.5) => {
      const m = SEL.lengthReadout.exec((await readoutAt(vp, p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, null, 800)) || '');
      return m ? Number(m[1]) : null;
    };
    // Undo only a line that is known to exist: with nothing drawn, Undo would remove the user's
    // previous edit instead. Neither end may read with the line there all the same (seen live 2026-12-26, zoomed out from
    // a slot): one line under two places along it is the calibration line, and another spot is tried after the Undo.
    if (!a && !b) {
      const [one, two] = [await lengthOn(0.35), await lengthOn(0.65)];
      if (one === null || two === null || Math.abs(one - two) > 0.01) {
        const ends = [];
        for (const e of [p, q]) ends.push((await readoutAt(vp, e[0], e[1], null, 1500)) || 'nothing');
        // A new document can be in inches, as this account's are (seen live 2026-12-28).
        if (ends.some((e) => SEL.otherUnitPoint.test(e))) {
          return { ok: false, reason: 'This document is not in millimetres: cancelSketch(), then setUnits() (it changes the unit for everyone in the document, ' +
            'so ask first), and open the sketch again (points read ' + ends.join(' and ') + ')' };
        }
        return { ok: false, reason: 'Could not read the calibration line; nothing was undone (its ends read ' + ends.join(' and ') +
          ', its length ' + one + ' and ' + two + ')' };
      }
    }
    // With one end read, the line gives its length itself: without it a slow Undo could not be told from a corner of a
    // part under that end (seen live 2026-12-26).
    const length = a && b ? Math.hypot(...a.map((n, i) => n - b[i])) : await lengthOn();
    await activate(SEL.tools.undo);
    await sleep(900);
    // Anything but a point under the press (a part's face or edge) says at once that the line's end is gone.
    const ends = async () => [await pointAt(vp, p[0], p[1], patience, 0), await pointAt(vp, q[0], q[1], patience, 0)];
    let left = await ends();
    if (left[0] || left[1] || (!a && !b)) {
      // A point is still there: the line's own end, or a corner of a part that was there all along (seen live
      // 2026-12-25). The line itself tells them apart.
      const stays = async () => {
        // Under parts the other end does not read, and what does in the middle can be a part's edge or nothing (seen live
        // the same day in the whole view). A loose line leaves no sketch fully defined.
        if (!(a && b) && (await sketchState()) === 'defined') return false;
        if (length === null) return (await ends()).some(Boolean);
        const now = await lengthOn();
        return now !== null && Math.abs(now - length) <= 0.01;
      };
      // A big Part Studio takes longer to undo: the line was gone some seconds later (seen live 2026-12-26, 315 features).
      const undone = Date.now();
      let there = await stays();
      while (there && Date.now() - undone < 8000) {
        await sleep(700);
        there = await stays();
      }
      if (there) return { ok: false, reason: 'The calibration line was not undone' };
      // It may have gone only after its ends were read.
      left = await ends();
      // An end that read as that corner was not the line's end, so the scale would be wrong: another spot.
      const same = (x, y) => !!x && !!y && x.every((n, i) => Math.abs(n - y[i]) <= 1e-6);
      if (same(a, left[0]) || same(b, left[1])) return { ok: false, retry: true, reason: 'An end of the calibration line lies on a corner of a part' };
    }
    // One end read and the line undone: the other end most likely landed on drawn geometry, so another
    // spot is tried (seen live 2026-12-24 in a sketch with several loose lines).
    if (!a || !b) return { ok: false, retry: true, reason: 'Could not read the calibration line' };
    const moved = [0, 1, 2].filter((i) => Math.abs(b[i] - a[i]) > 1e-6);
    if (moved.length !== 2) return { ok: false, retry: true, reason: 'The sketch plane is not one of Top, Front or Right' };
    const [hu, hv] = moved;
    const sx = (q[0] - p[0]) / (b[hu] - a[hu]);
    const sy = (q[1] - p[1]) / (b[hv] - a[hv]);
    if (!(Math.abs(Math.abs(sx) - Math.abs(sy)) <= 0.02 * Math.abs(sx))) {
      return { ok: false, retry: true, reason: 'The view is not straight onto the sketch plane', across: 3 - hu - hv };
    }
    const ox = p[0] - a[hu] * sx;
    const oy = p[1] - a[hv] * sy;
    return { ok: true, origin: [ox, oy], sx, sy, pxPerMm: Math.abs(sx), axes: [hu, hv], fixed: a[3 - hu - hv], across: 3 - hu - hv,
      size: [r.width, r.height] };
  }

  // How much the view has been scaled since the frame was measured. Onshape keeps the model's height
  // in view when the canvas height changes, so the picture grows or shrinks with it (seen live
  // 2026-12-20: a bar above the page went away mid-run, the canvas grew 855 → 899 px and the shapes
  // about 6 % with it). 1 when the canvas cannot be measured.
  const viewScale = (frame) => {
    if (!frame.size || !(frame.size[1] > 0)) return 1;
    let h = 0;
    try { h = viewport().el.getBoundingClientRect().height; } catch { return 1; }
    return h > 0 ? h / frame.size[1] : 1;
  };
  const toPx = (frame, [u, v]) => {
    const k = viewScale(frame);
    return [k * (frame.origin[0] + u * frame.sx), k * (frame.origin[1] + v * frame.sy)];
  };

  /** The other way round: [u, v] mm of a point in px. */
  const toMm = (frame, [x, y]) => {
    const k = viewScale(frame);
    return [(x / k - frame.origin[0]) / frame.sx, (y / k - frame.origin[1]) / frame.sy].map((n) => Math.round(n * 100) / 100);
  };

  /**
   * Where each dimension's text is, for editDimension later: a list of { of, value, mm, label }. rows are
   * [of, dimension, mm]; what is not a dimension (a constraint, a failed one) is left out.
   */
  function labelsOf(frame, rows) {
    return rows.filter(([, d]) => d && d.ok && (d.spot || d.label))
      .map(([of, d, mm]) => ({ of, value: d.value, ...(d.deg === undefined ? { mm: Math.round((d.mm === undefined ? mm : d.mm) * 1e6) / 1e6 }
        : { deg: Math.round(d.deg * 1e6) / 1e6 }), label: (d.label || toMm(frame, d.spot)).map((n) => Math.round(n * 100) / 100) }));
  }

  function onCanvas(frame, pts, margin = 20) {
    return pts.every(([x, y]) => Math.abs(x) < frame.size[0] / 2 - margin && Math.abs(y) < frame.size[1] / 2 - margin &&
      !onViewCube(frame, [x, y]));
  }

  // The view cube and its arrows are part of the canvas, in the upper right corner. A press there turns the view
  // instead of drawing (seen live 2026-12-25: a rectangle's corner on it reset a zoomed view, and nothing was
  // drawn), so that corner counts as off screen.
  const VIEW_CUBE = [165, 170];
  const onViewCube = (frame, [x, y]) => x > frame.size[0] / 2 - VIEW_CUBE[0] && y < VIEW_CUBE[1] - frame.size[1] / 2;

  /** A place for a dimension's label, moved onto the canvas and below the view cube when it is not there. */
  function labelSpot(frame, [x, y]) {
    const [hx, hy] = frame.size.map((n) => n / 2 - 15);
    const spot = [Math.max(-hx, Math.min(hx, x)), Math.max(-hy, Math.min(hy, y))];
    return onViewCube(frame, spot) ? [spot[0], VIEW_CUBE[1] - frame.size[1] / 2 + 15] : spot;
  }

  // Read a sketch point back and compare it with where it should be, in the plane's mm.
  async function checkPoint(frame, uv) {
    const vp = viewport();
    const [x, y] = toPx(frame, uv);
    const read = await pointNear(vp, x, y);
    const got = read && [read[frame.axes[0]], read[frame.axes[1]]];
    const ok = !!got && Math.abs(got[0] - uv[0]) <= 1e-3 && Math.abs(got[1] - uv[1]) <= 1e-3;
    return { ok, expected: uv, read: got };
  }

  /**
   * Whether a sketch point is at uv, for a place expected to be empty. checkPoint tries five spots for 2.5 s each before
   * it says no, 13 s for every empty place; a press that takes something shows it in about 0.3 s, so two short tries do.
   */
  async function pointThere(frame, uv) {
    const vp = viewport();
    const [x, y] = toPx(frame, uv);
    for (const dy of [0, -3]) {
      const read = await pointAt(vp, x, y + dy, 1000);
      if (read) return frame.axes.every((axis, i) => Math.abs(read[axis] - uv[i]) <= 1e-3);
    }
    return false;
  }

  // True once the point that should be at uv reads exactly right along one axis (0 across, 1 up).
  const landedAt = (frame, uv, which) => async () => {
    const read = (await checkPoint(frame, uv)).read;
    return !!read && Math.abs(read[which] - uv[which]) <= 1e-3;
  };

  // The default plane through the Origin across one of the sketch's axes: u = 0 or v = 0.
  const zeroPlane = (frame, which) => SEL.planes[[2, 1, 0][frame.axes[which]]];

  /** Hold two points (px) in mirror image about the plane u = 0 (which 0) or v = 0 (which 1). */
  async function centreAbout(frame, points, which) {
    const about = zeroPlane(frame, which);
    return Object.assign(await constrain('Symmetric', [...points, about]), { about });
  }

  /**
   * Where a model point shows on screen in a named view: the view is measured in a throwaway sketch on
   * its default plane (cancelled, so nothing is left behind) and keeps that camera afterwards. `at` is
   * [u, v] in that plane's mm. Returns { ok, look, spot } with spot in px from the viewport's centre. Back, Left and
   * Bottom are measured on Front, Right and Top, and take their mm: only the side they are seen from is another.
   */
  async function aimAt(view, at) {
    const count = reader.featureCount();
    const { plane = view } = SEL.backViews[view] || {};
    const opened = await newSketch(plane, { view });
    if (!opened.ok) return { ok: false, reason: 'Could not open a sketch on ' + plane + ' to calibrate the view' };
    const look = await frameThenCancel(count);
    if (openDialog()) return { ok: false, reason: 'The calibration sketch did not close' };
    if (!look.ok) return { ok: false, reason: 'Calibration: ' + look.reason };
    const spot = toPx(look, at);
    if (!onCanvas(look, [spot], 40)) return { ok: false, reason: 'That point is off the canvas in the ' + view + ' view' };
    return { ok: true, look, spot };
  }

  /**
   * Start a sketch on a part's flat face, picked the way a user would: look along a named view and press
   * the face at a point given in that view's plane mm ([u, v], as for sketches on that plane).
   *   sketchOnFace({ view: 'Top', at: [40, 30] })  // the face seen from above at x 40, y 30
   * The view is calibrated first in a throwaway sketch on the default plane (cancelled, so nothing is
   * left behind), which maps mm to the screen. The press must give a sketch on a face, not on a plane,
   * and the new sketch must lie parallel to the view: its height along the view's normal is returned as
   * offset (mm along X, Y or Z for Right, Front and Top).
   */
  async function sketchOnFace({ view, at } = {}) {
    if (!SEL.namedViews[view]) return { ok: false, reason: 'view must be Top, Front or Right' };
    if (!Array.isArray(at) || at.length !== 2 || !at.every(Number.isFinite)) {
      return { ok: false, reason: 'Expected at: [u, v] in mm' };
    }
    const count = reader.featureCount();
    const aimed = await aimAt(view, at);
    if (!aimed.ok) return aimed;
    const { look, spot } = aimed;
    if (!(await clearSelection())) return selectionFailure();
    await pressCanvas(viewport(), spot[0], spot[1]);
    await sleep(400);
    await activate(SEL.tools.newSketch);
    const d = await waitFor(() => openDialog());
    const dialog = d ? reader.text(d) : '';
    if (!SEL.sketchOnFacePattern.test(dialog)) {
      if (d) await cancelSketch(count);
      return { ok: false, reason: 'The press did not pick a face', dialog };
    }
    viewFor(view);
    await sleep(900);
    let frame;
    try {
      frame = await sketchFrame();
    } catch (e) {
      frame = { ok: false, reason: e.message };
    }
    if (!frame.ok || frame.axes.join() !== look.axes.join()) {
      await cancelSketch(count);
      return { ok: false, reason: frame.ok ? 'The face is not parallel to the ' + view + ' plane' : frame.reason, dialog };
    }
    measuredView = { sketch: openSketchName(), frame };
    return { ok: true, dialog, offset: frame.fixed, pxPerMm: frame.pxPerMm };
  }

  /**
   * One placement dimension: from the default plane where u = 0 (which 0) or v = 0 (which 1) to an edge
   * or point at px `at`, typed as |distance|. A press on the Origin itself can take a plane's edge-on line instead (seen live:
   * an angle of 90 degrees). So the plane is pressed on its edge-on line well away from the Origin, and
   * the value Onshape measures must match the drawn distance before anything is typed. A mismatch is
   * undone and the Origin point tried instead, for documents with hidden planes, then the plane's row in
   * the feature list (see pickRow). Zero is a Coincident
   * constraint with the plane picked by name, which constraints accept.
   */
  /**
   * Deselect rows picked in the open sketch (a plane pressed on its edge-on line), leaving the sketch's own
   * row alone. Escape does not always drop them (seen live in Chrome on macOS: Top stayed selected), and
   * a plane left selected joins the next Dimension's picks and makes the wrong dimension. True once
   * none is left selected.
   */
  async function dropPicks() {
    const own = openSketchName();
    const stray = () => Array.from(doc.querySelectorAll(SEL.listItem + '.' + SEL.selectedClass))
      .filter((r) => reader.text(r.querySelector(SEL.listItemName)) !== own);
    for (let i = 0; i < 3; i++) {
      const rows = stray();
      if (!rows.length) return true;
      for (const r of rows) {
        press(r.querySelector(SEL.listItemLabel) || r);
        await sleep(200);
      }
    }
    return !stray().length;
  }

  /**
   * Press a row as a pick for the tool that is on, and wait until Onshape has taken it. It marks the row 0.6 s after
   * the press and takes it into the tool about 0.1 s later (read live 2026-12-26): a label pressed before that gave a
   * dimension to something else (18.06 mm where the plane was 10 mm away).
   */
  async function pickRow(name) {
    return onRow(name, async (label) => {
      const row = label.closest(SEL.listItem) || label;
      press(label);
      const taken = await waitFor(() => row.classList.contains(SEL.selectedClass), 2500, 50);
      await sleep(500);
      return !!taken;
    });
  }

  // The spot (px) or row that last gave a placement its reference in the open sketch, for each axis. See placeFrom.
  let workedRef = { sketch: null, refs: [null, null] };
  const sameSpot = (a, b) => Number(typeof a === 'string' || typeof b === 'string' ? a === b : Math.hypot(a[0] - b[0], a[1] - b[1]) < 1);

  // Whether each default plane is hidden, as last seen: name -> true or false. The feature list is virtualized, so this
  // is read whenever those rows are in the page, as they are when newSketch picks a plane.
  const planesHidden = new Map();
  function notePlanes() {
    for (const r of doc.querySelectorAll(SEL.listItem + '.' + SEL.defaultFeatureClass)) {
      planesHidden.set(reader.text(r.querySelector(SEL.listItemName)), r.classList.contains(SEL.hiddenRowClass));
    }
  }

  /**
   * What a placement is measured from, in the order to try: the spots on the plane's line that are on the canvas, then
   * the Origin. A hidden plane has no line to press (seen live 2026-12-25: four presses wasted for each distance). Last its
   * row in the feature list, which also takes a hidden plane: a line drawn through the Origin takes the press meant for
   * it (seen live 2026-12-26). Exported for tests.
   */
  function placingTries(frame, plane, spots, hidden) {
    const last = [{ ref: frame.origin, via: SEL.origin }, { ref: plane, via: plane }];
    return [...(hidden ? [] : spots.filter((ref) => onCanvas(frame, [ref])).map((ref) => ({ ref, via: plane }))), ...last];
  }

  // text: what to type instead of the number, an expression for the coordinate itself (so turned round when that is
  // negative: a dimension is never less than 0).
  async function placeFrom(frame, at, label, distance, which, landed, text) {
    const place = labelSpot(frame, label);
    const typed = text ? (distance < 0 ? plainText('-(' + text + ')') : text) : null;
    const plane = zeroPlane(frame, which);
    if (Math.abs(distance) < 1e-9) return constrain('Coincident', [at, plane]);
    const vp = viewport();
    // u = 0 is upright on screen and v = 0 across. Press its line on the side away from the shape,
    // 160 px out: a plane is drawn only as large as the model, so a press further out can miss it
    // (seen live at 598 px).
    const [ox, oy] = frame.origin;
    const side = (which ? at[0] - ox : at[1] - oy) >= 0 ? -1 : 1;
    // A part lying along the plane's line takes a press there instead of the plane (seen live: a
    // dimension to a part's edge, whose typed value never landed). So the line is tried at several
    // reaches, the side away from the shape first, then the Origin.
    const onLine = (reach) => (which ? [ox + reach, oy] : [ox, oy + reach]);
    notePlanes();
    const tries = placingTries(frame, plane, [160 * side, -160 * side, 320 * side, -320 * side].map(onLine), planesHidden.get(plane));
    // Where parts cover the plane's line, each try costs seconds: the reference that worked last in this sketch first.
    const known = workedRef.sketch === openSketchName() ? workedRef.refs[which] : null;
    if (known) tries.sort((a, b) => sameSpot(b.ref, known) - sameSpot(a.ref, known));
    const want = Math.abs(distance);
    let stuck = false;
    let unsettled = false;
    for (const t of tries) {
      key('Escape');
      // A row that stays selected would join this dimension's picks: never dimension with one.
      if (!(await dropPicks())) {
        stuck = true;
        continue;
      }
      await activate(SEL.sketchTools.dimension);
      // A row goes after the point: a press on the canvas scrolls the list away from it.
      if (typeof t.ref !== 'string') await pressCanvas(vp, t.ref[0], t.ref[1]);
      await pressCanvas(vp, at[0], at[1]);
      if (typeof t.ref === 'string') {
        await pickRow(t.ref);
      }
      await pressCanvas(vp, place[0], place[1]);
      const settled = await settledBox();
      const box = settled.box;
      unsettled = unsettled || !!settled.unsettled;
      const measured = box ? box.value : null;
      const mm = mmOf(measured);
      if (box && Math.abs(mm - want) <= Math.max(0.5, 0.03 * want)) {
        await setField(box, typed || withUnits(want));
        key('Escape');
        await sleep(200);
        // A measured value can match by coincidence (an edge 20 mm long when the offset is 20 mm):
        // only a read-back of the moved geometry proves the dimension is the placement. The geometry
        // can take a second or more to move on a slow machine, so the read-back is retried.
        let ok = false;
        for (let i = 0; i < 4 && !ok; i++) {
          if (i) await sleep(600);
          ok = !visible(doc.querySelector(SEL.canvasValueBox)) && (await landed());
        }
        if (ok) {
          if (workedRef.sketch !== openSketchName()) workedRef = { sketch: openSketchName(), refs: [null, null] };
          workedRef.refs[which] = t.ref;
          return { ok: true, value: typed || withUnits(want), measured, from: t.via, mm: want, label: toMm(frame, place) };
        }
        await activate(SEL.tools.undo);
        await sleep(900);
        // Onshape can keep the dimension and undo only the typed value. Its label is still where it was
        // placed, holding the measured or the typed value: then it is undone too.
        if (await dimensionLeftAt(vp, place, [mm, want])) {
          await activate(SEL.tools.undo);
          await sleep(900);
          // Still one there: it is an older dimension with the same value and label place, and the second undo took
          // back something else. (Looking for one before every placement cost 2 s each; this comes up almost never.)
          if (await dimensionLeftAt(vp, place, [mm, want])) {
            await activate(SEL.tools.redo);
            await sleep(900);
          }
        }
        continue;
      }
      // Escape would commit the wrong dimension at its measured value: undo it.
      key('Escape');
      await sleep(300);
      if (box) {
        await activate(SEL.tools.undo);
        await sleep(900);
      }
    }
    // A typed value only lands while the page has keyboard focus: without it Onshape keeps the drawn
    // value and the read-back fails (seen live in an unfocused browser pane, 2026-12-18).
    const unfocused = doc.hasFocus && !doc.hasFocus() ? '; the page does not have keyboard focus: click it once' : '';
    const held = stuck ? '; a row other than the sketch stayed selected' : '';
    if (unsettled) {
      return { ok: false, reason: 'The value box kept changing and never settled (each dimension undone); try again' + unfocused + held, value: withUnits(want) };
    }
    return { ok: false, reason: 'No placement pick measured ' + want + ' mm from ' + plane + unfocused + held, value: withUnits(want) };
  }

  /**
   * Corner rectangle with typed width and height.
   * at: bottom-left corner in px from the viewport centre (x right, y down). size: on-screen size before
   * the dimensions set it. Draw it near the final size (size = [width, height] times pxPerMm from an
   * earlier action on the same view) so the edges barely move when the values are typed.
   * anchor: 'origin' then makes the bottom-left corner coincident with the Origin; with the two
   * dimensions that leaves the sketch fully defined (state 'defined', checked into ok).
   */
  async function drawRectangle({ width, height, at = [-300, 150], size = [180, 90], anchor, center, typed = {} }) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    if (center) return placedRectangle({ width, height, center, typed });
    const vp = viewport();
    await hidePartsForSketch();
    const [ax, ay] = at;
    await activate(SEL.sketchTools.rectangle);
    await sleep(300);
    await unsnapped(async () => {
      await pressCanvas(vp, ax, ay);
      for (let i = 1; i <= 6; i++) move(vp, vp.cx + ax + (i * size[0]) / 6, vp.cy + ay - (i * size[1]) / 6);
      await pressCanvas(vp, ax + size[0], ay - size[1]);
    });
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
      w = await dimension(vp, [wx, ay], [[wx, ay + 60], [wx, ay + 35], [wx, ay - size[1] - 60]], typed.width || withUnits(width));
      if (w.ok) scale = pxPerMm(size[0], w.measured);
      dims.push(w);
    }
    // The first dimension typed in a sketch scales the whole sketch about its centre by value/measured
    // (seen live: a 120 x 70 px rectangle became 48 x 28 px around the same centre). In a sketch that
    // already has a dimension, only the dimensioned edges move, the left, the right or both by half.
    // Try the scaled position first, then those.
    const measuredMm = w && w.ok ? mmOf(w.measured) : NaN;
    const k = typeof width === 'number' && measuredMm > 0 ? width / measuredMm : 1;
    const cx = ax + size[0] / 2;
    const cy = ay - size[1] / 2;
    const scaled = ([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k];
    const shift = w && w.ok && scale && typeof width === 'number' ? (measuredMm - width) * scale : 0;
    const tries = (shift ? [0, shift, -shift, shift / 2, -shift / 2] : [0]).map((dx) => ([x, y]) => [x + dx, y]);
    if (k !== 1) tries.unshift(scaled);
    if (height !== undefined) {
      let h = null;
      // After scaling the edge can be short (20 px), and a third of the way along is then inside a
      // corner's snap radius: aim at its middle instead.
      for (const at of tries) {
        const [ex, ey] = at === scaled ? scaled([ax, cy]) : at([ax, hy]);
        h = await dimension(vp, [ex, ey], [[ex - 70, ey], [ex - 40, ey], [ex + size[0] * k + 70, ey]], typed.height || withUnits(height));
        if (h.ok) break;
      }
      dims.push(h);
    }
    key('Escape');
    await sleep(300);
    let anchored = null;
    if (anchor === 'origin') {
      for (const at of tries) {
        const [px, py] = at([ax, ay]);
        // Only press Coincident where there is a point: a press on an edge would pin the edge instead.
        if (!(await pointAt(vp, px, py))) continue;
        anchored = await constrain('Coincident', [[px, py], SEL.origin]);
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

  // A press within about 8 px of a circle's centre, across and up, takes the centre: a square, so 11 px out on a diagonal still
  // does. One up to 4 px outside the circle takes the circle (read live 2026-12-26 with radii of 5 to 12 px). So a small
  // circle is pressed a little outside, as far as its angle (radians) needs, and one under 9 px in radius is refused. (The
  // least was 12 px until 0.86.0: a screw hole on a wide part could not be drawn.)
  const LEAST_RADIUS = 9;
  /** The refusal for something `px` across on screen where `least` px are needed. */
  const tooSmall = (px, least) => ({ ok: false, reason: 'Too small on screen to pick: ' + px.toFixed(1) + ' px across, ' + least +
    ' are needed: zoom in (zoomTo)' });
  const gripPx = (radiusPx, angle) => Math.max(radiusPx, 9 / Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))));

  /**
   * Where to press a circle for its diameter and where its label goes, at 45 degrees: 40 px further out, as one close to a
   * small circle lands back on it and the value box never opens. clear(p): px from p to what else is drawn. A label on
   * another curve picks that curve (seen live 2026-12-26: a hole in a hexagon, whose edge was in the way on every side), so
   * places with 14 px round them come first, further out when need be. In px, y down. Exported for tests.
   */
  function diameterSpots(x, y, radiusPx, clear = () => Infinity) {
    const tries = [40, 65, 90, 120].flatMap((off) => [[1, -1], [-1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => {
      const at = (r) => [x + sx * r * Math.SQRT1_2, y + sy * r * Math.SQRT1_2];
      const place = at(radiusPx + off);
      return { at: at(gripPx(radiusPx, Math.PI / 4)), place, gap: Math.min(14, clear(place)) };
    }));
    return tries.sort((a, b) => b.gap - a.gap).slice(0, 4);
  }

  // What diameterSpots needs to know of the geometry drawn so far (see drawnBefore).
  const clearOf = (frame, drawn) => drawn && ((p) => (onCanvas(frame, [p]) ? clearance(toMm(frame, p), drawn) * frame.pxPerMm : -1));

  async function circleDiameter(vp, x, y, radiusPx, diameter, clear) {
    let d = null;
    for (const { at, place } of diameterSpots(x, y, radiusPx, clear)) {
      d = await dimension(vp, at, place, typeof diameter === 'string' ? diameter : withUnits(diameter));
      if (d.ok) break;
    }
    return d;
  }

  /**
   * Centre-point circle. at: centre in px from the viewport centre. diameter: typed value (leave it out to
   * size the circle by a constraint such as Equal or Tangent instead). anchor: 'origin' makes the centre
   * coincident with the Origin (applied last). onPoint: a point is drawn where the centre goes, and Onshape's snapping
   * holds the centre to it.
   */
  async function drawCircle({ diameter, at = [0, 0], radiusPx = 60, anchor, center, clear, onPoint = false, typed = {} }) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    if (center) return placedCircle({ diameter, center, typed });
    const vp = viewport();
    await hidePartsForSketch();
    const [x, y] = at;
    await activate(SEL.sketchTools.circle);
    await sleep(300);
    if (onPoint) {
      await hoverCanvas(vp, x, y);
      await pressCanvas(vp, x, y);
    }
    await unsnapped(async () => {
      if (!onPoint) await pressCanvas(vp, x, y);
      for (let i = 1; i <= 5; i++) move(vp, vp.cx + x + (i * radiusPx) / 5, vp.cy + y);
      await pressCanvas(vp, x + radiusPx, y);
    });
    key('Escape');
    await sleep(300);
    const dims = [];
    if (diameter !== undefined) dims.push(await circleDiameter(vp, x, y, radiusPx, typed.diameter || diameter, clear));
    key('Escape');
    await sleep(300);
    const anchored = anchor === 'origin' ? await constrain('Coincident', [[x, y], SEL.origin]) : null;
    // The view does not move while sketching, so this scale lets a later viewport pick (an edge for a
    // fillet, say) be computed from the typed sizes instead of guessed from a screenshot.
    const scale = dims[0] && dims[0].ok ? pxPerMm(2 * radiusPx, dims[0].measured) : null;
    const state = await sketchState();
    // As in rectangle: an origin anchor that left the sketch underdefined missed, whatever
    // constrain reported. Seen live: the centre pick hit a part, and constrain still said ok.
    return {
      ok: dims.every((d) => d.ok) && (!anchored || anchored.ok) && (anchor !== 'origin' || state === 'defined'),
      dimensions: dims,
      anchored,
      state,
      pxPerMm: scale,
    };
  }

  /**
   * Run fn with the sketch's constraint icons hidden. Onshape draws an icon at each edge's middle, and on
   * a small shape (a rectangle shrunk by its first dimension) the icons cover the edges and catch the
   * presses meant for them ("A dimension cannot be created between these items").
   */
  const finiteMm = (...v) => v.every((n) => typeof n === 'number' && Number.isFinite(n));

  /**
   * A rectangle centred at center: [u, v] mm in the sketch plane's axes, fully defined by its width and
   * height and by its place. Centred on an axis (u or v is 0) it is held there by Symmetric about that
   * plane, as a person would do it: with a distance to one edge instead, a later change of width moves only
   * the other edge and the shape is no longer centred, though the sketch still reads defined. Off an axis,
   * its nearer edge is dimensioned from the plane, by an expression when the centre or the size is one: a
   * variable width then grows both ways from the centre asked for. It is drawn where it belongs at the measured view scale,
   * so typing the sizes barely moves it, and two opposite corners are read back.
   * related, around: for u and v, the edge of an earlier rectangle that coordinate is given from (see placedCircle).
   */
  async function placedRectangle({ width, height, center, related = [], around, typed = {} }, measured) {
    if (!finiteMm(width, height, ...[].concat(center)) || center.length !== 2 || !(width > 0 && height > 0)) {
      return { ok: false, reason: 'center needs [u, v] and numeric width and height in mm' };
    }
    const frame = measured || (await openSketchView());
    if (!frame.ok) return frame;
    const [cu, cv] = center;
    const lo = [cu - width / 2, cv - height / 2];
    const hi = [cu + width / 2, cv + height / 2];
    const a = toPx(frame, lo);
    const b = toPx(frame, hi);
    const at = [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
    const size = [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])];
    if (Math.min(...size) < 24) return { ...tooSmall(Math.min(...size), 24), frame };
    if (!onCanvas(frame, [a, b, frame.origin])) return { ok: false, reason: 'Shape or Origin off screen: zoom out (zoomTo)', frame };
    const drawn = await drawRectangle({ width, height, at, size, typed });
    if (!drawn.ok) return Object.assign(drawn, { frame });
    // The edge nearer the Origin across, and the one nearer it up and down, picked 30% along their length.
    const centreAt = (i) => ({ mm: center[i], text: typed.center && typed.center[i] });
    const { at: eu, text: euText } = await placingEdge(centreAt(0), { mm: width, text: typed.width });
    const { at: ev, text: evText } = await placingEdge(centreAt(1), { mm: height, text: typed.height });
    const across = toPx(frame, [eu, lo[1] + 0.3 * height]);
    const upDown = toPx(frame, [lo[0] + 0.3 * width, ev]);
    const below = Math.max(a[1], b[1], frame.origin[1]) + 45;
    const right = Math.max(a[0], b[0], frame.origin[0]) + 45;
    const given = (i) => placeRelated(frame, { center, width, height }, i, related[i], around, landedAt(frame, lo, i));
    const placed = [
      related[0] ? await given(0) : cu === 0 ? await centreAbout(frame, [a, toPx(frame, [hi[0], lo[1]])], 0)
        : await placeFrom(frame, across, [(frame.origin[0] + across[0]) / 2, below], eu, 0, landedAt(frame, lo, 0), euText),
      related[1] ? await given(1) : cv === 0 ? await centreAbout(frame, [a, toPx(frame, [lo[0], hi[1]])], 1)
        : await placeFrom(frame, upDown, [right, (frame.origin[1] + upDown[1]) / 2], ev, 1, landedAt(frame, lo, 1), evText),
    ];
    const corner = await checkPoint(frame, lo);
    // The opposite corner too: a width or height whose typed value did not land leaves the first
    // corner right and the sketch fully defined (seen live: a 40 mm side drawn 39.958 mm).
    const far = await checkPoint(frame, hi);
    const state = await sketchState();
    return {
      ok: drawn.ok && placed.every((d) => d && d.ok) && corner.ok && far.ok && state === 'defined',
      labels: labelsOf(frame, [['width', drawn.dimensions[0], width], ['height', drawn.dimensions[1], height],
        ...[0, 1].map((i) => [related[i] ? related[i].name : 'uv'[i], placed[i]])]),
      reason: (placed.find((d) => d && !d.ok && d.reason) || {}).reason,
      dimensions: drawn.dimensions, placed, corner, far, state, pxPerMm: frame.pxPerMm,
    };
  }

  /**
   * Which earlier circle a new one is lined up with, the way a person ties a row of holes instead of giving the same
   * distance to each: { both } an earlier circle on the same centre, else { u, v } one with the same u and one with the
   * same v. Only a coordinate written the same way counts (the same number, or the same text). A u or v at 0 is held on
   * the plane itself, and a centre on the Origin on that. earlier: [{ center, diameter, text: [u, v], polygon }]. Exported for tests.
   */
  function circleTies(center, text, earlier) {
    const near = (c, i) => Math.abs(c.center[i] - center[i]) < 1e-9;
    const same = (c, i) => near(c, i) && ((c.text && c.text[i]) || undefined) === ((text && text[i]) || undefined);
    // A circle before a polygon: Concentric can be picked on its rim.
    const here = center[0] === 0 && center[1] === 0 ? [] : earlier.filter((c) => same(c, 0) && same(c, 1));
    const both = here.find((c) => !c.polygon) || here[0];
    if (both) return { both };
    // Two centres in one place cannot be picked apart.
    const line = (i) => center[i] === 0 ? undefined : earlier.find((c) => same(c, i) && !near(c, 1 - i));
    return { u: line(0), v: line(1) };
  }

  // The edges of a rectangle a shape can be placed from: which coordinate each gives, and on which side it is.
  const EDGES = { left: [0, -1], right: [0, 1], bottom: [1, -1], top: [1, 1] };

  /**
   * One coordinate (which: 0 for u, 1 for v) of a circle's centre given from an earlier shape, as a person dimensions a
   * hole from the edge or the hole it belongs to: { of, edge, by } is `by` mm in from that edge of rectangle `of`,
   * { of, by } is `by` mm from the centre of circle `of`, negative for the other way. mm: by worked out, text: by when it
   * is an expression. Returns { at, mm, text, key, name, target, edge } or { problem }. key: the same for two circles
   * given the same way, so that the second is lined up with the first (see circleTies).
   * own: [width, height] of the shape when it is a rectangle, such as a pocket in a plate. by is then the gap between
   * the two rectangles' edges on that side, which is what a person measures there. Exported for tests.
   */
  function relatedTo({ of, edge }, which, earlier, mm, text, own) {
    const item = Number.isInteger(of) ? earlier[of] : undefined;
    // A polygon is measured from as its circle is.
    const target = item && item.polygon ? { circle: item.polygon } : item;
    if (!target || !(target.rectangle || (target.circle && !own))) return { problem: 'of must be the index of an earlier rectangle' + (own ? '' : ', circle or polygon') };
    const { center, width, height } = target.rectangle || target.circle;
    if (!Array.isArray(center) || !finiteMm(center[which])) return { problem: 'shape ' + of + ' has no center to work from' };
    const name = which ? 'v' : 'u';
    const key = JSON.stringify([of, edge || null, text || mm]);
    if (target.circle) {
      if (edge !== undefined) return { problem: 'edge is for a rectangle, and shape ' + of + ' is a ' + (item.polygon ? 'polygon' : 'circle') };
      if (!mm) return { problem: 'by must not be 0: give both shapes the same ' + name + ' to line them up' };
      return { at: center[which] + mm, mm, text, key, target, name: name + ' from shape ' + of };
    }
    const size = which ? height : width;
    if (!Object.keys(EDGES).includes(edge) || EDGES[edge][0] !== which) {
      return { problem: name + ' needs edge: ' + (which ? "'bottom' or 'top'" : "'left' or 'right'") + ' of rectangle ' + of };
    }
    const room = size - (own ? own[which] : 0);
    if (!(mm > 0 && mm < room)) {
      return { problem: room > 0 ? 'by is measured into the rectangle from its edge: more than 0 and less than ' + room + ' mm' : 'it does not fit in shape ' + of };
    }
    const sign = EDGES[edge][1];
    return { at: center[which] + sign * (size / 2 - mm - (own ? own[which] / 2 : 0)), mm, text, key, target, edge, name: name + ' from the ' + edge + ' edge of shape ' + of };
  }

  /**
   * For a shape that is centred in an earlier rectangle: the gap to that one's left and lower edge (from the centre, for a
   * round one, see boxOf) in place of a distance from the plane, as a person places holes or a window in a plate. It then
   * moves with the plate, and where a size is a variable the gap is worked out from both, so it stays centred too.
   * Returns options.related with those added. A coordinate at 0 is left to Symmetric about the plane, and one given from
   * another shape as it is. The centre has to be written the same way (see circleTies), and the gap to be at least
   * `least` mm, or the two edges cannot be picked apart. earlier: the shapes before it. Exported for tests.
   */
  function centredIn({ center, width, height, related = [], typed = {} }, earlier, least) {
    const own = [width, height];
    const names = ['width', 'height'];
    const out = [related[0], related[1]];
    const written = (t, i) => (t && t.center && t.center[i]) || undefined;
    for (const i of [0, 1]) {
      if (out[i] || center[i] === 0) continue;
      const of = earlier.findLastIndex(({ rectangle: r }) => r && Math.abs(r.center[i] - center[i]) < 1e-9 && written(r.typed, i) === written(typed, i) &&
        [r.width, r.height].every((n, k) => (n - own[k]) / 2 - Math.abs(r.center[k] - center[k]) >= least));
      if (of < 0) continue;
      const r = earlier[of].rectangle;
      const outer = [r.width, r.height][i];
      const [a, b] = [r.typed || {}, typed].map((t) => t[names[i]]);
      const text = !(a || b) ? undefined : plainText(own[i] === 0 ? lengthText(outer, a, true) + ' / 2'
        : '(' + lengthText(outer, a) + ' - ' + lengthText(own[i], b, true) + ') / 2');
      out[i] = relatedTo({ of, edge: i ? 'bottom' : 'left' }, i, earlier, (outer - own[i]) / 2, text, own);
    }
    return out;
  }

  /**
   * Where to press for the other end of such a dimension, in mm: the circle's centre, or a point on the straight part of
   * the edge, 30% from the end nearer the new centre (a middle can sit on a plane's line).
   */
  function relatedPick({ target, edge }, center) {
    if (!edge) return target.circle.center;
    const { center: c, width, height, cornerRadius = 0 } = target.rectangle;
    const size = [width, height];
    const [which, sign] = EDGES[edge];
    const other = 1 - which;
    const out = [0, 0];
    out[which] = c[which] + (sign * size[which]) / 2;
    out[other] = c[other] + (center[other] >= c[other] ? 0.2 : -0.2) * (size[other] - 2 * cornerRadius);
    return out;
  }

  /**
   * Where the label of a dimension from `ref` to `center` along one axis goes: beside both shapes, on the side the centre
   * is nearer to, at the first distance that is clear of what is drawn and of the labels there are. All in mm.
   */
  function relatedLabel({ target, edge }, which, ref, center, radius, { drawn, labels, pxPerMm }) {
    const other = 1 - which;
    const box = edge ? target.rectangle : null;
    const half = box ? (which ? box.width : box.height) / 2 : 0;
    const mid = box ? box.center[other] : (center[other] + ref[other]) / 2;
    const reach = box ? half : Math.abs(center[other] - ref[other]) / 2 + Math.max(radius, target.circle.diameter / 2);
    const first = center[other] >= mid ? 1 : -1;
    const spots = [30, 50, 75].flatMap((px) => [first, -first].map((side) => {
      const p = [0, 0];
      p[which] = (ref[which] + center[which]) / 2;
      p[other] = mid + side * (reach + px / pxPerMm);
      return p;
    }));
    const free = (p) => clearance(p, drawn) * pxPerMm >= 14 && labels.every((l) => Math.hypot(l[0] - p[0], l[1] - p[1]) * pxPerMm >= 28);
    return spots.find(free) || spots[0];
  }

  /**
   * Where to press an edge beside a slot from `from` to `to` that is still `half` mm to each side: Onshape draws it 20 mm wide
   * whatever is asked, so one 10 mm from the edge has its side lying on it. The middle of the longer free piece of the edge,
   * or undefined (the usual spot) when neither is `least` mm long. Exported for tests.
   */
  function edgeBeside({ target, edge }, from, to, half, least) {
    const [p, q] = edgeLine(target.rectangle, edge);
    const other = 1 - EDGES[edge][0];
    const lo = Math.min(from[other], to[other]) - half;
    const hi = Math.max(from[other], to[other]) + half;
    const [a] = [[p[other], lo], [hi, q[other]]].sort((x, y) => y[1] - y[0] - (x[1] - x[0]));
    if (a[1] - a[0] < least) return undefined;
    const out = p.slice();
    out[other] = (Math.max(a[0], p[other]) + Math.min(a[1], q[other])) / 2;
    return out;
  }

  /** The straight part of a rectangle's edge, as two points in mm. */
  function edgeLine({ center, width, height, cornerRadius = 0 }, edge) {
    const [which, sign] = EDGES[edge];
    const half = [width / 2, height / 2];
    return [-1, 1].map((end) => [0, 1].map((i) => center[i] + (i === which ? sign * half[i] : end * (half[i] - cornerRadius))));
  }

  /**
   * The dimension for one coordinate given from another shape (see relatedTo), proved by reading back the point that
   * `landed` looks at. shape: the circle ({ diameter }) or rectangle ({ width, height }) being placed, with its center.
   * ref: where to press on the other shape, when the usual spot is taken.
   */
  async function placeRelated(frame, shape, which, from, around, landed) {
    const { center } = shape;
    const own = shape.diameter === undefined ? edgeLine({ ...shape, cornerRadius: 0 }, from.edge) : null;
    const ref = shape.ref || relatedPick(from, center);
    const place = relatedLabel(from, which, ref, own ? own[0] : center, (shape.diameter || 0) / 2, Object.assign({ pxPerMm: frame.pxPerMm }, around));
    const mm = Math.abs(from.mm);
    const value = from.text ? (from.mm < 0 ? plainText('-(' + from.text + ')') : from.text) : mm;
    const d = await dimensionBetween(own ? { kind: 'parallel', lines: [edgeLine(from.target.rectangle, from.edge), own], value, place }
      : { kind: which ? 'vertical' : 'horizontal', from: ref, to: center, value, place }, frame);
    key('Escape');
    await sleep(200);
    let ok = false;
    for (let i = 0; i < 4 && d.ok && !ok; i++) {
      if (i) await sleep(600);
      ok = await landed();
    }
    return Object.assign(d, { ok, mm, reason: d.ok || ok ? (ok ? undefined : 'The centre did not come to its place from there') : d.reason });
  }

  /**
   * One constraint in place of a placement dimension. It counts only when the centre then reads at the right place; else
   * it is undone, and null says to use a dimension after all.
   */
  async function tieCircle(name, picks, landed) {
    const tie = await constrain(name, picks);
    if (tie.ok && (await landed())) return tie;
    if (tie.ok) {
      await activate(SEL.tools.undo);
      await sleep(900);
    }
    return null;
  }

  /**
   * A circle centred at center: [u, v] mm, fully defined by its diameter and its position from the Origin, or from the
   * circles it lines up with (ties, see circleTies): Concentric, or Vertical and Horizontal between the centres.
   * equalTo: the centre of an earlier circle of the same diameter in this sketch. The new circle then
   * gets an Equal constraint to it instead of its own diameter, as a CAD user would (one size to edit
   * for a row of holes); if Equal does not take, the diameter is typed after all.
   * related: for u and v, the edge or circle that coordinate is measured from instead of the plane (see relatedTo), with
   * around: { drawn, labels }, what a label has to stay clear of. drawn: the same for the diameter's label.
   */
  async function placedCircle({ diameter, center, equalTo, ties = {}, related = [], around, drawn: near, typed = {} }, measured) {
    if (!finiteMm(diameter, ...[].concat(center)) || center.length !== 2 || !(diameter > 0)) {
      return { ok: false, reason: 'center needs [u, v] and a numeric diameter in mm' };
    }
    const frame = measured || (await openSketchView());
    if (!frame.ok) return frame;
    const c = toPx(frame, center);
    const radiusPx = (diameter / 2) * frame.pxPerMm;
    const clear = clearOf(frame, near);
    if (radiusPx < LEAST_RADIUS) return { ...tooSmall(2 * radiusPx, 2 * LEAST_RADIUS), frame };
    if (!onCanvas(frame, [[c[0] - radiusPx, c[1] - radiusPx], [c[0] + radiusPx, c[1] + radiusPx], frame.origin])) {
      return { ok: false, reason: 'Shape or Origin off screen: zoom out (zoomTo)', frame };
    }
    let drawn;
    let equal = null;
    // Drawn on the centre of a polygon: a press on that one's circle, for Concentric, can take the corner beside it (seen
    // live 2026-12-26: the hole went to the corner).
    const onPoint = !!(ties.both && ties.both.polygon);
    if (equalTo) {
      drawn = await drawCircle({ at: c, radiusPx, onPoint });
      if (!drawn.ok) return Object.assign(drawn, { frame });
      // Both circles pressed at their lowest point, clear of the diameter label (45 degrees out) and of
      // the placement labels (above and beside).
      const t = toPx(frame, equalTo);
      equal = await constrain('Equal', [[c[0], c[1] + radiusPx], [t[0], t[1] + radiusPx]]);
      const vp = viewport();
      // Equal can pair the circle with the wrong curve and still leave a solvable sketch (seen live: a
      // hole came out 10 mm for 8): the size read back decides, and a wrong one is undone.
      const got = equal.ok ? await diameterAt(vp, c[0], c[1] + radiusPx) : null;
      if (equal.ok && (got === null || Math.abs(got - diameter) > 1e-3)) {
        await activate(SEL.tools.undo);
        await sleep(900);
        equal = Object.assign(equal, { ok: false, undone: true, read: got });
      }
      if (!equal.ok) drawn.dimensions = [await circleDiameter(vp, c[0], c[1], radiusPx, typed.diameter || diameter, clear)];
    } else {
      drawn = await drawCircle({ diameter, at: c, radiusPx, clear, onPoint, typed });
      if (!drawn.ok) return Object.assign(drawn, { frame });
    }
    const placed = [];
    const [cu, cv] = center;
    const rim = (circle) => {
      const [x, y] = toPx(frame, circle.center);
      return [x, y + (circle.diameter / 2) * frame.pxPerMm];
    };
    const landed = [landedAt(frame, center, 0), landedAt(frame, center, 1)];
    // Two rims closer than this on screen cannot be told apart by a press.
    const concentric = ties.both && !ties.both.polygon && Math.abs(ties.both.diameter - diameter) * frame.pxPerMm >= 16
      ? await tieCircle('Concentric', [[c[0], c[1] + radiusPx], rim(ties.both)], async () => (await landed[0]()) && landed[1]()) : null;
    if (cu === 0 && cv === 0 && !related[0] && !related[1]) {
      placed.push(await constrain('Coincident', [c, SEL.origin]));
    } else if (concentric) {
      placed.push(concentric);
    } else if (onPoint && (await sketchState()) === 'defined') {
      placed.push({ ok: true, constraint: 'Coincident', snapped: true });
    } else {
      // Centre to plane is a point-to-line distance: no label direction to get wrong.
      const above = Math.min(c[1] - radiusPx, frame.origin[1]) - 45;
      const beside = Math.max(c[0] + radiusPx, frame.origin[0]) + 45;
      const level = (circle, name, i) => circle ? tieCircle(name, [c, toPx(frame, circle.center)], landed[i]) : null;
      const given = (i) => related[i] ? placeRelated(frame, { center, diameter }, i, related[i], around, landed[i]) : null;
      placed.push((await level(ties.u, 'Vertical', 0)) || (await given(0)) ||
        (await placeFrom(frame, c, [(c[0] + frame.origin[0]) / 2, above], cu, 0, landed[0], typed.center && typed.center[0])));
      placed.push((await level(ties.v, 'Horizontal', 1)) || (await given(1)) ||
        (await placeFrom(frame, c, [beside, (c[1] + frame.origin[1]) / 2], cv, 1, landed[1], typed.center && typed.center[1])));
    }
    const centre = await checkPoint(frame, center);
    // The size is read back like the centre: a typed diameter or an Equal can both miss.
    let size = null;
    // At its lowest point, then lower right and lower left: on a pitch circle the first can lie on that circle too, and
    // read its diameter (seen live 2026-12-26).
    for (const deg of [90, 40, 140]) {
      size = await diameterAt(viewport(), ...polar(c, radiusPx, deg));
      if (size !== null && Math.abs(size - diameter) <= 1e-3) break;
    }
    const state = await sketchState();
    return {
      ok: placed.every((d) => d && d.ok) && centre.ok && state === 'defined' &&
        (drawn.dimensions || []).every((d) => d && d.ok) && size !== null && Math.abs(size - diameter) <= 1e-3,
      labels: labelsOf(frame, [['diameter', (drawn.dimensions || [])[0], diameter],
        ...[0, 1].map((i) => [related[i] ? related[i].name : 'uv'[i], placed[i]])]),
      dimensions: drawn.dimensions, equal, placed, centre, diameter: size,
      reason: (placed.find((d) => d && !d.ok && d.reason) || {}).reason, state, pxPerMm: frame.pxPerMm,
    };
  }

  async function iconsHidden(fn) {
    let hidden = false;
    try {
      const box = dialogParam(SEL.labels.showConstraints).querySelector(SEL.checkboxInput);
      if (box && box.checked) {
        await fill(SEL.labels.showConstraints, false);
        hidden = true;
      }
    } catch {
      hidden = false;
    }
    let result;
    try {
      result = await fn();
    } finally {
      // Restoring must not replace the drawing's own result (or its error): the shape is already drawn.
      if (hidden) {
        try {
          await fill(SEL.labels.showConstraints, true);
        } catch (e) {
          if (result && typeof result === 'object') result.iconsLeftHidden = e.message;
        }
      }
    }
    return result;
  }

  // The sketch Ghost Draft hid the parts in, and which: { sketch, names, surfaces, opened }, names null for all of them,
  // opened when the Surfaces group had to be opened to read its rows. A cancelled sketch brings them back by itself, a
  // closed one leaves them hidden (both seen live 2026-12-22), so closeSketch shows them again. Kept on the page like
  // HIDDEN_KEY: forgotten, they could not be told from parts the user hid.
  const SKETCH_KEY = '__ghostDraftSketchParts';
  const sketchParts = () => win[SKETCH_KEY] || null;
  let partsTriedIn = null;
  // The open sketch's measured view, kept for later dimensions in it: the camera does not move while
  // sketching, and each measurement draws and undoes a line. Forgotten when a sketch opens or closes.
  let measuredView = null;

  // The whole view of each default plane (Top, Front, Right) as it was last measured, and the sketch that still shows
  // it, not zoomed: { sketch, view }. The next sketch on that plane opens on the same view, so zoomTo can aim by it.
  const wholeViews = new Map();
  let openedOn = null;
  function forgetView() {
    measuredView = null;
    openedOn = null;
  }
  // A person can turn or zoom the view between two actions: with the wheel, a key, or a press on the view cube. Only
  // their own input is trusted by the browser, never what is dispatched here. Forgetting costs one measurement.
  const byHand = (e) => { if (e.isTrusted) forgetView(); };
  for (const type of ['wheel', 'keydown', 'mousedown']) win.addEventListener(type, byHand, { capture: true, passive: true });
  const showsWhole = () => (openedOn && openedOn.sketch === openSketchName() ? openedOn.view : null);

  /**
   * The part rows in the page. Rows are siblings, so those after the Parts heading up to the next heading
   * are read without a scan of the whole list per row (isPartRow scans for a row with no heading above
   * it, which is only so once the parts list is scrolled past its heading).
   */
  function partRowsInPage() {
    const heading = doc.querySelector('.' + SEL.partsHeadingClass);
    if (!heading) return Array.from(doc.querySelectorAll(SEL.listItem)).filter(isPartRow);
    const rows = [];
    for (let el = heading.nextElementSibling; el; el = el.nextElementSibling) {
      if (!el.matches(SEL.listItem)) continue;
      if (el.classList.contains(SEL.notSelectableClass)) break;
      if (isPartRow(el)) rows.push(el);
    }
    return rows;
  }

  // The surface rows in the page, by their icon: in a long group the heading can be scrolled out.
  const hasSurfaceIcon = (row) => Array.from(row.querySelectorAll('use')).some((u) => (u.getAttribute('href') || u.getAttribute('xlink:href')) === SEL.surfaceIcon);
  const surfaceRowsInPage = () => Array.from(doc.querySelectorAll(SEL.listItem))
    .filter((el) => !el.classList.contains(SEL.notSelectableClass) && !el.classList.contains(SEL.userFeatureClass) && hasSurfaceIcon(el));

  /**
   * The last n names of the parts list, where Onshape puts what a new feature made, or undefined when they cannot be read.
   * A long list keeps only the rows near the visible ones in the page, so comparing parts() before and after misses them.
   */
  async function lastParts(n, box = partsScroller()) {
    if (box) await scrollBox(box, box.scrollHeight, 400);
    let names = partRowsInPage().map((r) => reader.text(r));
    if (box) await scrollBox(box, 0, 400);
    if (names.length < n) {
      const all = new Set();
      await walkParts(() => { for (const r of partRowsInPage()) all.add(reader.text(r)); });
      names = Array.from(all);
    }
    return names.length < n ? undefined : names.slice(-n);
  }

  /** Run visit() with every stretch of the virtualized parts list in the page, from the top, and end at the top. */
  async function walkParts(visit) {
    const box = partsScroller();
    if (box && box.scrollTop) await scrollBox(box, 0, 250);
    await visit();
    if (box) {
      while (await stepList(box, { wait: 250 })) await visit();
      // Back to the top, where the Parts heading and its eye are.
      if (box.scrollTop) await scrollBox(box, 0, 250);
    }
  }

  /** The same for the open Surfaces group, which is below the parts: from its heading on, and the list stays there. */
  async function walkSurfaces(visit) {
    if (!(await groupInPage(SEL.surfacesGroup))) {
      await walkParts(visit);
      return;
    }
    const box = partsScroller();
    await visit();
    while (box && (await stepList(box, { wait: 250 }))) await visit();
  }

  // What partVisibility and setPartsShown work on: the rows of one kind, and the way past all of them.
  const PARTS = { rows: partRowsInPage, walk: walkParts };
  const SURFACES = { rows: surfaceRowsInPage, walk: walkSurfaces };

  const isHidden = (row) => row.classList.contains(SEL.hiddenRowClass);

  /**
   * Every part as name -> hidden, or every surface with SURFACES. Two of one name, one hidden and one not: the name
   * reads null. surfacesShow on the result: the Surfaces heading was passed, and its eye says that some show.
   */
  async function partVisibility(kind = PARTS) {
    const seen = new Map();
    await kind.walk(() => {
      const heading = groupHeading(SEL.surfacesGroup);
      const eye = heading && heading.querySelector(SEL.rowEye);
      if (eye && eye.getAttribute('data-bs-original-title') === SEL.menu.hideAllSurfaces) seen.surfacesShow = true;
      for (const r of kind.rows()) {
        const n = reader.text(r);
        seen.set(n, seen.has(n) && seen.get(n) !== isHidden(r) ? null : isHidden(r));
      }
    });
    return seen;
  }

  /**
   * Hide or show the named parts (or surfaces, with SURFACES) with each row's own eye, which selects nothing, in one
   * walk through the list (a second one for a press that was lost). Returns { done, left }: names no longer in the list
   * are in neither.
   */
  async function setPartsShown(names, show, kind = PARTS) {
    const wanted = new Set(names);
    const rows = () => kind.rows().filter((r) => wanted.has(reader.text(r)));
    const wrong = () => rows().filter((r) => isHidden(r) === show);
    const seen = new Set();
    let left = new Set();
    for (let i = 0; i < 2 && (!i || left.size); i++) {
      left = new Set();
      await kind.walk(async () => {
        for (const row of wrong()) {
          const eye = row.querySelector(SEL.rowEye);
          if (eye) press(eye);
        }
        await waitFor(() => !wrong().length, 3000);
        // Read here, with the rows in the page, rather than in a walk of its own.
        for (const r of rows()) seen.add(reader.text(r));
        for (const r of wrong()) left.add(reader.text(r));
      });
    }
    const there = names.filter((n) => seen.has(n));
    return { done: there.filter((n) => !left.has(n)), left: there.filter((n) => left.has(n)) };
  }

  /**
   * Hide or show every part with the eye on the "Parts (n)" heading, which reads "Hide all parts" while
   * any part shows and "Show all parts" once all are hidden (read live 2026-12-22, also inside a sketch).
   * One press, no menu, and nothing gets selected. True once the eye reads the other way round and every part row in the
   * page is as asked. The rows alone do not tell: those out of the page can be otherwise (seen live 2026-12-25: the
   * first ones hidden by hand, and nothing was pressed for the 35 below them).
   */
  async function setAllParts(show) {
    // partVisibility, always read first, leaves the parts list at its top, where the heading is.
    const title = () => {
      const eye = doc.querySelector(SEL.partsHeadingEye);
      return eye && (eye.getAttribute('data-bs-original-title') || eye.getAttribute('title'));
    };
    const turn = async (from, to, shown) => {
      if (title() !== from) return false;
      press(doc.querySelector(SEL.partsHeadingEye));
      return !!(await waitFor(() => title() === to && partRowsInPage().every((r) => isHidden(r) !== shown), 3000));
    };
    const { hideAllParts, showAllParts } = SEL.menu;
    // Some parts hidden and some shown, the eye reads "Hide all parts": to show them all, the rest are hidden first.
    if (title() !== showAllParts && !(await turn(hideAllParts, showAllParts, false))) return false;
    return !show || turn(showAllParts, hideAllParts, true);
  }

  /**
   * Hide every part for the rest of the open sketch, tried once per sketch. In a crowded Part Studio a
   * press meant for the sketch can take a part's edge that lies under it on screen, and the Dimension
   * tool then waits for a third pick and opens no value box (seen live 2026-12-22: a rectangle's side on
   * a part's edge). With parts hidden already, by the user or by showOnly, those are noted first, and only the others
   * are shown again later. True once no part shows.
   */
  async function hidePartsForSketch() {
    const name = openSketchName();
    if (!name) return false;
    const before = sketchParts();
    if (partsTriedIn === name) return !!before && before.sketch === name;
    partsTriedIn = name;
    const parts = await partVisibility();
    const done = !parts.size || (await hideForSketch(name, parts, before));
    return (!parts.surfacesShow || (await hideSurfaces(name))) && done;
  }

  /**
   * The surfaces that show, hidden for the open sketch as the parts are: a surface's edge under a press is taken like a
   * part's. (They stayed in view until 0.79.0; seen live 2026-12-26 across a sketch on Right.) Those the user hid are
   * not touched, so the rows have to be read, in an open group.
   */
  async function hideSurfaces(name) {
    // Read with its heading in the page: a group the user has open stays open afterwards.
    await groupInPage(SEL.surfacesGroup);
    const open = groupOpen(SEL.surfacesGroup);
    if (!(await revealGroup(SEL.surfacesGroup))) return false;
    const states = Array.from(await partVisibility(SURFACES));
    const showing = states.some(([, hidden]) => hidden === null) ? [] : states.filter(([, hidden]) => !hidden).map(([n]) => n);
    const record = Object.assign({ sketch: name, names: [] }, sketchParts());
    // Recorded before the presses, for the same reason as the parts.
    win[SKETCH_KEY] = Object.assign(record, { surfaces: Array.from(new Set([...(record.surfaces || []), ...showing])), opened: record.opened || !open });
    const done = !!showing.length && !(await setPartsShown(showing, false, SURFACES)).left.length;
    await scrollPartsToTop();
    return done;
  }

  async function hideForSketch(name, parts, before) {
    const states = Array.from(parts);
    // Which of two parts with one name the user hid cannot be told afterwards.
    if (states.some(([, hidden]) => hidden === null)) return false;
    const showing = states.filter(([, hidden]) => !hidden).map(([n]) => n);
    // Recorded before the press: a hide that takes longer than the wait still has to be undone by closeSketch. What an
    // earlier sketch left hidden (one the user closed by hand) is still to be shown again too.
    const all = before ? before.names === null : showing.length === parts.size;
    win[SKETCH_KEY] = Object.assign({}, before, { sketch: name, names: all ? null : Array.from(new Set([...(before ? before.names : []), ...showing])) });
    if (!showing.length) return true;
    // The heading's eye hides what still shows in one press, whatever was hidden before. One by one took 13 s for 35 parts
    // (read live 2026-12-25), so that is only for when the press does not take.
    const done = await setAllParts(false);
    if (done || showing.length === parts.size) return done;
    return !(await setPartsShown(showing, false)).left.length;
  }

  // Kept on the page, not in this closure: Ghost Draft can be injected again before showAgain() is called, and
  // the parts would then stay hidden with nothing knowing of it.
  const HIDDEN_KEY = '__ghostDraftHiddenParts';
  const hiddenByShowOnly = () => win[HIDDEN_KEY] || (win[HIDDEN_KEY] = []);

  /**
   * Hide every other part, so that a face or an edge of the named part(s) can be picked in a crowded Part
   * Studio: showOnly('Part 5'). Only parts that show now are hidden, and they are remembered: showAgain()
   * shows exactly those, so parts the user hid stay hidden. (Onshape's own Isolate closes when another tool
   * opens, read live 2026-12-25.) Not inside a sketch, where Ghost Draft hides parts by itself.
   */
  async function showOnly(parts) {
    const names = rowNames(parts, 1);
    if (!names) return { ok: false, reason: 'Name the part to show, or a list of different parts' };
    if (openDialog()) return { ok: false, reason: 'Close the open dialog or sketch first' };
    if (hiddenByShowOnly().length) {
      const back = await showAgain();
      if (!back.ok) return back;
    }
    const seen = await partVisibility();
    const missing = names.filter((n) => !seen.has(n));
    if (missing.length) return { ok: false, reason: 'No part named ' + missing.join(', ') };
    const twins = Array.from(seen).filter(([, hidden]) => hidden === null).map(([n]) => n);
    if (twins.length) return { ok: false, reason: 'Two parts are named ' + twins.join(', ') + ', one hidden and one not: rename one first' };
    const away = names.filter((n) => seen.get(n));
    if (away.length) return { ok: false, reason: away.join(', ') + ' is hidden, and not by showOnly: ask the user before showing it' };
    const others = Array.from(seen).filter(([n, hidden]) => !hidden && !names.includes(n)).map(([n]) => n);
    // Noted before any press, the named ones too while the heading's eye hides them: showAgain() then puts right what is
    // cut short. That eye takes one press for all; one by one took 20 to 30 s for 54 parts (read live 2026-12-26).
    hiddenByShowOnly().push(...others);
    let left = [];
    const atOnce = others.length > names.length + 2;
    if (atOnce) {
      hiddenByShowOnly().push(...names);
      await setAllParts(false);
      left = (await setPartsShown(names, true)).left;
      if (!left.length) win[HIDDEN_KEY] = others.slice();
    }
    // The rest, and all of them when that press did not take: only parts that still show are pressed.
    if (!left.length) left = (await setPartsShown(others, false)).left;
    if (left.length) {
      const back = await showAgain();
      return { ok: false, reason: 'Could not hide or show ' + left.join(', ') + (back.ok ? '; the others are shown again' : '; ' + back.reason) };
    }
    return { ok: true, showing: names, hidden: others };
  }

  /** Show the parts showOnly hid, and only those. */
  async function showAgain() {
    // A part gone from the list since (merged into another, or undone) has nothing to show.
    const { done: shown, left } = hiddenByShowOnly().length ? await setPartsShown(hiddenByShowOnly(), true) : { done: [], left: [] };
    win[HIDDEN_KEY] = left;
    return { ok: !left.length, shown, reason: left.length ? 'Still hidden: ' + left.join(', ') : undefined };
  }

  /** Show the parts this session hid for a sketch again, once the sketch is closed or cancelled. */
  async function restoreParts() {
    const { names, surfaces, opened } = sketchParts() || {};
    if (names === undefined) return null;
    let ok;
    if (names) ok = !names.length || !(await setPartsShown(names, true)).left.length;
    else ok = !Array.from((await partVisibility()).values()).some((hidden) => hidden !== false) || (await setAllParts(true));
    // A group gone from the list since has nothing to show.
    if (surfaces && (await revealGroup(SEL.surfacesGroup))) {
      if (surfaces.length) ok = !(await setPartsShown(surfaces, true, SURFACES)).left.length && ok;
      if (opened && ok) await closeGroup(SEL.surfacesGroup);
      await scrollPartsToTop();
    }
    if (ok) win[SKETCH_KEY] = null;
    return ok;
  }

  /**
   * Finds the row of #name for revealRow. Onshape lets a later variable give the same name a new value, and what is made
   * next uses that one: the last row counts (seen live 2026-12-25: "#gd_w = 12 mm", and further down "#gd_w = 80 mm").
   */
  function variableRow(name) {
    const prefix = '#' + name + ' =';
    return Object.assign((text) => text.indexOf(prefix) === 0, { label: '"' + prefix + ' …"', last: true, filter: '#' + name });
  }

  /** What the row of #name says after its "=", or null when there is no such row. */
  async function variableNow(name) {
    const row = variableRow(name);
    try {
      return await onRow(row, (label) => reader.text(label).split('=').slice(1).join('=').trim());
    } catch (e) {
      if (e instanceof MissingRow && e.row === row) return null;
      throw e;
    }
  }

  /** The type of an existing variable, from the value in its row: a count (8) has no unit. */
  async function variableType(name) {
    let q = null;
    try {
      q = scalar((await variableNow(name)) || '');
    } catch {
      q = null;
    }
    return q && q.kind === 'unitless' ? 'Number' : q && q.kind === 'angle' ? 'Angle' : 'Length';
  }

  // The variables read while a sketch is open, for the rest of it: a variable cannot be edited meanwhile, and looking
  // for one goes through the feature list, 3 to 4 s in a long one. Six points with variables took 21 s (read live
  // 2026-12-25). A sketch has its own dialog element, so another one, also under the same name, starts anew.
  let variablesRead = { dialog: null, values: new Map() };

  /**
   * The values of variables by name, as { kind, amount } (a length in mm), read from their rows in the feature list
   * ("#w = 12 mm"; an expression shows worked out); null for one with no such row. In one walk up from the end, so the
   * first row met with a name is its last definition, the one that counts (see variableRow).
   */
  async function variableValues(names) {
    const dialog = openSketchName() ? openDialog() : null;
    if (!dialog || variablesRead.dialog !== dialog) variablesRead = { dialog, values: new Map() };
    const { values } = variablesRead;
    const missing = () => names.some((n) => !values.has(n));
    const collect = () => {
      for (const row of Array.from(doc.querySelectorAll(SEL.listItem)).reverse()) {
        const m = /^#([A-Za-z_][A-Za-z0-9_]*) =(.*)$/.exec(reader.text(row.querySelector(SEL.listItemName)));
        if (!m || values.has(m[1])) continue;
        let q = null;
        try {
          q = scalar(m[2]);
        } catch {
          q = null;
        }
        values.set(m[1], q);
      }
    };
    if (missing() && listScroller() && doc.querySelector(SEL.filterBox)) {
      // One name at a time through the filter box: a name that is not there took 44 s to miss in a walk through 327
      // features (read live 2026-12-26).
      for (const n of names.filter((x) => !values.has(x))) {
        const row = await variableNow(n);
        let q = null;
        try {
          q = row === null ? null : scalar(row);
        } catch {
          q = null;
        }
        values.set(n, q);
      }
    }
    const box = missing() ? listScroller() : null;
    if (missing() && !box) collect();
    // A second, slower pass, as in revealRow: a busy page can render rows late.
    for (const wait of box ? [300, 900] : []) {
      if (!missing()) break;
      await scrollBox(box, box.scrollHeight, wait);
      collect();
      while (missing() && (await stepList(box, { up: true, wait }))) collect();
    }
    return new Map(names.map((n) => [n, values.get(n) || null]));
  }

  /** The variables an expression uses, with their values. */
  const variablesIn = (text) => variableValues(Array.from(new Set(Array.from(text.matchAll(/#([A-Za-z_][A-Za-z0-9_]*)/g), (m) => m[1]))));

  /**
   * Work out an expression as Onshape would, to know where to draw: numbers with or without a unit, variables,
   * + - * / and brackets. read(name) gives a variable as { kind, amount }. Returns { mm } or { problem }. Lengths and
   * plain numbers do not mix in a sum ("#w - 8" has to be "#w - 8 mm"). plain: a number without a unit is wanted, as for
   * a count, returned as { n }. Exported for tests.
   */
  function lengthOf(text, read, plain = false) {
    const tokens = [];
    const re = /\s*(?:(\d+(?:\.\d*)?|\.\d+)\s*(mm|cm|m|in|ft)?(?![A-Za-z0-9_])|#([A-Za-z_][A-Za-z0-9_]*)|([-+*/()]))/y;
    while (re.lastIndex < text.length) {
      const from = re.lastIndex;
      const m = re.exec(text);
      if (!m) {
        if (!text.slice(from).trim()) break;
        return { problem: 'Cannot work out "' + text.trim() + '": use numbers, units, #variables, + - * / and brackets' };
      }
      if (m[1] !== undefined) tokens.push(m[2] ? { v: Number(m[1]) * SEL.unitFactors[m[2]][1], len: 1, text: m[1] + ' ' + m[2] } : { v: Number(m[1]), len: 0 });
      else if (m[3]) {
        const q = read(m[3]);
        if (!q || !['length', 'unitless'].includes(q.kind)) return { problem: 'No length or number variable #' + m[3] + ' was found in the feature list' };
        tokens.push({ v: q.amount, len: q.kind === 'length' ? 1 : 0 });
      } else tokens.push(m[4]);
    }
    let i = 0;
    const fail = (why) => {
      throw new Error(why);
    };
    const atom = () => {
      const t = tokens[i++];
      if (t === '-' || t === '+') {
        const x = atom();
        return t === '-' ? { v: -x.v, len: x.len } : x;
      }
      if (t === '(') {
        const x = sum();
        if (tokens[i++] !== ')') fail('a bracket is not closed');
        return x;
      }
      if (!t || typeof t === 'string') fail('it is not complete');
      return t;
    };
    const product = () => {
      let x = atom();
      while (tokens[i] === '*' || tokens[i] === '/') {
        const op = tokens[i++];
        // Read live 2026-12-26: a count of "#l / 10 mm" was refused, "#l / (10 mm)" taken.
        if (op === '/' && tokens[i] && tokens[i].text) fail('Onshape divides by the number only, not by its unit: write / (' + tokens[i].text + ')');
        const y = atom();
        if (op === '/' && y.v === 0) fail('it divides by zero');
        x = op === '*' ? { v: x.v * y.v, len: x.len + y.len } : { v: x.v / y.v, len: x.len - y.len };
      }
      return x;
    };
    const sum = () => {
      let x = product();
      while (tokens[i] === '+' || tokens[i] === '-') {
        const op = tokens[i++];
        const y = product();
        if (x.len !== y.len) fail('it adds a length and a plain number: give the number a unit, such as 8 mm');
        x = { v: op === '+' ? x.v + y.v : x.v - y.v, len: x.len };
      }
      return x;
    };
    try {
      const x = sum();
      if (i < tokens.length) fail('it is not complete');
      if (x.len !== (plain ? 0 : 1)) fail(plain ? 'it is not a plain number' : 'it is not a length');
      return Number.isFinite(x.v) ? { [plain ? 'n' : 'mm']: x.v } : { problem: 'Cannot work out "' + text.trim() + '"' };
    } catch (e) {
      return { problem: 'Cannot work out "' + text.trim() + '": ' + e.message };
    }
  }

  /** lengthOf with the variables read from the feature list. */
  async function lengthNow(text, plain) {
    const values = await variablesIn(text);
    return lengthOf(text, (name) => values.get(name), plain);
  }

  /** A pattern's count and spacing given as variables or expressions, as numbers with the text to type in typed. */
  async function resolvePattern(options) {
    const out = Object.assign({}, options);
    delete out.typed;
    for (const k of ['count', 'spacing']) {
      const v = options[k];
      if (typeof v !== 'string' || !v.includes('#')) continue;
      const r = await lengthNow(v, k === 'count');
      if (r.problem) return { problem: k + ': ' + r.problem };
      const now = k === 'count' ? r.n : r.mm;
      if (k === 'count' && !Number.isInteger(now)) return { problem: 'count: "' + v.trim() + '" works out to ' + now + ', and has to be a whole number' };
      out[k] = now;
      out.typed = Object.assign({}, out.typed, { [k]: v.trim() });
    }
    return { options: out };
  }

  /**
   * Whether an expression that is 0 now stays 0 at other values of its variables ('#w / 2 - #w / 2'), or only
   * happens to be 0 at today's ('10 mm - #w / 2'). Each variable is tried at its own other value.
   */
  async function staysZero(text) {
    const values = await variablesIn(text);
    const at = (factor) => {
      const tried = new Map(Array.from(values, ([name, q], i) => [name, q && { kind: q.kind, amount: q.amount * factor(i) }]));
      const r = lengthOf(text, (name) => tried.get(name));
      return !r.problem && Math.abs(r.mm) < 1e-6;
    };
    return at(() => 1) && at((i) => 1.1 + 0.07 * i) && at((i) => 0.9 - 0.03 * i);
  }

  /**
   * A length as text for an expression: the text it was given as, else the number of mm. operand: it follows a minus
   * or is divided, so anything more than one name or a positive number goes in brackets.
   */
  function lengthText(mm, text, operand) {
    const out = text || mm.toFixed(9).replace(/\.?0+$/, '').replace(/^-0$/, '0') + ' mm';
    return operand && !/^#\w+$/.test(out) && (text || mm < 0) ? '(' + out + ')' : out;
  }

  /**
   * An expression put together here as a person would type it: '#w / 2 + 5 mm - #w / 2' is '5 mm', '2 * (#w / 2 - 8 mm)'
   * is '#w - 16 mm'. How much of each variable is in it is found by working it out with that one at 1 and the rest at 0.
   * Left as it is when it is more than a sum of those (a variable times another, or below a division), when a unit other
   * than mm is in it, and when the sum would not be shorter. Exported for tests.
   */
  function plainText(text) {
    if (/[\d.]\s*(?:cm|m|in|ft)\b/.test(text)) return text;
    const names = Array.from(new Set(Array.from(text.matchAll(/#(\w+)/g), (m) => m[1])));
    const at = (value) => {
      const r = lengthOf(text, (name) => ({ kind: 'length', amount: value(names.indexOf(name)) }));
      return r.problem ? NaN : r.mm;
    };
    const tidy = (n) => Math.round(n * 1e9) / 1e9;
    const rest = tidy(at(() => 0));
    const parts = names.map((_, i) => tidy(at((k) => (k === i ? 1 : 0)) - rest));
    const probe = (i) => 3.7 + 1.9 * i;
    if (!(Math.abs(parts.reduce((s, n, i) => s + n * probe(i), rest) - at(probe)) < 1e-6)) return text;
    const terms = parts.map((n, i) => {
      const [much, name] = [Math.abs(n), '#' + names[i]];
      const share = Math.round(1 / much);
      return { n, text: much === 1 ? name : share > 1 && Math.abs(much - 1 / share) < 1e-9 ? name + ' / ' + share : much + ' * ' + name };
    }).concat({ n: rest, text: lengthText(Math.abs(rest)) }).filter((t) => t.n);
    const [first, ...others] = [...terms.filter((t) => t.n > 0), ...terms.filter((t) => t.n < 0)];
    const out = !first ? '0 mm' : (first.n < 0 ? '-' : '') + first.text + others.map((t) => (t.n < 0 ? ' - ' : ' + ') + t.text).join('');
    return out.length < text.length ? out : text;
  }

  /** a - b (or a + b with sign 1) as text, each given as { mm, text }. */
  const sumText = (a, b, sign = -1) => plainText(lengthText(a.mm, a.text) + (sign < 0 ? ' - ' : ' + ') + lengthText(b.mm, b.text, true));

  /**
   * The edge that places a shape of `size` centred at `centre` ({ mm, text }), across one axis: the one nearer the
   * plane, as { at, text }. text is there when either is an expression, so a variable size grows both ways from the
   * centre. An edge on the plane is tied to it, which is right only if it belongs there at every size: if not, the
   * far edge is taken.
   */
  async function placingEdge(centre, size) {
    const varies = !!(centre.text || size.text);
    const side = (sign) => ({
      at: centre.mm + (sign * size.mm) / 2,
      text: !varies ? undefined : size.text
        ? plainText(lengthText(centre.mm, centre.text) + (sign < 0 ? ' - ' : ' + ') + lengthText(size.mm, size.text, true) + ' / 2')
        : sumText(centre, { mm: size.mm / 2 }, sign),
    });
    const near = Math.abs(side(-1).at) <= Math.abs(side(1).at) ? -1 : 1;
    const first = side(near);
    return varies && Math.abs(first.at) < 1e-9 && !(await staysZero(first.text)) ? side(-near) : first;
  }

  /**
   * Sizes given as a variable ('#w') are drawn at the variable's value and typed as the variable, so the
   * dimension follows it: a later setVariable resizes the shape without a new feature. Expressions work too
   * ('#outer - 2 * #wall'), and so does each coordinate of a point (center, from, to) where keys has it. Returns { options } with
   * those values as numbers of mm and the text to type in options.typed, or { problem }.
   */
  const POINT_KEYS = ['center', 'from', 'to'];

  async function resolveSizes(options, keys) {
    if (!options || typeof options !== 'object') return { options };
    const out = Object.assign({}, options);
    const typed = {};
    const work = async (v, what) => {
      const r = await lengthNow(v);
      return r.problem ? { problem: what + ': ' + r.problem } : r;
    };
    for (const k of keys) {
      const v = options[k];
      // Only text with a # in it is worked out; anything else is left for the shape's own checks.
      if (POINT_KEYS.includes(k) || typeof v !== 'string' || !v.includes('#')) continue;
      const r = await work(v, k);
      if (r.problem) return r;
      if (!(r.mm > 0)) return { problem: k + ': "' + v.trim() + '" works out to ' + r.mm + ' mm, and has to be more than 0' };
      out[k] = r.mm;
      typed[k] = v.trim();
    }
    for (const k of keys.filter((name) => POINT_KEYS.includes(name))) {
      if (!Array.isArray(options[k]) || !options[k].some((c) => typeof c === 'string')) continue;
      out[k] = options[k].slice();
      typed[k] = [];
      for (const [i, c] of options[k].entries()) {
        if (typeof c !== 'string') continue;
        const r = await work(c, k);
        if (r.problem) return r;
        // At 0 the point is tied to the plane itself, and would not follow the variable off it.
        if (Math.abs(r.mm) < 1e-9) return { problem: k + ': "' + c.trim() + '" works out to 0: give 0, which holds it on the plane' };
        out[k][i] = r.mm;
        typed[k][i] = c.trim();
      }
    }
    if (Object.keys(typed).length) out.typed = typed;
    else delete out.typed;
    return { options: out };
  }

  async function withSizes(options, keys, run) {
    const r = await resolveSizes(options, keys);
    return r.problem ? { ok: false, reason: r.problem } : run(r.options);
  }

  const rectangle = (options) => options && options.cornerRadius !== undefined ? shapes([{ rectangle: options }]) : withSizes(options, ['width', 'height', 'center'], (o) => iconsHidden(() => drawRectangle(o)));
  const circle = (options) => withSizes(options, ['diameter', 'center'], (o) => iconsHidden(() => drawCircle(o)));

  /** Line between two canvas points, with an optional typed length. */
  async function line({ from, to, length }) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const vp = viewport();
    await activate(SEL.sketchTools.line);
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
    await activate(SEL.sketchTools.arc);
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

  /** The centre and middle of the arc between two points ([u, v] mm) with this radius: the lesser arc, its middle on `side`. */
  function planArc({ from, to, radius, side = 'above' } = {}) {
    if (!(isUV(from) && isUV(to))) return { problem: 'from and to need [u, v] in mm: the two ends of the arc' };
    if (!(finiteMm(radius) && radius > 0)) return { problem: 'radius must be a positive number of mm' };
    if (side !== 'above' && side !== 'below') return { problem: "side must be 'above' or 'below' the line between the ends" };
    const chord = Math.hypot(to[0] - from[0], to[1] - from[1]);
    if (!(chord > 1e-6)) return { problem: 'from and to must differ' };
    if (Math.abs(to[0] - from[0]) < 1e-6) return { problem: 'The ends lie one over the other: there is no above or below' };
    if (radius < chord / 2) return { problem: 'radius is less than half the distance between the ends (' + (chord / 2).toFixed(3) + ' mm)' };
    const n = [-(to[1] - from[1]) / chord, (to[0] - from[0]) / chord];
    const s = (n[1] > 0) === (side === 'above') ? 1 : -1;
    const deep = Math.sqrt(radius * radius - (chord * chord) / 4);
    const mid = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    const at = (d) => [mid[0] + s * n[0] * d, mid[1] + s * n[1] * d];
    return { center: at(-deep), through: at(radius - deep), rise: radius - deep };
  }

  /**
   * A fully defined arc between two points in the sketch plane, for a curve a surface is made from:
   * arcBetween({ from: [-80, 44], to: [80, 55], radius: 300, side: 'above' }). Each end takes its two dimensions from
   * the default planes and the arc its radius, so the sketch is left fully defined; radius and coordinates can be text such as
   * '#crown_r'. A coordinate of 0 is held on the plane instead. The centre may be far off screen.
   */
  const arcBetween = (options) => withSizes(options, ['radius', 'from', 'to'], (o) => iconsHidden(() => drawArcBetween(o)));

  async function drawArcBetween({ from, to, radius, side, typed = {} } = {}) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const plan = planArc({ from, to, radius, side });
    if (plan.problem) return { ok: false, reason: plan.problem };
    const frame = await openSketchView();
    if (!frame.ok) return frame;
    const pts = [from, to, plan.through].map((p) => toPx(frame, p));
    if (!onCanvas(frame, pts)) return { ok: false, reason: 'The arc would be off screen: zoom out (zoomTo)' };
    if (plan.rise * frame.pxPerMm < 8) return { ok: false, reason: 'The arc is too flat to draw at this zoom (it rises ' + plan.rise.toFixed(3) + ' mm)' };
    await hidePartsForSketch();
    const vp = viewport();
    await activate(SEL.sketchTools.arc);
    await sleep(300);
    await unsnapped(async () => {
      for (const [x, y] of pts) await pressCanvas(vp, x, y);
    });
    key('Escape');
    await sleep(300);
    const deg = (p) => (Math.atan2(p[1] - plan.center[1], p[0] - plan.center[0]) * 180) / Math.PI;
    const [a, b, m] = [deg(from), deg(to), deg(plan.through)];
    const dimensions = [];
    const add = (of, d) => {
      dimensions.push({ of, ok: d.ok, value: d.value, measured: d.measured });
      return d.ok ? null : { ok: false, reason: of + ': ' + d.reason, dimensions };
    };
    let failed = null;
    // Each end from the two planes, not from the Origin: a press there took the edge-on plane (seen live 2026-12-28,
    // 43.8 mm up where 80 mm across was meant).
    const [ox, oy] = frame.origin;
    for (const [name, uv, n] of [['from', from, 1], ['to', to, 2]]) {
      for (const which of [1, 0]) {
        // Pinning one end slides the other along a flat arc, 4 px for R600 (seen live the same day): press where it is.
        const drawn = toPx(frame, uv);
        const read = await pointNear(vp, drawn[0], drawn[1]);
        const at = read ? toPx(frame, [read[frame.axes[0]], read[frame.axes[1]]]) : drawn;
        const out = at[0] < ox ? -35 : 35;
        const label = which ? [at[0] + out, (at[1] + oy) / 2] : [(at[0] + ox) / 2, oy + 30 * n * (at[1] < oy ? 1 : -1)];
        failed = add(name + (which ? ' up' : ' across'),
          await placeFrom(frame, at, label, uv[which], which, landedAt(frame, uv, which), typed[name] && typed[name][which]));
        if (failed) return failed;
      }
    }
    // The radius last: typed first, it slides the free end as well.
    failed = add('radius', await dimensionBetween({ kind: 'radius', center: plan.center, size: radius,
      angle: [(a + m) / 2, (b + m) / 2, m], value: typed.radius || radius }, frame));
    if (failed) return failed;
    const state = await sketchState();
    return { ok: state === 'defined', state, dimensions, ...(state === 'defined' ? {} : { reason: 'The arc is not fully defined (' + state + ')' }) };
  }

  /** Spline through canvas points; finished with Escape. */
  async function spline({ points }) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const vp = viewport();
    await activate(SEL.sketchTools.spline);
    await sleep(300);
    for (const p of points) await pressCanvas(vp, p[0], p[1]);
    key('Escape');
    await sleep(300);
    key('Escape');
    return { ok: true };
  }

  /**
   * The geometry of a closed profile, worked out before anything is drawn. points: the first vertex as
   * [u, v] mm, then each next vertex as [u, v] (a line to it) or { to: [u, v], arc: 'tangent' } (an arc
   * leaving the previous segment tangentially). The profile closes back to the first vertex with a line,
   * or with a tangent arc when close is 'tangent'. Returns the segments (each arc with its centre and
   * radius), the enclosed area in mm², and the unit tangent where each segment ends.
   */
  function planProfile({ points, close, open } = {}) {
    if (open !== undefined && typeof open !== 'boolean') return { ok: false, reason: 'open must be true or false' };
    if (open && close) return { ok: false, reason: 'An open profile has no closing segment: leave out close' };
    if (!Array.isArray(points) || points.length < (open ? 2 : 3)) return { ok: false, reason: open ? 'An open profile needs at least 2 points' : 'A profile needs at least 3 points' };
    const verts = [];
    const kinds = [];
    const slopes = [];
    for (const [i, p] of points.entries()) {
      let to = Array.isArray(p) ? p : p && p.to;
      const arc = !Array.isArray(p) && p && p.arc;
      if (!Array.isArray(p) && p && p.angle !== undefined) {
        const r = i === 0 ? { problem: 'the first point has no line before it' } : arc ? { problem: 'an arc takes no angle' } : slopeEnd(verts[i - 1], to, p.angle);
        if (r.problem) return { ok: false, reason: 'Point ' + i + ': ' + r.problem };
        to = r.to;
        slopes[i - 1] = { deg: p.angle, free: p.free === undefined ? r.free : p.free };
      }
      if (!Array.isArray(to) || to.length !== 2 || !finiteMm(...to)) return { ok: false, reason: 'Point ' + i + ' needs [u, v] in mm' };
      if (arc && arc !== 'tangent') return { ok: false, reason: 'Point ' + i + ': arc must be "tangent"' };
      if (i === 0 && arc) return { ok: false, reason: 'The first point starts the profile: it cannot end an arc' };
      verts.push(to);
      if (i) kinds.push(arc ? 'tangent' : 'line');
    }
    if (close && close !== 'tangent') return { ok: false, reason: 'close must be "tangent" or left out' };
    if (!open) kinds.push(close ? 'tangent' : 'line');
    const n = verts.length;
    const unit = ([x, y]) => {
      const l = Math.hypot(x, y);
      return [x / l, y / l];
    };
    const segs = [];
    let area = 0;
    let dir = null;
    for (let i = 0; i < kinds.length; i++) {
      const S = verts[i];
      const E = verts[(i + 1) % n];
      const d = [E[0] - S[0], E[1] - S[1]];
      if (Math.hypot(...d) < 1e-6) return { ok: false, reason: 'Points ' + i + ' and ' + ((i + 1) % n) + ' are the same' };
      area += (S[0] * E[1] - E[0] * S[1]) / 2;
      if (kinds[i] === 'line') {
        dir = unit(d);
        segs.push(Object.assign({ kind: 'line', from: S, to: E, endDir: dir }, slopes[i] ? { slope: slopes[i] } : {}));
        continue;
      }
      if (!dir) return { ok: false, reason: 'A tangent arc needs a segment before it' };
      // Centre on the left normal at signed distance r: |C - E| = |r| gives r = |d|² / (2 d·n).
      const nrm = [-dir[1], dir[0]];
      const dn = d[0] * nrm[0] + d[1] * nrm[1];
      if (Math.abs(dn) < 1e-6 * Math.hypot(...d)) return { ok: false, reason: 'Point ' + ((i + 1) % n) + ' lies straight ahead: no tangent arc reaches it' };
      const r = (d[0] * d[0] + d[1] * d[1]) / (2 * dn);
      const C = [S[0] + r * nrm[0], S[1] + r * nrm[1]];
      const a0 = Math.atan2(S[1] - C[1], S[0] - C[0]);
      let sweep = Math.atan2(E[1] - C[1], E[0] - C[0]) - a0;
      // Counter-clockwise when the centre is on the left (r > 0), clockwise otherwise.
      if (r > 0) while (sweep <= 0) sweep += 2 * Math.PI;
      else while (sweep >= 0) sweep -= 2 * Math.PI;
      area += (r * r * (sweep - Math.sin(sweep))) / 2;
      const s = Math.sign(r);
      dir = unit([-(E[1] - C[1]) * s, (E[0] - C[0]) * s]);
      segs.push({ kind: 'tangent', from: S, to: E, center: C, radius: Math.abs(r), sweep, endDir: dir });
    }
    return { ok: true, vertices: verts, segments: segs, area: open ? null : Math.abs(area) };
  }

  /**
   * Where a line from `from` ends that leans angle degrees (from level, counter-clockwise, more than 0 and less than 180)
   * and is given with one coordinate null: { to, free } with that one worked out. With both given they have to be on
   * the line. Or { problem }.
   */
  function slopeEnd(from, to, angle) {
    if (!(Number.isFinite(angle) && angle > 0 && angle < 180 && Math.abs(angle - 90) > 1e-9)) {
      return { problem: 'angle must be degrees from level, more than 0 and less than 180 (a level or upright line needs none)' };
    }
    if (!Array.isArray(to) || to.length !== 2 || !to.every((c) => c === null || finiteMm(c)) || (to[0] === null && to[1] === null)) {
      return { problem: 'needs to: [u, v] in mm, one of them null to have it worked out from the angle' };
    }
    const lean = Math.tan((angle * Math.PI) / 180);
    const u = to[1] === null ? NaN : from[0] + (to[1] - from[1]) / lean;
    const v = to[0] === null ? NaN : from[1] + (to[0] - from[0]) * lean;
    if (to[0] === null) return { to: [u, to[1]], free: 0 };
    if (to[1] === null) return { to: [to[0], v], free: 1 };
    if (Math.min(Math.abs(u - to[0]), Math.abs(v - to[1])) > 1e-3) {
      return { problem: 'the line there does not lean ' + angle + ' degrees: at v = ' + to[1] + ' that is u = ' + Number(u.toFixed(4)) + '. Give null for the coordinate that follows from the angle' };
    }
    return { to };
  }

  /**
   * How to dimension a leaning line of a plan: against a level or upright line of the same outline, the ones beside it
   * first (for an angle with a variable, level ones first: their text stays the variable alone). Each is { lines, value }
   * for dimensionBetween. Onshape measures the angle between the pressed points, so its text may have to be the rest of 180.
   */
  function slopeDimensions(plan, k, text) {
    const n = plan.segments.length;
    const { from, to, slope } = plan.segments[k];
    const axis = (sg) => (sg.kind !== 'line' ? -1 : [1, 0].find((w) => Math.abs(sg.from[w] - sg.to[w]) < 1e-9));
    const refs = plan.segments.map((sg, i) => ({ sg, i, keeps: axis(sg) })).filter((r) => r.keeps >= 0);
    const near = (r) => Math.min((r.i - k + n) % n, (k - r.i + n) % n);
    refs.sort((a, b) => (text ? b.keeps - a.keeps : 0) || near(a) - near(b));
    const round = (x) => Number(x.toFixed(9));
    return refs.map(({ sg, keeps }) => {
      const lines = [[sg.from, sg.to], [from, to]];
      const { expected } = dimensionPlan({ kind: 'angle', lines, value: 1 });
      // The angle from the line it is measured against, as turn * deg + add, and the rest of 180 when that is what is open.
      let [turn, add] = keeps === 1 ? [1, 0] : slope.deg > 90 ? [1, -90] : [-1, 90];
      if (Math.abs(turn * slope.deg + add - expected) > 1e-3) [turn, add] = [-turn, 180 - add];
      const named = turn > 0 ? text + (add ? (add < 0 ? ' - ' : ' + ') + Math.abs(add) + ' deg' : '') : add + ' deg - ' + text;
      return { lines, value: text ? named : round(turn * slope.deg + add) };
    });
  }

  /** Twice a length given as text: '#w / 2' is half of a size that has a name, so that size. */
  function doubledText(text) {
    const half = /^(#\w+)\s*\/\s*2$/.exec(text);
    return half ? half[1] : plainText('2 * (' + text + ')');
  }

  /**
   * What holds a profile's vertices together, worked out before anything is drawn. groups[w][i] is the group of vertex
   * i on axis w (0 for u, 1 for v): vertices joined by a level line share v, by an upright one u, and take one
   * dimension. pairs[w] are vertices in mirror image about the plane across that axis ({ i, j, value }, i on the positive
   * side): they get Symmetric and one dimension of the whole size, so the outline stays centred when that changes. typed:
   * the coordinates given as text. Points that line up only at the values the variables have now are a { problem }.
   */
  async function profileTies(plan, typed = []) {
    const verts = plan.vertices;
    const at = (i, w) => ({ mm: verts[i][w], text: typed[i] && typed[i][w] });
    const same = async (i, j, w) => Math.abs(verts[i][w] - verts[j][w]) < 1e-9 &&
      (at(i, w).text === at(j, w).text || staysZero(sumText(at(i, w), at(j, w))));
    const groups = [0, 1].map(() => verts.map((_, i) => i));
    for (const [i, sg] of plan.segments.entries()) {
      if (sg.kind !== 'line') continue;
      const j = (i + 1) % verts.length;
      for (const w of [0, 1]) {
        if (Math.abs(sg.from[w] - sg.to[w]) >= 1e-9) continue;
        // Horizontal or Vertical would hold them so when the variables change.
        if (!(await same(i, j, w))) {
          return { problem: 'Points ' + i + ' and ' + j + ' have the same ' + 'uv'[w] + " only at the variables' values now: give both the same text" };
        }
        groups[w][rootOf(groups[w], j)] = rootOf(groups[w], i);
      }
    }
    const pairs = [[], []];
    for (const w of [0, 1]) {
      const taken = new Set();
      for (const i of verts.keys()) {
        if (!(verts[i][w] > 1e-9) || taken.has(rootOf(groups[w], i))) continue;
        for (const j of verts.keys()) {
          if (taken.has(rootOf(groups[w], j)) || Math.abs(verts[i][w] + verts[j][w]) >= 1e-9 || !(await same(i, j, 1 - w))) continue;
          const [a, b] = [at(i, w), at(j, w)];
          if ((a.text || b.text) && !(await staysZero(sumText(a, b, 1)))) continue;
          taken.add(rootOf(groups[w], i)).add(rootOf(groups[w], j));
          pairs[w].push({ i, j, value: a.text ? doubledText(a.text) : b.text ? plainText('-2 * (' + b.text + ')') : 2 * a.mm });
          break;
        }
      }
    }
    return { groups, pairs };
  }

  /**
   * check(uv) for each point, and once more at the end for those that read nothing: Onshape shows constraint icons
   * beside what was pressed last, and one can cover the next point (seen live 2026-12-25: a corner that read nothing
   * was exact a moment later). A point that reads wrong is wrong, and is not read again.
   */
  async function readAll(points, check) {
    const out = [];
    for (const uv of points) out.push(await check(uv));
    for (const [i, uv] of points.entries()) if (!out[i].read) out[i] = await check(uv);
    return out;
  }

  /**
   * Where a tangent arc also runs smoothly into the line after it: a person puts Tangent there too, or the corner holds
   * only by its dimensions. Each is { arc, line } (indexes of segments) with turn: 'half' between two level or two upright
   * lines (its ends then share the coordinate along them, axis), 'quarter' between a level and an upright one (its ends
   * are the radius apart on both axes: { radius: { mm, text } }), or null otherwise. broken: it is smooth only at the
   * values the variables have now, or that cannot be told, so Tangent would go against the points as given (turning: a
   * line leans by a variable).
   */
  async function smoothJoins(plan, typed = [], turning = false) {
    const joins = [];
    const n = plan.segments.length;
    const at = (i, w) => ({ mm: plan.vertices[i][w], text: typed[i] && typed[i][w] });
    const along = (sg) => (sg.kind === 'line' ? [1, 0].find((w) => Math.abs(sg.from[w] - sg.to[w]) < 1e-9) : undefined);
    for (const [k, sg] of plan.segments.entries()) {
      const line = k + 1 < n ? k + 1 : plan.area === null ? -1 : 0;
      const next = plan.segments[line];
      if (sg.kind !== 'tangent' || !next || next.kind !== 'line') continue;
      if (sg.endDir[0] * next.endDir[0] + sg.endDir[1] * next.endDir[1] < 1 - 1e-12) continue;
      const join = { arc: k, line, from: k, to: (k + 1) % plan.vertices.length, turn: null };
      const [before, after] = [along(plan.segments[k - 1]), along(next)];
      const gaps = [0, 1].map((w) => {
        const ends = [at(join.from, w), at(join.to, w)].sort((a, b) => b.mm - a.mm);
        return { mm: ends[0].mm - ends[1].mm, text: ends[1].text || (ends[0].text && ends[1].mm) ? sumText(...ends) : ends[0].text };
      });
      if (before === undefined || after === undefined) {
        join.broken = turning || typed.some((t) => t && t.some(Boolean));
      } else if (before === after) {
        // along() gives the coordinate a line keeps: the arc's ends share the other one.
        join.turn = 'half';
        join.axis = 1 - after;
        const gap = gaps[join.axis];
        join.broken = !!gap.text && !(await staysZero(gap.text));
      } else {
        join.turn = 'quarter';
        join.broken = !!(gaps[0].text || gaps[1].text) && !(await staysZero(sumText(...gaps)));
        const named = gaps.find((g) => g.text);
        join.radius = { mm: sg.radius, text: join.broken || !named ? undefined : await shortText(sg.radius, named.text) };
      }
      joins.push(join);
    }
    return joins;
  }

  /**
   * A length that is mm now as a person would type it: undefined when it is the same number at any value of its variables
   * ('#w - (#w - 5 mm)' is 5 mm), its variable alone when it always equals one ('#w - (#w - #r)' is '#r').
   */
  async function shortText(mm, text) {
    if (await staysZero('(' + text + ') - ' + lengthText(mm, undefined, true))) return undefined;
    for (const name of (await variablesIn(text)).keys()) {
      const alone = '#' + name.replace(/^#/, '');
      if (await staysZero('(' + text + ') - ' + alone)) return alone;
    }
    return text;
  }

  /**
   * The mirror twin of a coordinate that waits waits too: once the first is settled, Symmetric gives the second (seen live
   * 2026-12-26: the other corner of a dovetail was dimensioned by itself first). Changes waits ([of u, of v] by vertex).
   */
  function waitTogether(groups, pairs, waits) {
    for (const w of [0, 1]) {
      for (const { i, j } of pairs[w]) {
        if (waits[w][i] === waits[w][j]) continue;
        for (const n of waits[w].keys()) if ([i, j].some((m) => rootOf(groups[w], m) === rootOf(groups[w], n))) waits[w][n] = true;
      }
    }
  }

  /**
   * Which coordinate of a leaning line's end follows from its angle, 0 for u or 1 for v, when none was given as null: one
   * given as a number, not shared with a level or upright line if there is a choice, and not on a plane. null for none.
   */
  function freeEnd(plan, groups, typed, i) {
    const shared = (w) => plan.vertices.some((_, n) => n !== i && rootOf(groups[w], n) === rootOf(groups[w], i));
    const cost = (w) => 2 * shared(w) + (Math.abs(plan.vertices[i][w]) < 1e-9);
    const options = [0, 1].filter((w) => !(typed[i] && typed[i][w])).sort((a, b) => cost(a) - cost(b));
    return options.length ? options[0] : null;
  }

  /**
   * The order to dimension items in, and to stack their labels in (outward). Onshape scales the whole sketch by the first
   * value typed over what it measured, so a pixel's error on a small size moves everything far from it (seen live
   * 2026-12-25: 5 mm typed first moved a corner 75 mm away by 6 px, and the next presses missed it). A sketch without a
   * dimension therefore gets its largest size first, whose label still goes outside the smaller ones.
   */
  function largestFirst(items, size, undimensioned) {
    if (!undimensioned || items.length < 2) return { order: items, stacked: items };
    const far = items.reduce((a, b) => (size(b) > size(a) + 1e-9 ? b : a));
    const rest = items.filter((i) => i !== far);
    return { order: [far, ...rest], stacked: [...rest, far] };
  }

  /**
   * The vertices of a drawn profile that no other reading proves: those with a segment beside them that is not read for a
   * constraint. A level or upright line is, and so are the arc and the line of a smooth join.
   */
  function unreadVertices(plan, joins) {
    const n = plan.segments.length;
    const read = plan.segments.map((sg, k) => (sg.kind === 'line' && [0, 1].some((w) => Math.abs(sg.from[w] - sg.to[w]) < 1e-9)) ||
      joins.some((j) => !j.broken && (j.arc === k || j.line === k)));
    const open = plan.area === null;
    return [...plan.vertices.keys()].filter((i) => ![...(open && i === 0 ? [] : [(i - 1 + n) % n]), ...(open && i === n ? [] : [i])].every((k) => read[k]));
  }

  /**
   * What follows from what is placed: a quarter turn's ends are its radius apart on both axes, so of an end on one axis,
   * the other end there and the radius, any two give the third. A leaning line's angle and three of the coordinates of its
   * ends give the fourth. Adds to held ([vertices of u, of v]) and known (a Set of the joins and slopes whose size is
   * settled) until nothing more follows. A coordinate that follows takes no dimension: it would be redundant.
   */
  function whatFollows(groups, quarters, held, known, slopes = []) {
    const has = (w, i) => held[w].some((h) => rootOf(groups[w], h) === rootOf(groups[w], i));
    for (let more = true; more;) {
      more = false;
      for (const q of quarters) {
        for (const w of [0, 1]) {
          const [a, b] = [has(w, q.from), has(w, q.to)];
          if (a && b && !known.has(q)) known.add(q);
          else if (a !== b && known.has(q)) held[w].push(a ? q.to : q.from);
          else continue;
          more = true;
        }
      }
      for (const s of slopes) {
        const open = [[0, s.from], [0, s.to], [1, s.from], [1, s.to]].filter(([w, i]) => !has(w, i));
        if (!open.length && !known.has(s)) known.add(s);
        else if (open.length === 1 && known.has(s)) held[open[0][0]].push(open[0][1]);
        else continue;
        more = true;
      }
    }
  }

  // The group of vertex i in a list where each entry points to another of its group, or to itself.
  const rootOf = (g, i) => (g[i] === i ? i : (g[i] = rootOf(g, g[i])));

  /**
   * A profile of lines and tangent arcs (see planProfile for points, close and open), drawn as one chain
   * in the open sketch so its ends are coincident (with open: true it stays open: a rib's line, a sweep's path), then fully defined the way a drafter would: lines
   * drawn level or upright keep Onshape's Horizontal and Vertical constraints, an arc is
   * Tangent to the line after it where it runs smoothly into it (see smoothJoins), a corner rounded between a level and
   * an upright line takes its radius, with Equal for the next of the same radius, vertices in mirror image about a
   * plane are held Symmetric with their whole distance as the dimension (see profileTies), and every other freedom
   * is taken by a dimension from a default plane to a vertex (or a Coincident constraint at 0), typed as the text its
   * coordinate was given as. A
   * dimension that Onshape finds redundant (the sketch turns over-defined) is undone and skipped. Every
   * vertex is read back from Onshape, and the sketch must end fully defined.
   */
  async function drawProfile(options, measured) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const plan = planProfile(options);
    if (!plan.ok) return plan;
    const typed = (options.typed && options.typed.points) || [];
    const ties = await profileTies(plan, typed);
    if (ties.problem) return { ok: false, reason: ties.problem };
    const angles = (options.typed && options.typed.angles) || [];
    const slopes = [];
    for (const [k, sg] of plan.segments.entries()) {
      if (!sg.slope) continue;
      const slope = { from: k, to: (k + 1) % plan.vertices.length, deg: sg.slope.deg, text: angles[k + 1] };
      slope.follows = sg.slope.free !== undefined ? sg.slope.free : freeEnd(plan, ties.groups, typed, slope.to);
      if (slope.follows === null) return { ok: false, reason: 'Point ' + slope.to + ': with an angle, one coordinate has to follow from it: give null for that one' };
      slopes.push(slope);
    }
    const joins = await smoothJoins(plan, typed, angles.some(Boolean));
    const frame = measured || (await openSketchView());
    if (!frame.ok) return frame;
    const vp = viewport();
    const px = (uv) => toPx(frame, uv);
    const P = plan.vertices.map(px);
    if (!onCanvas(frame, P.concat([frame.origin]), 40)) return { ok: false, reason: 'Profile or Origin off screen: zoom out (zoomTo)', frame };
    for (const sg of plan.segments) {
      const l = Math.hypot(...[0, 1].map((k) => px(sg.to)[k] - px(sg.from)[k]));
      if (l < 24) return { ok: false, reason: 'A segment is under 24 px on screen: zoom in (zoomTo)', frame };
    }
    await hidePartsForSketch();
    const glide = (pts) => {
      for (const q of pts) move(vp, vp.cx + q[0], vp.cy + q[1]);
    };
    // Snapping only where the chain has to join, at the start of a new tool and at the last point: anywhere else it
    // can tie the outline to whatever lies there (seen live 2026-12-25: an edge took a point of another sketch, and
    // the outline read defined without its own dimension).
    const pressAt = (q, joins) => (joins ? pressCanvas(vp, q[0], q[1]) : unsnapped(() => pressCanvas(vp, q[0], q[1])));
    let drawing = false;
    for (const [i, sg] of plan.segments.entries()) {
      const last = !options.open && i === plan.segments.length - 1;
      const a = px(sg.from);
      const b = px(sg.to);
      if (sg.kind === 'line') {
        if (!drawing) {
          await activate(SEL.sketchTools.line);
          await sleep(300);
          await pressAt(a, i > 0);
          drawing = true;
        }
        glide([1, 2, 3, 4].map((k) => [a[0] + ((b[0] - a[0]) * k) / 5, a[1] + ((b[1] - a[1]) * k) / 5]));
        await pressAt(b, last);
        continue;
      }
      if (drawing) {
        key('Escape');
        await sleep(300);
        drawing = false;
      }
      await activate(SEL.sketchTools.tangentArc);
      await sleep(300);
      await pressCanvas(vp, a[0], a[1]);
      const a0 = Math.atan2(sg.from[1] - sg.center[1], sg.from[0] - sg.center[0]);
      const r = sg.radius;
      glide([1, 2, 3, 4, 5, 6, 7].map((k) => px([sg.center[0] + r * Math.cos(a0 + (sg.sweep * k) / 8),
        sg.center[1] + r * Math.sin(a0 + (sg.sweep * k) / 8)])));
      await pressAt(b, last);
      key('Escape');
      await sleep(300);
    }
    key('Escape');
    await sleep(300);
    key('Escape');
    await sleep(300);
    // Before anything is placed: a missing vertex means the chain did not draw. One between two segments that are read
    // below, by their length or radius, needs no press of its own unless one of those reads nothing.
    const undrawn = async (list) => {
      const missing = [];
      for (const i of list) if (!(await pointNear(vp, ...px(plan.vertices[i])))) missing.push(plan.vertices[i]);
      return missing.length ? { ok: false, reason: 'Some profile vertices did not draw', missing, frame } : null;
    };
    const unread = unreadVertices(plan, joins);
    const lost = await undrawn(unread);
    if (lost) return lost;
    let checked = false;
    const missed = async () => {
      if (checked) return null;
      checked = true;
      return undrawn([...plan.vertices.keys()].filter((i) => !unread.includes(i)));
    };
    // Level and upright lines get Horizontal and Vertical constraints, as a drafter would add them:
    // Onshape infers some while drawing but not all (seen live: a five-sided profile stayed
    // underdefined until all three were added). Adding one it already has is harmless.
    const relations = [];
    for (const sg of plan.segments) {
      if (sg.kind !== 'line') continue;
      const w = [0, 1].find((k) => Math.abs(sg.from[k] - sg.to[k]) < 1e-9);
      if (w === undefined) continue;
      const constraint = w === 1 ? 'Horizontal' : 'Vertical';
      const pick = await lineSpot(sg, 4 / frame.pxPerMm, (uv) => readoutAt(vp, ...px(uv), null, 1200));
      if (!pick) {
        const gone = await missed();
        if (gone) return gone;
        relations.push({ constraint, from: sg.from, to: sg.to, ok: false, reason: 'No press on this line selected it: other geometry lies over it' });
        continue;
      }
      const c = await constrain(constraint, [px(pick)]);
      relations.push({ constraint, from: sg.from, to: sg.to, ok: c.ok || !!c.undone });
    }
    const { groups, pairs } = ties;
    // The tangent arc tool ties an arc to the segment before it only (read live 2026-12-25: a slot drawn so took six
    // dimensions): the line after it gets Tangent here.
    const quarters = [];
    const arcSpot = (sg) => bendSpot(sg, 4 / frame.pxPerMm, (uv) => readoutAt(vp, ...px(uv), null, 1200));
    for (const join of joins) {
      const [arcSeg, line] = [plan.segments[join.arc], plan.segments[join.line]];
      const note = { constraint: 'Tangent', at: arcSeg.to };
      if (join.broken) {
        relations.push(Object.assign(note, { ok: false, reason: "Smooth only at the variables' values now: its dimensions hold it" }));
        continue;
      }
      const picks = [await arcSpot(arcSeg), await lineSpot(line, 4 / frame.pxPerMm, (uv) => readoutAt(vp, ...px(uv), null, 1200))];
      if (!picks[0] || !picks[1]) {
        const gone = await missed();
        if (gone) return gone;
        relations.push(Object.assign(note, { ok: false, reason: 'No press on the arc or the line selected it: other geometry lies over it' }));
        continue;
      }
      const c = await constrain('Tangent', picks.map(px));
      const ok = c.ok || !!c.undone;
      relations.push(Object.assign(note, { ok }));
      if (!ok) continue;
      if (join.turn === 'half') groups[join.axis][rootOf(groups[join.axis], join.to)] = rootOf(groups[join.axis], join.from);
      if (join.turn === 'quarter') quarters.push(join);
    }
    const xs = P.map((q) => q[0]).concat(frame.origin[0]);
    const ys = P.map((q) => q[1]).concat(frame.origin[1]);
    // A radius has its text just outside its corner, so the labels beside the outline start further out then.
    const clear = quarters.length ? 80 : 45;
    const below = Math.max(...ys) + clear;
    const right = Math.max(...xs) + clear;
    const placed = [];
    const skipped = [];
    const held = [[], []];
    const radii = new Set();
    const isHeld = (w, i) => held[w].some((h) => rootOf(groups[w], h) === rootOf(groups[w], i));
    // Where a quarter turn meets its line, a person gives the radius, not the place: those points wait for it.
    const rounds = (w, i) => quarters.some((q) => [[q.from, plan.segments[q.arc - 1]], [q.to, plan.segments[q.line]]]
      .some(([end, line]) => Math.abs(line.from[w] - line.to[w]) >= 1e-9 && rootOf(groups[w], end) === rootOf(groups[w], i)));
    const lined = (w, i) => plan.segments.some((sg, n) => sg.kind === 'line' && Math.abs(sg.from[w] - sg.to[w]) < 1e-9 &&
      rootOf(groups[w], n) === rootOf(groups[w], i));
    // So does the coordinate that follows from a leaning line's angle.
    const leans = (w, i) => slopes.some((s) => s.follows === w && rootOf(groups[w], s.to) === rootOf(groups[w], i));
    const waits = [0, 1].map((w) => plan.vertices.map((_, i) => leans(w, i) || (rounds(w, i) && !lined(w, i))));
    waitTogether(groups, pairs, waits);
    // Labels stack outward, below for u and to the right for v: each side starts close to the outline.
    const stack = [0, 0];
    // Stop at the first moment the sketch is defined: anything placed after that is redundant.
    placing: for (const [which, late] of quarters.length || slopes.length ? [[0, false], [1, false], [2, true], [0, true], [1, true]] : [[0, false], [1, false]]) {
      if (which === 2) {
        for (const s of slopes) {
          whatFollows(groups, quarters, held, radii, slopes);
          if (radii.has(s)) continue;
          let d = { ok: false, reason: 'No level or upright line in the outline to measure the angle from' };
          for (const { lines, value } of slopeDimensions(plan, s.from, s.text).slice(0, 3)) {
            d = await dimensionBetween({ kind: 'angle', lines, value }, frame);
            if (d.ok || d.left) break;
          }
          if (!d.ok && !d.left) {
            skipped.push({ slope: s.to, reason: d.reason });
            continue;
          }
          radii.add(s);
          placed.push({ slope: s.to, ok: d.ok, value: d.value, measured: d.measured, label: d.label, deg: d.expected });
          if (d.state === 'defined') break placing;
        }
        const sized = [];
        for (const q of quarters) {
          whatFollows(groups, quarters, held, radii, slopes);
          const sg = plan.segments[q.arc];
          const twin = sized.find((o) => Math.abs(o.radius.mm - q.radius.mm) < 1e-9 && o.radius.text === q.radius.text);
          sized.push(q);
          if (radii.has(q)) continue;
          if (twin) {
            const picks = [await arcSpot(plan.segments[twin.arc]), await arcSpot(sg)];
            const c = picks[0] && picks[1] ? await constrain('Equal', picks.map(px)) : { ok: false };
            relations.push({ constraint: 'Equal', at: sg.to, with: plan.segments[twin.arc].to, ok: c.ok });
            if (c.ok) {
              radii.add(q);
              if (c.state === 'defined') break placing;
              continue;
            }
          }
          const a0 = Math.atan2(sg.from[1] - sg.center[1], sg.from[0] - sg.center[0]);
          const angle = [0.5, 0.3, 0.7].map((f) => ((a0 + f * sg.sweep) * 180) / Math.PI);
          const d = await dimensionBetween({ kind: 'radius', center: sg.center, size: sg.radius, angle, value: q.radius.text || q.radius.mm }, frame);
          if (!d.ok && !d.left) {
            skipped.push({ arc: q.to, reason: d.reason });
            continue;
          }
          radii.add(q);
          placed.push({ arc: q.to, ok: d.ok, value: d.value, measured: d.measured, label: d.label });
          if (d.state === 'defined') break placing;
        }
        whatFollows(groups, quarters, held, radii, slopes);
        continue;
      }
      const undimensioned = !placed.some((d) => d.value);
      const twins = largestFirst(pairs[which].filter(({ i, j }) => late || !(waits[which][i] || waits[which][j])),
        ({ i }) => 2 * plan.vertices[i][which], undimensioned);
      for (const pair of twins.order) {
        const { i, j, value } = pair;
        if (late) whatFollows(groups, quarters, held, radii, slopes);
        if (late && isHeld(which, i) && isHeld(which, j)) continue;
        const twinned = await centreAbout(frame, [P[i], P[j]], which);
        if (!twinned.ok) {
          skipped.push({ vertex: i, axis: which, reason: 'Symmetric with vertex ' + j + ' did not take: ' + twinned.reason });
          continue;
        }
        // The pair is level (or upright) now too: one dimension less on the other axis.
        groups[1 - which][rootOf(groups[1 - which], j)] = rootOf(groups[1 - which], i);
        const follows = isHeld(which, i) || isHeld(which, j);
        held[which].push(j);
        placed.push({ vertex: i, axis: which, ok: true, constraint: 'Symmetric', with: j, about: twinned.about });
        if ((await sketchState()) === 'defined') break placing;
        if (follows) {
          held[which].push(i);
          continue;
        }
        measuredView = { sketch: openSketchName(), frame };
        // Beside the outline like the labels below, not across it where dimensionBetween would put it.
        const mid = [0, 1].map((n) => (P[i][n] + P[j][n]) / 2);
        const out = 26 * ((stack[which] + twins.stacked.indexOf(pair)) % 6);
        const label = labelSpot(frame, which ? [right + out, mid[1]] : [mid[0], below + out]);
        const place = [(label[0] - frame.origin[0]) / frame.sx, (label[1] - frame.origin[1]) / frame.sy];
        const d = await dimensionBetween({ kind: which ? 'vertical' : 'horizontal', from: plan.vertices[j], to: plan.vertices[i], value, place });
        // Without it, vertex i is placed from the plane below, and its twin follows.
        if (!d.ok && !d.left) {
          skipped.push({ vertex: i, axis: which, reason: d.reason });
          continue;
        }
        held[which].push(i);
        placed.push({ vertex: i, axis: which, ok: d.ok, value: d.value, measured: d.measured, label: d.label, with: j });
        if (d.state === 'defined') break placing;
      }
      stack[which] += twins.order.length;
      if (late) whatFollows(groups, quarters, held, radii, slopes);
      // One vertex of each group that has no place on this axis yet.
      const todo = [...plan.vertices.keys()].filter((i, _, all) => !isHeld(which, i) && (late || !waits[which][i]) &&
        all.findIndex((n) => rootOf(groups[which], n) === rootOf(groups[which], i)) === i);
      // On the plane itself takes a Coincident, not a dimension: those first.
      const onPlane = todo.filter((i) => Math.abs(plan.vertices[i][which]) < 1e-9);
      const singles = largestFirst(todo.filter((i) => !onPlane.includes(i)), (i) => Math.abs(plan.vertices[i][which]), !placed.some((d) => d.value));
      const labelled = singles.stacked;
      for (const i of [...onPlane, ...singles.order]) {
        if (late) whatFollows(groups, quarters, held, radii, slopes);
        if (isHeld(which, i)) continue;
        held[which].push(i);
        const uv = plan.vertices[i];
        const at = P[i];
        const out = 26 * ((stack[which] + Math.max(0, labelled.indexOf(i))) % 6);
        const label = which === 0 ? [(frame.origin[0] + at[0]) / 2, below + out] : [right + out, (frame.origin[1] + at[1]) / 2];
        const d = await placeFrom(frame, at, label, uv[which], which, landedAt(frame, uv, which), typed[i] && typed[i][which]);
        const state = await sketchState();
        // A placement that measured wrong was undone: the coordinate may already be held by tangency.
        // The read-back of every vertex below decides.
        if (d && !d.ok && !d.undone) {
          skipped.push({ vertex: i, axis: which, reason: d.reason });
          continue;
        }
        if (d && d.undone) {
          skipped.push({ vertex: i, axis: which, reason: 'redundant' });
          continue;
        }
        if (state && state.indexOf('error') === 0) {
          await activate(SEL.tools.undo);
          await sleep(900);
          skipped.push({ vertex: i, axis: which, reason: 'redundant' });
          continue;
        }
        placed.push(Object.assign({ vertex: i, axis: which }, d));
        if (state === 'defined') break placing;
      }
      stack[which] += labelled.length;
    }
    const vertices = await readAll(plan.vertices, (uv) => checkPoint(frame, uv));
    const state = await sketchState();
    return {
      ok: vertices.every((v) => v.ok) && state === 'defined',
      labels: labelsOf(frame, placed.map((d) => {
        if (d.slope !== undefined) return ['angle of the line to point ' + d.slope, d];
        if (d.arc !== undefined) return ['radius at point ' + d.arc, d, quarters.find((q) => q.to === d.arc).radius.mm];
        const name = 'uv'[d.axis] + ' of point ' + d.vertex;
        return d.with === undefined ? [name, d] : [name + ' to ' + d.with, d, Math.abs(plan.vertices[d.vertex][d.axis] - plan.vertices[d.with][d.axis])];
      })),
      relations, placed, skipped, vertices, state, area: plan.area, pxPerMm: frame.pxPerMm,
    };
  }

  /** A profile with points given as text worked out: numbers in points, and the text in typed.points[i]. */
  async function resolveProfile(options) {
    if (!options || !Array.isArray(options.points)) return { options };
    const typed = [];
    const angles = [];
    const points = [];
    for (const [i, given] of options.points.entries()) {
      let p = given;
      if (p && typeof p.angle === 'string') {
        const m = /^#([A-Za-z_][A-Za-z0-9_]*)$/.exec(p.angle.trim());
        const q = m && (await variableValues([m[1]])).get(m[1]);
        if (!q || q.kind !== 'angle') return { problem: 'Point ' + i + ': angle must be a number of degrees or an angle variable such as "#lean"' + (m ? ', and there is no angle ' + p.angle.trim() : '') };
        angles[i] = p.angle.trim();
        p = Object.assign({}, p, { angle: q.amount });
      }
      const to = Array.isArray(p) ? p : p && p.to;
      if (!Array.isArray(to)) {
        points.push(p);
        continue;
      }
      const r = await resolveSizes({ to }, ['to']);
      if (r.problem) return { problem: 'Point ' + i + r.problem.replace(/^to/, '') };
      if (r.options.typed) typed[i] = r.options.typed.to;
      points.push(Array.isArray(p) ? r.options.to : Object.assign({}, p, { to: r.options.to }));
    }
    const out = Object.assign({}, options, { points });
    delete out.typed;
    if (typed.length || angles.length) out.typed = Object.assign({ points: typed }, angles.length ? { angles } : {});
    // The coordinates that follow from an angle, for everything that reads the points.
    const plan = points.some((p) => p && p.angle !== undefined) ? planProfile(out) : { ok: false };
    if (plan.ok) out.points = points.map((p, i) => (p.angle === undefined ? p : Object.assign({}, p, { to: plan.vertices[i] }, plan.segments[i - 1].slope.free === undefined ? {} : { free: plan.segments[i - 1].slope.free })));
    return { options: out };
  }

  const profile = async (options) => {
    const r = await resolveProfile(options);
    return r.problem ? { ok: false, reason: r.problem } : iconsHidden(() => drawProfile(r.options));
  };

  const SHAPE_KINDS = ['rectangle', 'circle', 'cornerCircles', 'boltCircle', 'slot', 'polygon', 'profile', 'mirror', 'pattern'];

  // Whether a shapes() item is drawn as construction geometry.
  const constructionOf = (item) => Object.values(item).some((o) => !!o && o.construction === true);

  // The point of an outline's line or arc that is f of the way along it.
  function alongSegment(sg, f) {
    if (sg.kind === 'line') return [0, 1].map((i) => sg.from[i] + f * (sg.to[i] - sg.from[i]));
    const a = Math.atan2(sg.from[1] - sg.center[1], sg.from[0] - sg.center[0]) + sg.sweep * f;
    return [sg.center[0] + sg.radius * Math.cos(a), sg.center[1] + sg.radius * Math.sin(a)];
  }

  /**
   * Where a drawn shape can be pressed to pick it whole (a circle's lowest point, each edge's middle) and
   * the points that pin it down for a read-back, all in the plane's mm. A circle's rim is where its copy is read: off
   * the level and the upright line through its centre, since a pattern's own line runs from the original's centre to the
   * first copy's and took the press at the lowest point (seen live 2026-12-26). Pure geometry, for mirrors and patterns.
   * pxPerMm, when given, is for the presses: see gripPx.
   */
  function shapeGeometry(item, pxPerMm = Infinity) {
    const [kind] = Object.keys(item);
    const o = item[kind];
    const pressed = (p, deg) => polar(p, Math.max(o.diameter / 2, gripPx(0, (deg * Math.PI) / 180) / pxPerMm), deg);
    if (kind === 'circle') {
      const [cu, cv] = o.center;
      return { picks: [[cu, cv - o.diameter / 2]], points: [o.center], circles: [{ center: o.center, diameter: o.diameter, rim: pressed(o.center, -65) }], segments: [] };
    }
    if (kind === 'cornerCircles' || kind === 'boltCircle') {
      const points = kind === 'boltCircle' ? boltHoles(o) : cornersOf(o);
      // On the side away from the middle, a little off the straight line out: the construction lines and circle these are
      // drawn on cross the rest of the rim, and took the press at the lowest point (seen live 2026-12-26).
      const outer = (p) => pressed(p, (Math.atan2(p[1] - o.center[1], p[0] - o.center[0]) * 180) / Math.PI + 25);
      return { picks: points.map(outer), points, circles: points.map((center) => ({ center, diameter: o.diameter, rim: outer(center) })), segments: [] };
    }
    const plan = planProfile(kind === 'slot' ? slotOutline(slotEnds(o)) : kind === 'polygon' ? { points: polygonCorners(o) } : kind === 'profile' ? o : o.cornerRadius !== undefined ? roundedRectangle(o)
      : rectangleProfile(o));
    const picks = plan.segments.map((sg) => alongSegment(sg, 0.5));
    return { picks, points: plan.vertices, circles: kind === 'polygon' ? [{ center: o.center, diameter: o.diameter, rim: polar(o.center, o.diameter / 2, -65) }] : [], segments: plan.segments };
  }

  // A rectangle's corners, the upper right one first, then clockwise as seen with v up.
  const cornersOf = ({ width, height, center: [cu, cv] }) =>
    [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [cu + (a * width) / 2, cv + (b * height) / 2]);

  // The angles of a bolt circle's holes, in degrees from +u towards +v, 0 to 360, and their centres.
  const boltAngles = ({ count, angle = 0 }) => Array.from({ length: count }, (_, k) => (((angle + (360 * k) / count) % 360) + 360) % 360);
  const boltHoles = (o) => boltAngles(o).map((a) => [Math.cos, Math.sin].map((f, i) => {
    const at = (f((a * Math.PI) / 180) * o.pitchDiameter) / 2;
    return o.center[i] + (Math.abs(at) < 1e-9 ? 0 : at);
  }));

  /**
   * How a person keeps a bolt circle from turning: a hole level with the centre or upright from it ({ holes: [k],
   * axis }), else two holes level with or upright from each other ({ holes: [i, j], axis }). axis is the coordinate
   * that is the same: 1 for level (Horizontal), 0 for upright (Vertical). null when the angle allows neither.
   * crowded: another circle on the centre is dimensioned already. Its lines run to the right and up from there, over a
   * hole at 0 or 90 degrees, so those two come last.
   */
  function boltHold(o, crowded = false) {
    const angles = boltAngles(o);
    const multiple = (a, of) => Math.abs(a / of - Math.round(a / of)) * of < 1e-6;
    for (const [off, axis] of crowded ? [[180, 1], [270, 0]] : [[0, 1], [90, 0]]) {
      const k = angles.findIndex((a) => multiple(a - off, crowded ? 360 : 180));
      if (k >= 0) return { holes: [k], axis };
    }
    for (const [off, axis] of [[180, 1], [0, 0]]) {
      for (let i = 0; i < angles.length; i++) {
        const j = angles.findIndex((b, n) => n > i && multiple(angles[i] + b - off, 360));
        if (j > 0) return { holes: [i, j], axis };
      }
    }
    return crowded ? boltHold(o) : null;
  }

  function boltProblem(o) {
    const at = Array.isArray(o.center) && o.center.length === 2 && finiteMm(...o.center);
    if (!at || !finiteMm(o.pitchDiameter, o.diameter) || !(o.diameter > 0) || !(o.pitchDiameter > 0)) {
      return 'boltCircle needs center: [u, v], pitchDiameter and diameter (of a hole) > 0, in mm';
    }
    if (!(Number.isInteger(o.count) && o.count >= 3 && o.count <= 36)) return 'boltCircle count must be a whole number from 3 to 36 (two holes: a circle and its mirror)';
    if (o.angle !== undefined && !Number.isFinite(o.angle)) return 'boltCircle angle must be a number of degrees';
    const apart = o.pitchDiameter * Math.sin(Math.PI / o.count);
    if (apart <= o.diameter) return 'the holes of the boltCircle would touch: their centres are ' + apart.toFixed(3) + ' mm apart';
    if (!boltHold(o)) return 'boltCircle angle must put a hole level with or upright from the centre, or two holes level with each other, so that a constraint can hold it';
    return null;
  }

  const polar = ([u, v], r, deg) => [u + r * Math.cos((deg * Math.PI) / 180), v + r * Math.sin((deg * Math.PI) / 180)];

  /** A polygon's corners, from the lower right one towards +v: the bottom edge is flat. */
  const polygonCorners = ({ center, sides, diameter }) => Array.from({ length: sides }, (_, k) =>
    polar(center, diameter / 2 / Math.cos(Math.PI / sides), -90 + (180 + 360 * k) / sides));

  function polygonProblem({ center, sides, diameter } = {}) {
    if (!isUV(center)) return 'center needs [u, v] in mm';
    if (!(Number.isInteger(sides) && sides >= 3 && sides <= 99)) return 'sides must be a whole number from 3 to 99';
    if (!(finiteMm(diameter) && diameter > 0)) return 'diameter must be a positive number of mm (the circle touching every edge)';
    return null;
  }

  /**
   * Where a polygon's circle can be pressed: towards its lower left corner, where it is furthest from the edges and clear of
   * the lines of the centre's own dimensions. null when even there it is too close to one. Exported for tests.
   */
  function polygonRim({ center, sides, diameter }, pxPerMm) {
    return (diameter / 2) * (1 - Math.cos(Math.PI / sides)) * pxPerMm < 7 ? null : polar(center, diameter / 2, -90 - 180 / sides);
  }

  /** The centres of a slot's round ends from its middle and the length between them, as slotSketch takes them. */
  function slotEnds({ center, length, width, along = 'u', related = [], typed = {} }) {
    const which = along === 'v' ? 1 : 0;
    const size = { mm: length / 2, text: typed.length && lengthText(length, typed.length, true) + ' / 2' };
    const end = (sign) => center.map((c, i) => (i === which ? c + sign * size.mm : c));
    const text = (sign) => center.map((c, i) => {
      const own = typed.center && typed.center[i];
      if (related[i]) return undefined;
      if (i !== which || !(own || size.text)) return own;
      return plainText(c === 0 ? (sign < 0 ? '-' : '') + (size.text || lengthText(size.mm)) : lengthText(c, own) + (sign < 0 ? ' - ' : ' + ') + (size.text || lengthText(size.mm)));
    });
    return { from: end(-1), to: end(1), width, span: typed.length || length, related, typed: { width: typed.width, from: text(-1), to: text(1) } };
  }

  /** A slot's outline round the line between its ends' centres, for planProfile. */
  function slotOutline({ from, to, width }) {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const out = [((from[1] - to[1]) / len) * (width / 2), ((to[0] - from[0]) / len) * (width / 2)];
    const at = (p, side) => [p[0] + side * out[0], p[1] + side * out[1]];
    return { points: [at(from, -1), at(to, -1), { to: at(to, 1), arc: 'tangent' }, at(from, 1)], close: 'tangent' };
  }

  const ROUND = ['circle', 'boltCircle', 'polygon'];

  // The box a shape is centred by, for relatedTo and centredIn: a round shape's is its centre, a slot's its centre line.
  const boxOf = (kind, o) => (ROUND.includes(kind) ? { center: o.center, width: 0, height: 0, related: o.related, typed: o.typed && { center: o.typed.center } } : kind !== 'slot' ? o : Object.assign({}, o, o.along === 'v' ? { width: 0, height: o.length } : { width: o.length, height: 0 },
    { typed: o.typed && Object.assign({}, o.typed, { width: o.along === 'v' ? undefined : o.typed.length, height: o.along === 'v' ? o.typed.length : undefined }) }));

  function rectangleProfile({ width, height, center: [cu, cv] }) {
    const x0 = cu - width / 2;
    const x1 = cu + width / 2;
    const y0 = cv - height / 2;
    const y1 = cv + height / 2;
    return { points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] };
  }

  // Reflect [u, v] about the line u = 0 (about 'u') or v = 0 (about 'v').
  const reflect = (about, [u, v]) => (about === 'u' ? [-u, v] : [u, -v]);

  // A shape's geometry (shapeGeometry) reflected about the axis: its corners, centres and line sides.
  function mirroredGeometry(g, about) {
    return {
      points: g.points.map((p) => reflect(about, p)),
      lines: g.segments.filter((sg) => sg.kind === 'line').map((sg) => [reflect(about, sg.from), reflect(about, sg.to)]),
    };
  }

  /**
   * Whether geometry would sit on top of earlier geometry: a corner or centre on an earlier one, or a
   * line side along an earlier side (on the same line, overlapping by more than a point).
   */
  function overlaps(g, earlier) {
    const tol = 1e-6;
    const near = (p, q) => Math.abs(p[0] - q[0]) <= tol && Math.abs(p[1] - q[1]) <= tol;
    const linesOf = (e) => e.lines || e.segments.filter((sg) => sg.kind === 'line').map((sg) => [sg.from, sg.to]);
    const along = ([a, b], [c, d]) => {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      if (!len) return false;
      const off = (p) => Math.abs(dx * (p[1] - a[1]) - dy * (p[0] - a[0])) / len;
      if (off(c) > tol || off(d) > tol) return false;
      const t = (p) => ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len;
      const [lo, hi] = [Math.min(t(c), t(d)), Math.max(t(c), t(d))];
      return Math.min(hi, len) - Math.max(lo, 0) > tol;
    };
    return earlier.some((e) => g.points.some((p) => e.points.some((q) => near(p, q))) ||
      g.lines.some((l) => linesOf(e).some((m) => along(l, m))));
  }

  /** How far (mm) a point is from the nearest curve of earlier geometry (see drawnBefore); Infinity when there is none. */
  function clearance([u, v], drawn) {
    const rim = (c, r) => Math.abs(Math.hypot(u - c[0], v - c[1]) - r);
    const side = ([a, b]) => {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const t = Math.min(1, Math.max(0, ((u - a[0]) * dx + (v - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(u - a[0] - t * dx, v - a[1] - t * dy);
    };
    return Math.min(Infinity, ...drawn.flatMap((g) => [
      ...(g.circles || []).map((c) => rim(c.center, c.diameter / 2)),
      ...(g.segments || []).map((sg) => (sg.kind === 'line' ? side([sg.from, sg.to]) : rim(sg.center, sg.radius))),
      ...(g.lines || []).map(side),
    ]));
  }

  const shift = (along, d) => ([u, v]) => (along === 'u' ? [u + d, v] : [u, v + d]);
  // Turned by deg about a point, from +u towards +v.
  const turn = ([cu, cv], deg) => ([u, v]) => {
    const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    return [cu + (u - cu) * c - (v - cv) * s, cv + (u - cu) * s + (v - cv) * c];
  };

  // A shape's geometry (shapeGeometry) with every point moved by at: a shift or a turn.
  function movedGeometry(g, at) {
    const segments = g.segments.map((sg) => Object.assign({}, sg, { from: at(sg.from), to: at(sg.to) }, sg.center && { center: at(sg.center) }));
    return {
      points: g.points.map(at), segments, lines: segments.filter((sg) => sg.kind === 'line').map((sg) => [sg.from, sg.to]),
      circles: g.circles.map((c) => ({ center: at(c.center), diameter: c.diameter })),
    };
  }

  /**
   * The point a round pattern goes about, [u, v]: around as given when a drawn point lies there to hold it (the Origin, or
   * the centre of an earlier circle, bolt circle or polygon), or the centre of the shape it names by index. Else null.
   */
  function pivotOf(list, i, around) {
    const centre = (item) => ROUND.map((kind) => item && item[kind] && item[kind].center).find(Boolean);
    if (Number.isInteger(around)) return (around >= 0 && around < i && centre(list[around])) || null;
    if (!isUV(around)) return null;
    const points = [[0, 0], ...list.slice(0, i).map(centre).filter(Boolean)];
    return points.find((p) => Math.hypot(p[0] - around[0], p[1] - around[1]) < 1e-6) || null;
  }

  /** Where copy k of a pattern has each point: along an axis, or about pivot, a full turn shared by count. */
  const copyMap = ({ count, spacing, along }, pivot) => (k) => (pivot ? turn(pivot, (360 * k) / count) : shift(along, k * spacing));

  /** Whether shapes turned by a round pattern would touch their own copies. */
  function copiesTouch(geo, count, at) {
    const N = 360;
    const curves = geo.flatMap((g) => [
      ...g.circles.map((c) => ({ length: Math.PI * c.diameter, on: (f) => polar(c.center, c.diameter / 2, 360 * f) })),
      ...g.segments.map((sg) => ({ length: sg.kind === 'line' ? Math.hypot(sg.to[0] - sg.from[0], sg.to[1] - sg.from[1]) : Math.abs(sg.sweep) * sg.radius, on: (f) => alongSegment(sg, f) })),
    ]);
    for (let k = 1; k <= count / 2; k++) {
      const copy = geo.map((g) => { const m = movedGeometry(g, at(k)); return { circles: m.circles, segments: m.segments }; });
      if (curves.some(({ length, on }) => Array.from({ length: N + 1 }, (_, n) => on(n / N)).some((p) => clearance(p, copy) <= length / N / 2))) return true;
    }
    return false;
  }

  /**
   * The geometry drawn by the shapes before index i of a shapes() list: each shape, each mirrored copy
   * and each pattern copy, for the overlap checks.
   */
  function drawnBefore(list, i) {
    return list.slice(0, i).flatMap((m) => {
      if (m.mirror) return [].concat(m.mirror.of).map((k) => mirroredGeometry(shapeGeometry(list[k]), m.mirror.about));
      if (m.pattern) {
        const at = copyMap(m.pattern, m.pattern.around === undefined ? null : pivotOf(list, list.indexOf(m), m.pattern.around));
        return [].concat(m.pattern.of).flatMap((k) => Array.from({ length: m.pattern.count - 1 }, (_, j) => movedGeometry(shapeGeometry(list[k]), at(j + 1))));
      }
      return [shapeGeometry(m)];
    });
  }

  /**
   * Where each entity of a drawn shape can be pressed, best first, and the readout that proves the press
   * took that entity: a line's length, a circle's diameter, any readout for an arc. Pure geometry, for
   * makeConstruction. A dimension's text can cover an entity's middle, so each has fallbacks along it.
   */
  function entityPicks(item) {
    const g = shapeGeometry(item);
    if (item.circle) {
      const { center: [cu, cv], diameter } = item.circle;
      const r = diameter / 2;
      return [{
        kind: 'circle', expected: diameter,
        at: [[cu, cv - r], [cu, cv + r], [cu + r, cv], [cu - r, cv]],
      }];
    }
    return g.segments.map((sg) => {
      const fs = [0.5, 0.3, 0.7, 0.2, 0.8];
      if (sg.kind === 'line') {
        return {
          kind: 'line', expected: Math.hypot(sg.to[0] - sg.from[0], sg.to[1] - sg.from[1]),
          at: fs.map((f) => [sg.from[0] + f * (sg.to[0] - sg.from[0]), sg.from[1] + f * (sg.to[1] - sg.from[1])]),
        };
      }
      const a0 = Math.atan2(sg.from[1] - sg.center[1], sg.from[0] - sg.center[0]);
      return {
        kind: 'arc', expected: null,
        at: fs.map((f) => [sg.center[0] + sg.radius * Math.cos(a0 + f * sg.sweep), sg.center[1] + sg.radius * Math.sin(a0 + f * sg.sweep)]),
      };
    });
  }

  // Whether a readout is the one entity e gives when it alone is selected.
  function readoutFits(e, text) {
    if (!text) return false;
    const pattern = e.kind === 'line' ? SEL.lengthReadout : e.kind === 'circle' ? SEL.diameterReadout : null;
    if (!pattern) return !SEL.lengthReadout.test(text) && !SEL.diameterReadout.test(text) && !SEL.pointReadout.test(text);
    const m = pattern.exec(text);
    return !!m && Math.abs(Number(m[1]) - e.expected) <= 1e-3;
  }

  /**
   * A spot [u, v] on a drawn line where a press selects that line, or null. Another sketch's point can lie on it and is
   * taken first: Horizontal then waits for a second pick, and nothing is said (seen live 2026-12-25, on Front, where all
   * that is drawn on Top lies along v = 0). read(spot) gives the readout of a press there; slack is in mm, because the
   * line has no dimensions yet.
   */
  async function lineSpot({ from, to }, slack, read) {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    for (const f of [0.3, 0.55, 0.75, 0.42, 0.2]) {
      const spot = [0, 1].map((k) => from[k] + f * (to[k] - from[k]));
      const m = SEL.lengthReadout.exec((await read(spot)) || '');
      if (m && Math.abs(Number(m[1]) - length) <= slack) return spot;
    }
    return null;
  }

  /** lineSpot for an arc: a spot on it where a press selects that arc, known by its radius, or null. */
  async function bendSpot({ from, center, radius, sweep }, slack, read) {
    const a0 = Math.atan2(from[1] - center[1], from[0] - center[0]);
    for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
      const spot = [center[0] + radius * Math.cos(a0 + f * sweep), center[1] + radius * Math.sin(a0 + f * sweep)];
      const m = SEL.radiusReadout.exec((await read(spot)) || '');
      if (m && Math.abs(Number(m[1]) - radius) <= slack) return spot;
    }
    return null;
  }

  /**
   * Turn a drawn shape into construction geometry, the way a CAD user does: press each of its entities
   * alone, then Onshape's sketch Construction toggle. Construction geometry stays in the sketch, keeps its
   * dimensions and constraints, and makes no region, so a feature from the sketch ignores it.
   *
   * Read live 2026-12-21: with entities selected, the Construction button carries the active class
   * exactly when the selection is construction geometry. Every entity is therefore pressed again after
   * the toggles and read back by that class. The toggle is left off with nothing selected, so the
   * next shape is not drawn as construction.
   */
  async function makeConstruction(frame, item) {
    const entities = entityPicks(item);
    if (!onCanvas(frame, entities.flatMap((e) => e.at.map((p) => toPx(frame, p))), 20)) {
      return { ok: false, reason: 'Construction shape off screen: zoom out (zoomTo)' };
    }
    return convertEntities(entities, constructionPicks(frame));
  }

  /** The page side of convertEntities, see there. */
  function constructionPicks(frame) {
    const vp = viewport();
    const readout = () => reader.text(doc.querySelector(SEL.selectionReadout));
    const on = () => {
      try {
        return tool(SEL.sketchTools.construction).classList.contains(SEL.activeToolClass);
      } catch {
        return null;
      }
    };
    // Press until a point gives this entity's own readout; a press on a dimension's text or another
    // entity is let go and the next point tried. Returns the point in px, or null.
    // Let go of what a press at px selected, as deselect does; px null when nothing was pressed here.
    const release = async (px) => {
      if (px) await deselect(vp, px[0], px[1]);
      else {
        await letGo();
        key('Escape');
        await sleep(100);
      }
      return !readout();
    };
    // Not clearSelection: the open sketch's own row stays selected in the feature list (seen live), so it
    // never reports a clear selection inside a sketch. An empty selection readout is the check instead.
    const select = async (e) => {
      if (readout() && !(await release(null))) return null;
      for (const p of e.at) {
        const px = toPx(frame, p);
        await iconsGone(vp, px[0], px[1]);
        await pressCanvas(vp, px[0], px[1]);
        const text = await waitFor(() => readout() || null, 2000);
        if (readoutFits(e, text)) return px;
        if (!(await release(px))) return null;
      }
      return null;
    };
    return {
      select, release, on,
      toggle: async () => {
        press(tool(SEL.sketchTools.construction));
        await sleep(500);
      },
      settle: async (done) => !!(await waitFor(done, 2000)),
      clear: () => !readout(),
    };
  }

  /**
   * Run draw() with Onshape's Construction toggle on, so that what it draws is construction from the start, and
   * turn it off again. The toggle is only pressed with nothing selected: with a selection it would switch that.
   * Returns { result, problem }.
   */
  async function asConstruction(io, draw) {
    const set = async (want) => {
      if (!io.clear() && !(await io.release(null))) return false;
      if (io.on() !== want) await io.toggle();
      return io.settle(() => io.on() === want);
    };
    if (!(await set(true))) {
      return { problem: 'The Construction toggle did not turn on' + ((await set(false)) ? '' : ', and may be left on') };
    }
    let off = false;
    let result;
    try {
      result = await draw();
    } finally {
      off = await set(false);
    }
    return off ? { result } : { result, problem: 'The Construction toggle stayed on' };
  }

  /**
   * The order of makeConstruction, apart from the page: io.select(e) presses entity e alone and returns
   * where (or null), io.release(px) lets go and says whether the selection is empty, io.on() is the
   * Construction toggle's state (null when it cannot be read), io.toggle() presses it, io.settle(f) waits
   * for f(), io.clear() says whether nothing is selected.
   *
   * Every entity is switched, then every one read back. When either fails, every entity already
   * pressed is switched back to ordinary geometry and read back, so a shape is never left half
   * converted. The toggle is pressed off only with nothing selected: pressed with an entity selected it
   * would switch that entity instead.
   */
  async function convertEntities(entities, io) {
    // Select e alone, make its construction state want, let go.
    const setTo = async (e, want) => {
      const px = await io.select(e);
      if (!px) return { ok: false, reason: 'Could not select it alone' };
      const pressed = io.on() === !want;
      if (pressed) await io.toggle();
      const took = await io.settle(() => io.on() === want);
      const released = await io.release(px);
      return { ok: took && released, pressed, reason: !took ? 'The Construction toggle did not take' : released ? undefined : 'Could not let go of it' };
    };
    const turned = [];
    let failed = false;
    for (const e of entities) {
      const r = await setTo(e, true);
      turned.push(Object.assign({ kind: e.kind }, r));
      if (!r.ok) {
        failed = true;
        break;
      }
    }
    // Read back after every toggle: one toggle with the wrong entities selected could have undone an
    // earlier one.
    const read = [];
    if (!failed) {
      for (const e of entities) {
        const px = await io.select(e);
        const ok = !!px && io.on() === true;
        const released = px ? await io.release(px) : true;
        read.push({ kind: e.kind, ok: ok && released });
        if (!released) break;
      }
    }
    const done = !failed && read.length === entities.length && read.every((r) => r.ok);
    let rolledBack;
    if (!done) {
      rolledBack = [];
      // After a failed switch only the entities whose toggle was pressed; after a failed read-back all.
      const back = failed ? entities.filter((e, i) => turned[i] && turned[i].pressed) : entities;
      for (const e of back) rolledBack.push(Object.assign({ kind: e.kind }, await setTo(e, false)));
    }
    // With nothing selected, an active toggle means new geometry would be drawn as construction.
    const clear = io.clear() || (await io.release(null));
    if (clear && io.on() === true) {
      await io.toggle();
      await io.settle(() => io.on() === false);
    }
    const toggleOff = clear && io.on() === false;
    let reason;
    if (!done) {
      reason = 'Not every entity could be made construction' + (rolledBack.every((r) => r.ok)
        ? '; the shape was switched back to ordinary geometry' : '; switching it back failed too, see rolledBack');
    } else if (!toggleOff) {
      reason = clear ? 'The Construction toggle stayed on' : 'The selection could not be cleared to turn the Construction toggle off';
    }
    return { ok: done && toggleOff, reason, turned, read, rolledBack, toggleOff };
  }

  // Every read-back of readMapped in one list.
  const flatReads = (copies) => copies.flatMap((r) => r.points.concat(r.sides, r.circles));

  /**
   * Read back copies of shapes at the places map(p) gives for their points: each corner or centre, each
   * side's length or arc's radius (a press on its middle) and each circle's diameter (a press on its lowest point). For
   * mirror and pattern copies.
   */
  async function readMapped(vp, frame, geo, map) {
    const out = [];
    for (const g of geo) {
      const r = { points: [], sides: [], circles: [] };
      for (const p of g.points) r.points.push(await checkPoint(frame, map(p)));
      for (const sg of g.segments) {
        const q = toPx(frame, map(alongSegment(sg, 0.5)));
        // An arc by its radius: where one is missing, the press reads what lies behind it, such as a region's area.
        const [readsAs, expected] = sg.kind === 'line' ? [SEL.lengthReadout, Math.hypot(sg.to[0] - sg.from[0], sg.to[1] - sg.from[1])] : [SEL.radiusReadout, sg.radius];
        const m = readsAs.exec((await readoutAt(vp, q[0], q[1], readsAs)) || '');
        r.sides.push({ ok: !!m && Math.abs(Number(m[1]) - expected) <= 1e-3, side: sg.kind, expected, read: m ? Number(m[1]) : null });
      }
      for (const c of g.circles) {
        // At its rim spot, then a quarter turn from there: one straight line cannot lie on both.
        let d = null;
        for (const p of [c.rim, [c.center[0] - (c.rim[1] - c.center[1]), c.center[1] + (c.rim[0] - c.center[0])]]) {
          const q = toPx(frame, map(p));
          d = await diameterAt(vp, q[0], q[1]);
          if (d !== null && Math.abs(d - c.diameter) <= 1e-3) break;
        }
        r.circles.push({ ok: d !== null && Math.abs(d - c.diameter) <= 1e-3, expected: c.diameter, read: d });
      }
      out.push(r);
    }
    return out;
  }

  /**
   * Read the copies 1 to count - 1 of a pattern. They all have the same entities, so one that reads as a whole speaks for
   * the others, and of those a point in its place is enough. A label or its line can cover a corner of one copy for good:
   * another copy is then the whole one (seen live 2026-12-26 with 8 slots: 80 s to read them all, twice over for one
   * covered corner, and a pattern that was right undone). whole(k) reads copy k in full, somewhere(k) tells whether a point
   * of it is there. Exported for tests.
   */
  async function readCopies(count, whole, somewhere) {
    const out = [];
    let full = null;
    for (let k = 1; k < count; k++) {
      if (full && full.every((r) => r.ok)) {
        out.push({ ok: await somewhere(k), copy: k });
        continue;
      }
      const reads = await whole(k);
      // Nothing of it there: no need to look at the rest.
      if (!reads.some((r) => r.ok)) return out.concat(reads);
      if (!full || reads.every((r) => r.ok)) full = reads;
    }
    return out.concat(full || []);
  }

  /**
   * The point Onshape hangs a pattern's labels on (model mm): the leftmost, then the lowest, of all circle centres and line
   * ends, whichever entity is pressed first (read live 2026-12-26 with holes, a hole and a line, a slot and a triangle).
   * null when the shapes have neither. Pure geometry. Exported for tests.
   */
  function patternAnchor(geo) {
    const ends = geo.flatMap((g) => g.circles.map((c) => c.center).concat(g.segments.flatMap((sg) => (sg.kind === 'line' ? [sg.from, sg.to] : []))));
    return ends.length ? ends.reduce((a, b) => (b[0] < a[0] - 1e-6 || (Math.abs(b[0] - a[0]) <= 1e-6 && b[1] < a[1]) ? b : a)) : null;
  }

  /**
   * Where the preview's labels are, in px from the viewport's centre, for a pattern anchored at ref
   * (model mm) with Onshape's default spacing. off: SEL.patternPreview.labelOffset in px of the page. Pure.
   */
  function patternLabels(frame, ref, off) {
    const { spacing: D } = SEL.patternPreview;
    const R = toPx(frame, ref);
    const U = toPx(frame, [ref[0] + D, ref[1]]);
    const V = toPx(frame, [ref[0], ref[1] + D]);
    return {
      uCount: [U[0] + off, U[1] + off],
      uSpacing: [(R[0] + U[0]) / 2, R[1] + off],
      vCount: [V[0] - off, V[1] - off],
      vSpacing: [R[0] - off, (R[1] + V[1]) / 2],
    };
  }

  /**
   * A point of the canvas, in px from its centre, as far as can be from every point in avoid and clear
   * of the open dialog and the view cube, where nothing is pressed (seen live 2026-12-26), and 20 px clear of the curves of drawn: where a press commits a pattern preview without picking
   * anything. null when no point is at least 60 px from all points. Pure but for the dialog's place on the page.
   */
  function emptySpot(frame, vp, avoid, drawn) {
    const onCurve = ([x, y]) => clearance([(x - frame.origin[0]) / frame.sx, (y - frame.origin[1]) / frame.sy], drawn) * frame.pxPerMm < 20;
    const d = openDialog();
    const box = d && d.getBoundingClientRect();
    const under = ([x, y]) => box && vp.cx + x > box.left - 20 && vp.cx + x < box.right + 20 && vp.cy + y > box.top - 20 && vp.cy + y < box.bottom + 20;
    const [w, h] = frame.size;
    let best = null;
    for (let x = -w / 2 + 60; x <= w / 2 - 60; x += 30) {
      for (let y = -h / 2 + 60; y <= h / 2 - 60; y += 30) {
        if (under([x, y]) || onViewCube(frame, [x, y]) || onCurve([x, y])) continue;
        const gap = Math.min(...avoid.map(([ax, ay]) => Math.hypot(x - ax, y - ay)));
        if (!best || gap > best.gap) best = { at: [x, y], gap };
      }
    }
    return best && best.gap >= 60 ? best.at : null;
  }

  /** What differs for a pattern along an axis (see patternShapes): its tool, labels, and where a stray one shows. */
  function straightPattern(frame, vp, anchor, all, { count, spacing, along, typed = {} }) {
    const P = SEL.patternPreview;
    const labels = patternLabels(frame, anchor, (P.labelOffset * frame.size[0]) / vp.el.width);
    const [times, apart] = [typed.count || count, typed.spacing || spacing];
    return {
      tool: SEL.sketchTools.linearPattern, labels,
      steps: along === 'u'
        ? [['uCount', P.countU, times], ['uSpacing', P.spacing, apart]]
        : [['uCount', P.countU, 1], ['vCount', P.countV, times], ['vSpacing', P.spacing, apart]],
      preview: [1, 2].flatMap((k) => all.map(shift('u', k * P.spacing)).concat(all.map(shift('v', k * P.spacing)))).map((p) => toPx(frame, p)),
      defaults: [shift('u', P.spacing)(anchor), shift('v', P.spacing)(anchor)],
      // For a pattern along v, a u count that did not land leaves copies along u. The first default u
      // place is no test: Onshape keeps the pattern's u handle, a sketch point, there even at count 1
      // (seen live 2026-12-20). The second default u copy is checked instead.
      past: [shift(along, count * spacing)(all[0])].concat(along === 'v' ? [shift('u', 2 * P.spacing)(anchor)] : []),
    };
  }

  /**
   * The same for a pattern about pivot, with Onshape's Circular pattern. It comes up about the Origin, and its centre is
   * held only by a drag onto a point: from the Origin away and back when it is to stay there.
   */
  function roundPattern(frame, vp, anchor, all, { count, typed = {} }, pivot) {
    const { count: first, label } = SEL.patternPreview.round;
    const [o, a, c] = [frame.origin, toPx(frame, anchor), toPx(frame, pivot)];
    const out = Math.hypot(a[0] - c[0], a[1] - c[1]);
    // Its arrow runs outside the copies.
    const ring = Array.from({ length: 24 }, (_, k) => polar(c, out + 30, k * 15));
    const home = Math.hypot(c[0] - o[0], c[1] - o[1]) < 1;
    const aside = [o[0] + (a[0] > o[0] ? -40 : 40), o[1] + (a[1] > o[1] ? -40 : 40)];
    return {
      tool: SEL.sketchTools.circularPattern,
      labels: { count: [0, 1].map((i) => o[i] + label * (a[i] - o[i])) },
      crowded: (label - 1) * Math.hypot(a[0] - o[0], a[1] - o[1]) < 20,
      steps: [['count', first, typed.count || count]],
      preview: ring.concat([1, 2].flatMap((k) => all.map(turn(pivot, 120 * k))).map((p) => toPx(frame, p))),
      // Also with the right count about the Origin, when the drag was lost.
      defaults: [[[0, 0], first], [pivot, first], [[0, 0], count]].map(([p, n]) => turn(p, 360 / n)(anchor)),
      past: [],
      prepare: async () => {
        if (home) await dragCanvas(vp, o, aside);
        await dragCanvas(vp, home ? aside : o, c);
      },
    };
  }

  /**
   * Where to press each side, arc and circle of geo to take them all into a pattern, [u, v] each: f of the way along a
   * line, an arc at its own spot. careful: each line and arc is first pressed alone, until a spot reads as that very entity.
   * On a small shape a dimension's arrow lies on an edge and takes the press, and nothing is said (seen live 2026-12-28: a
   * 1.11 mm groove went into its pattern with two of its four edges). One that never reads keeps its usual spot: the
   * copies are read back in any case. read(spot) gives the readout of a press there. Exported for tests.
   */
  async function pressSpots(geo, f, careful, read) {
    const out = [];
    for (const g of geo) {
      for (const [i, sg] of g.segments.entries()) {
        const usual = sg.kind === 'line' ? [0, 1].map((k) => sg.from[k] + f * (sg.to[k] - sg.from[k])) : g.picks[i];
        const sure = careful ? await (sg.kind === 'line' ? lineSpot : bendSpot)(sg, 2e-3, read) : null;
        out.push(sure || usual);
      }
      g.circles.forEach((c, i) => out.push(f === 0.5 ? g.picks[i] : [c.center[0], c.center[1] + c.diameter / 2]));
    }
    return out;
  }

  /** Whether two of these places (px) are so close that what Onshape shows by one can cover the other (see iconsGone). */
  const cramped = (points) => points.some((p, i) => points.slice(0, i).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 70));

  /**
   * A pattern of earlier shapes of this sketch with Onshape's sketch Linear or Circular pattern, so the copies
   * stay tied to the originals by the pattern's own count and spacing: count instances in all (the
   * originals included), spacing mm apart along the plane's u or v axis (negative for -u or -v), or evenly round pivot. The
   * entities are pressed into the tool, the preview's count and spacing labels are typed into (each box
   * is taken only when it shows the default it should), and a press on empty canvas commits it. One copy's
   * corners, centres, sides and diameters are read back and a point of every other, and nothing is read one spacing past
   * the last copy. A pattern that fails before it is committed is cancelled; a committed one that does not
   * read back is undone (one undo step) and tried once more with the sides pressed elsewhere.
   */
  async function patternShapes(frame, items, options, drawn, pivot) {
    const { count } = options;
    const geo = items.map((item) => shapeGeometry(item, frame.pxPerMm));
    const anchor = patternAnchor(geo);
    if (!anchor) return { ok: false, reason: 'A pattern needs a circle or a straight side among its shapes' };
    const vp = viewport();
    const copiesAt = copyMap(options, pivot);
    const all = geo.flatMap((g) => g.points.concat(g.picks));
    const copies = Array.from({ length: count - 1 }, (_, j) => all.map(copiesAt(j + 1))).flat();
    const plan = pivot ? roundPattern(frame, vp, anchor, all, options, pivot) : straightPattern(frame, vp, anchor, all, options);
    const { labels, steps } = plan;
    if (plan.crowded) return { ok: false, reason: 'The pattern\'s count label would lie on the shape: zoom in (zoomTo), or put the shape further from the Origin' };
    // Only the labels this direction types into need to be on screen.
    const shown = steps.map(([name]) => labels[name]).concat(copies.map((p) => toPx(frame, p)), all.map((p) => toPx(frame, p)));
    if (!onCanvas(frame, shown, 40)) {
      const off = steps.map(([name]) => name).filter((name) => !onCanvas(frame, [labels[name]], 40));
      return {
        ok: false,
        reason: (off.length ? 'The pattern preview\'s ' + off.join(', ') + ' label would be off screen' : 'Pattern copies off screen') +
          ': zoom out, or move the shapes away from the edge',
      };
    }
    const spot = emptySpot(frame, vp, shown.concat(plan.preview, drawn.flatMap((g) => g.points).map((p) => toPx(frame, p)), [frame.origin]), drawn);
    if (!spot) return { ok: false, reason: 'No empty place on screen to commit the pattern: zoom out (zoomTo)' };
    // Where a pattern committed at Onshape's defaults puts its first copies. A press that lands on
    // empty canvas commits the preview as it stands, so a cancelled pattern is checked for these.
    // Probe points that already read as a sketch point before the pattern (one lying on an earlier
    // shape's corner, seen live 2026-12-20) say nothing about stray copies, so they are left out.
    const freeBefore = async (pts, enough = pts.length) => {
      const out = [];
      for (const p of pts) {
        if (out.length === enough) break;
        if (!(await pointThere(frame, p))) out.push(p);
      }
      return out;
    };
    const anyAt = async (pts) => {
      for (const p of pts) if (await pointThere(frame, p)) return true;
      return false;
    };
    const defaultProbes = await freeBefore(plan.defaults);
    // One is enough: a single undo takes the pattern away whole.
    const copyProbes = await freeBefore(geo.flatMap((g) => g.points).map(copiesAt(1)), 1);
    const pastProbes = await freeBefore(plan.past);
    const cancel = async () => {
      key('Escape');
      await sleep(300);
      key('Escape');
      await sleep(400);
      let undone = 0;
      for (; undone < 3; undone++) {
        if (!(await anyAt(defaultProbes))) return { undone, clean: true };
        await activate(SEL.tools.undo);
        await sleep(1200);
      }
      return { undone, clean: false };
    };
    // A box is taken only once it holds the same value twice, 250 ms apart (see settledBox), and only
    // when that value is the default the label should show: anything else is not this pattern's label.
    // The preview redraws after each typed value; a press before it has (seen live: the v spacing
    // label right after the v count) opens nothing, so the press is tried once more.
    const openBox = () => (visible(doc.querySelector(SEL.canvasValueBox)) ? doc.querySelector(SEL.canvasValueBox) : null);
    const edit = async (at, want, value) => {
      await sleep(1000);
      await pressCanvas(vp, at[0], at[1], null, true);
      let box = await waitFor(openBox, 3000);
      if (!box) {
        await sleep(1000);
        await pressCanvas(vp, at[0], at[1], null, true);
        box = await waitFor(openBox, 3000);
      }
      for (let i = 0; box && i < 8; i++) {
        const v = box.value;
        await sleep(250);
        const now = doc.querySelector(SEL.canvasValueBox);
        if (now === box && visible(now) && now.value === v) break;
        box = visible(now) ? now : null;
      }
      if (!box) return { ok: false, read: null };
      const read = box.value;
      if (Math.abs(mmOf(read) - want) > 1e-9) return { ok: false, read };
      await setField(box, String(value));
      return { ok: !visible(doc.querySelector(SEL.canvasValueBox)), read };
    };
    const tries = [];
    for (const f of [0.5, 0.25]) {
      // The entities are selected before the tool is switched on, which takes them as its selection:
      // pressed with the tool on, a side lying along the preview's direction line hit the preview's
      // own handles instead (seen live 2026-12-20). Nothing may be selected beforehand: a press on an
      // entity already selected would drop it.
      key('Escape');
      await sleep(300);
      key('Escape');
      await sleep(300);
      if (!(await waitFor(() => !reader.text(doc.querySelector(SEL.selectionReadout)), 1500))) {
        return { ok: false, reason: 'Something stayed selected in the sketch; the pattern was not started', tries };
      }
      // Every entity. Where they are close together, and on the second try, each at a spot that is known to take it.
      const careful = f !== 0.5 || cramped((await pressSpots(geo, f, false)).map((p) => toPx(frame, p)));
      for (const p of await pressSpots(geo, f, careful, (uv) => readoutAt(vp, ...toPx(frame, uv), null, 1200))) {
        const q = toPx(frame, p);
        await iconsGone(vp, q[0], q[1]);
        await pressCanvas(vp, q[0], q[1]);
        await sleep(300);
      }
      await activate(plan.tool);
      // The preview and its labels take a moment to draw.
      await sleep(1200);
      if (plan.prepare) await plan.prepare();
      const labelled = [];
      for (const [name, want, value] of steps) {
        const r = await edit(labels[name], want, value);
        labelled.push(Object.assign({ label: name, value }, r));
        if (!r.ok) {
          const { undone, clean } = await cancel();
          return {
            ok: false, labelled, tries, undone, labels, spot,
            reason: 'The pattern\'s ' + name + ' label ' + (r.read === null ? 'opened no value box' : 'showed ' + r.read) +
              (clean ? '; the pattern was cancelled' : '; the pattern was cancelled but copies at its default places are still there'),
          };
        }
      }
      await pressCanvas(vp, spot[0], spot[1]);
      await sleep(800);
      key('Escape');
      await sleep(300);
      // The committed pattern's handles sit by its last copy for a moment and can hide a corner from the
      // read (seen live 2026-12-20), so a read that misses is made once more after a pause.
      const readAll = () => readCopies(count,
        async (k) => flatReads(await readMapped(vp, frame, geo, copiesAt(k))),
        async (k) => {
          for (const p of geo.flatMap((g) => g.points).map(copiesAt(k))) if (await pointThere(frame, p)) return true;
          return false;
        });
      // A point of the first copy tells whether there are any: reading all of them takes a minute when there are none.
      const [first] = geo.flatMap((g) => g.points).map(copiesAt(1));
      let made = await pointThere(frame, first);
      let read = made ? await readAll() : [];
      if (!made || !read.every((r) => r.ok)) {
        key('Escape');
        await sleep(1500);
        made = made || (await pointThere(frame, first));
        read = made ? await readAll() : [{ ok: false, expected: first }];
      }
      // Nothing one spacing past the last copy, and for a pattern along v nothing where the u count's
      // default would have put a copy: either would mean a count did not land.
      const past = await anyAt(pastProbes);
      const state = await sketchState();
      tries.push({ at: f, labelled, read, past, state });
      if (read.every((r) => r.ok) && !past && state === 'defined') return { ok: true, read, labelled, tries, state };
      if (read.every((r) => r.ok) && !past) return { ok: false, reason: 'Pattern copies read back but the sketch reads ' + state, read, tries, state };
      // A pattern that was never committed is gone with Escape, and Undo would take back what was drawn before it.
      if (!made && !(await anyAt(defaultProbes))) continue;
      // Not every copy is there: the pattern is undone, and checked gone, before trying again.
      await activate(SEL.tools.undo);
      await sleep(1200);
      if (await anyAt(copyProbes)) {
        return { ok: false, reason: 'Pattern copies did not all read back, and Undo did not remove them', read, tries, state };
      }
    }
    return { ok: false, reason: 'Pattern copies did not all read back (two tries, each undone)', tries };
  }

  /**
   * Mirror earlier shapes of this sketch about the plane's axis u = 0 ('u': the upright line through the Origin) or
   * v = 0 ('v': the level one) with Onshape's Mirror tool, which holds each copy Symmetric to its original. The default
   * plane across that axis is its mirror line, picked in the feature list: read live 2026-12-26. (Before 0.81.0 a
   * construction line was drawn on the axis, with two dimensions that only said how long it was.) Every copy's corners,
   * centres and diameters are read back at their reflected places. A polygon's edges cannot be pressed for it: its size
   * circle touches each one's middle and takes the press (seen live the same day), so its copy is drawn as a polygon.
   */
  async function mirrorShapes(frame, items, about) {
    const extent = items.map((item) => shapeGeometry(item)).flatMap((g) => g.points.concat(g.picks, g.circles.flatMap((c) => [-1, 1].map((d) => c.center.map((n) => n + (d * c.diameter) / 2)))));
    if (!onCanvas(frame, extent.map((p) => toPx(frame, reflect(about, p))))) return { ok: false, reason: 'Mirror copies off screen: zoom out (zoomTo)' };
    const plane = zeroPlane(frame, about === 'u' ? 0 : 1);
    const toolItems = items.filter((item) => !item.polygon);
    const result = toolItems.length ? await mirrorByTool(frame, toolItems.map((item) => shapeGeometry(item, frame.pxPerMm)), about, plane) : { ok: true, plane, read: [] };
    for (const { polygon: o } of result.ok ? items.filter((item) => item.polygon) : []) {
      const r = await polygonSketch({
        center: reflect(about, o.center), sides: o.sides, diameter: o.diameter, typed: { diameter: o.typed && o.typed.diameter },
        equalTo: polygonRim(o, frame.pxPerMm), mirrorOf: { center: o.center, which: about === 'u' ? 0 : 1 },
      }, frame);
      result.read.push(r.centre || { ok: false }, r.corner || { ok: false });
      Object.assign(result, { ok: r.ok, state: r.state, reason: r.reason });
      if (!r.ok) break;
    }
    return result;
  }

  async function mirrorByTool(frame, geo, about, plane) {
    const vp = viewport();
    // Onshape's Mirror: the plane first, then each entity, each copy committed as it is pressed.
    const runMirror = async (points) => {
      await activate(SEL.sketchTools.mirror);
      await sleep(400);
      // Until the tool asks for entities, a side pressed on the canvas would become the mirror line.
      const taken = await onRow(plane, (label) => {
        press(label);
        return waitFor(() => Array.from(doc.querySelectorAll(SEL.toolMessage)).some((e) => SEL.mirrorReadyPattern.test(reader.text(e))), 3000);
      });
      for (const pick of taken ? points : []) {
        const px = toPx(frame, pick);
        await pressCanvas(vp, px[0], px[1]);
        await sleep(300);
      }
      key('Escape');
      await sleep(500);
      key('Escape');
      await sleep(300);
      return !!taken;
    };
    const readCopies = () => readMapped(vp, frame, geo, (p) => reflect(about, p));
    if (!(await runMirror(geo.flatMap((g) => g.picks)))) return { ok: false, reason: 'The Mirror tool did not take the plane ' + plane + ' as its mirror line; nothing was mirrored', plane };
    let copies = await readCopies();
    // A press can land on a dimension's text or witness line instead of the entity (seen live
    // 2026-12-20: two sides of a small rectangle not copied). Only the entities whose copy is missing
    // are pressed again, at other points along them: a side or an arc at a quarter, then three quarters, of its
    // length, a circle at its top, then its side.
    for (const f of [0.25, 0.75]) {
      const again = [];
      geo.forEach((g, k) => {
        g.segments.forEach((sg, i) => {
          if (!copies[k].sides[i].ok) again.push(alongSegment(sg, f));
        });
        g.circles.forEach((c, i) => {
          if (!copies[k].circles[i].ok) again.push(f < 0.5 ? [c.center[0], c.center[1] + c.diameter / 2] : [c.center[0] + c.diameter / 2, c.center[1]]);
        });
      });
      if (!again.length) break;
      if (!(await runMirror(again))) break;
      copies = await readCopies();
    }
    const read = flatReads(copies);
    const state = await sketchState();
    if (read.every((r) => r.ok) && state === 'defined') return { ok: true, plane, read, state };
    // Every copy is in place: a sketch that is not defined (or whose state could not be read) is
    // reported, and the copies are kept.
    if (read.every((r) => r.ok)) return { ok: false, reason: 'Mirror copies read back but the sketch reads ' + state, plane, read, state };
    return { ok: false, sketchModified: true, reason: 'Not every mirror copy reads back. Those made are left in the sketch: cancelSketch() to start again', plane, read, state };
  }

  /**
   * The length Onshape reads for the straight edge between two points (mm), pressed at a few spots along it, or null.
   * slack (mm): how far from the distance between them a reading may be. Without it any length counts.
   */
  async function sideLength(frame, a, b, slack = Infinity) {
    const vp = viewport();
    const want = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (const t of [0.5, 0.38, 0.62, 0.2, 0.8]) {
      const [x, y] = toPx(frame, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      const m = SEL.lengthReadout.exec((await readoutAt(vp, x, y, null, 1200)) || '');
      if (m && Math.abs(Number(m[1]) - want) <= slack) return Number(m[1]);
    }
    return null;
  }

  /**
   * The corners not shown to be round, by index. lengths: the four sides as read (null for unread), side i from corner
   * i to corner i + 1; full: their lengths before rounding. Only a side short by two radii shows both its corners round.
   */
  function sharpCorners(lengths, full, r) {
    const round = new Set();
    lengths.forEach((n, i) => {
      if (n !== null && Math.abs(full[i] - 2 * r - n) <= 1e-2) for (const c of [i, (i + 1) % 4]) round.add(c);
    });
    return [0, 1, 2, 3].filter((c) => !round.has(c));
  }

  /**
   * A rectangle with rounded corners the way a person makes one: the rectangle, held centred and with its own
   * width and height, then one Sketch fillet on its four corners with one radius.
   */
  async function placedRounded(options, frame) {
    const { width, height, center: [cu, cv], cornerRadius, typed = {} } = options;
    const r = await placedRectangle(options, frame);
    if (!r.ok) return r;
    measuredView = { sketch: openSketchName(), frame };
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const at = corners.map(([a, b]) => [cu + (a * width) / 2, cv + (b * height) / 2]);
    const fillet = await filletSketch({ at, radius: cornerRadius, room: Math.min(width, height) / 2, checks: false, typed: { radius: typed.cornerRadius } });
    if (!fillet.ok) return Object.assign({}, r, { ok: false, fillet, state: fillet.state, reason: fillet.reason });
    // Each side is shorter by one radius for each of its ends that is round: whichever press was lost shows here,
    // at any size on screen.
    const lengths = [];
    for (let i = 0; i < 4; i++) lengths.push(await sideLength(frame, at[i], at[(i + 1) % 4]));
    const sharp = sharpCorners(lengths, [width, height, width, height], cornerRadius);
    const reason = sharp.length ? 'Not round, or not to be told: the corner at ' + sharp.map((i) => JSON.stringify(at[i])).join(' and ') : undefined;
    // Onshape puts the radius's text on the centre of the first corner's arc (read live 2026-12-25, not where its value
    // box opens): that is where editDimension finds it.
    const label = at[0].map((n) => n + cornerRadius);
    const labels = r.labels.concat(labelsOf(frame, [['cornerRadius', { ok: true, value: fillet.radius, label }, cornerRadius]]));
    return Object.assign({}, r, { ok: !sharp.length && fillet.state === 'defined', labels, fillet, lengths, state: fillet.state, reason });
  }

  const upperRight = ([x, y]) => x - y;

  /**
   * Where to press circles of radius r (px) round the corners px of an upright rectangle, the upper right one first:
   * on the diagonal away from the rectangle, whose edges leave each corner level and upright. The first circle has its
   * diameter's label there, so it is pressed across that diagonal, below its corner instead of above it.
   */
  function cornerRims(px, r) {
    const middle = [0, 1].map((n) => px.reduce((sum, p) => sum + p[n], 0) / px.length);
    const k = r * Math.SQRT1_2;
    return px.map((p, i) => {
      const [dx, dy] = p.map((v, n) => Math.sign(v - middle[n]) * k);
      return [p[0] + dx, p[1] + (i ? dy : -dy)];
    });
  }

  /**
   * Four equal circles on the corners of a construction rectangle, as a person draws the screw holes of a plate: the
   * spacings are the rectangle's width and height, one circle has the diameter and the others are Equal to it. Three
   * dimensions, and the pattern stays centred when a spacing changes. Each centre is pressed onto its corner with
   * Onshape's snapping on, which holds it there; a sketch that is not fully defined after that shows that it did not.
   */
  async function placedCornerCircles({ width, height, center, diameter, related, around, typed = {} }, frame) {
    const r = (diameter / 2) * frame.pxPerMm;
    if (r < LEAST_RADIUS) return tooSmall(2 * r, 2 * LEAST_RADIUS);
    // The upper right one on screen first: circleDiameter puts its label up and to the right, off the rectangle.
    const corners = cornersOf({ width, height, center }).sort((a, b) => upperRight(toPx(frame, b)) - upperRight(toPx(frame, a)));
    const px = corners.map((p) => toPx(frame, p));
    if (!onCanvas(frame, px.flatMap(([x, y]) => [[x - r, y - r], [x + r, y + r]]))) return { ok: false, reason: 'Shape off screen: zoom out (zoomTo)' };
    const io = constructionPicks(frame);
    const size = { width: typed.width, height: typed.height, center: typed.center };
    const { result: box, problem } = await asConstruction(io, () => placedRectangle({ width, height, center, related, around, typed: size }, frame));
    if (!box || !box.ok || problem) return Object.assign({}, box, { ok: false, reason: problem || box.reason || 'The construction rectangle was not placed' });
    const [edge] = entityPicks({ rectangle: { width, height, center } });
    const picked = await io.select(edge);
    const construction = !!picked && io.on() === true;
    const released = !picked || (await io.release(picked));
    if (!construction || !released) return Object.assign({}, box, { ok: false, reason: 'The rectangle under the circles does not read as construction' });
    return equalCircles(frame, { centers: corners, px, rims: cornerRims(px, gripPx(r, Math.PI / 4)), diameter, text: typed.diameter }, box);
  }

  /**
   * Tie circles together with Equal as a person does: every one selected by a press on its rim, then the tool once.
   * Undone when the sketch cannot be solved with it.
   */
  async function equalAtOnce(vp, rims) {
    key('Escape');
    await sleep(200);
    if (readout() && !(await letGo())) return { ok: false, reason: 'Something stayed selected' };
    for (const [x, y] of rims) {
      await iconsGone(vp, x, y);
      await pressCanvas(vp, x, y);
    }
    await activate('Equal');
    await sleep(500);
    await letGo();
    key('Escape');
    await sleep(300);
    const state = await sketchState();
    if (!state || state.indexOf('error') !== 0) return { ok: true, state };
    await activate(SEL.tools.undo);
    await sleep(900);
    return { ok: false, state, reason: 'The sketch could not be solved with Equal' };
  }

  /**
   * Read count circles made equal in one go, up to the first that is wrong: [{ ok, diameter }]. One whose press was lost
   * is tied to the first by itself, and read again. read(i): the diameter or null; tie(i): { ok }.
   */
  async function equalReads(count, diameter, read, tie) {
    const circles = [];
    const fits = (mm) => mm !== null && Math.abs(mm - diameter) <= 1e-3;
    for (let i = 0; i < count && circles.every((c) => c.ok); i++) {
      let mm = await read(i);
      if (i && !fits(mm) && (await tie(i)).ok) mm = await read(i);
      circles.push({ ok: fits(mm), diameter: mm });
    }
    return circles;
  }

  /**
   * Equal circles on points of construction geometry already drawn (box, its result): the first has the diameter, the
   * others are Equal to it. Each centre is pressed onto its point with Onshape's snapping on, which holds it there. All
   * are drawn with the tool left on and made equal in one go: in a big Part Studio the page stands still for 2 to 3 s
   * after each change, so four circles tied one by one took 57 s (read live 2026-12-26).
   * rims: where each circle is drawn to and pressed. clear: see diameterSpots. Returns box with the circles and labels added.
   */
  async function equalCircles(frame, { centers: corners, px, rims, diameter, text, clear }, box) {
    const vp = viewport();
    const r = (diameter / 2) * frame.pxPerMm;
    await activate(SEL.sketchTools.circle);
    await sleep(300);
    for (const [i, [x, y]] of px.entries()) {
      await hoverCanvas(vp, x, y);
      await pressCanvas(vp, x, y);
      await unsnapped(async () => {
        const [ex, ey] = [rims[i][0] - x, rims[i][1] - y];
        for (let n = 1; n <= 5; n++) move(vp, vp.cx + x + (n * ex) / 5, vp.cy + y + (n * ey) / 5);
        await pressCanvas(vp, x + ex, y + ey);
      });
    }
    key('Escape');
    await sleep(300);
    const failed = (reason, circles, i, state) => Object.assign({}, box, { ok: false, circles, state, reason: reason + (i === null ? '' : ' at ' + JSON.stringify(corners[i])) });
    const sized = await circleDiameter(vp, ...px[0], r, text || diameter, clear);
    if (!(sized && sized.ok)) return failed('The diameter was not set', [], 0, await sketchState());
    const labels = box.labels.concat(labelsOf(frame, [['diameter', sized, diameter]]));
    if (px.length > 1) await equalAtOnce(vp, rims);
    const circles = (await equalReads(rims.length, diameter, (i) => diameterAt(vp, ...rims[i]), (i) => constrain('Equal', [rims[i], rims[0]])))
      .map((c, i) => Object.assign(c, { center: corners[i] }));
    const wrong = circles.findIndex((c) => !c.ok);
    if (wrong >= 0) return failed('The circle does not read its diameter', circles, wrong, await sketchState());
    const state = await sketchState();
    if (state !== 'defined') return failed('The sketch reads ' + state + ', so a centre may not be held on its point', circles, null, state);
    return Object.assign({}, box, { ok: true, labels, circles, state });
  }

  /**
   * Where to press the holes (radius r px) of a bolt circle with its centre at c: 45 degrees to a side of outward, where
   * neither the pitch circle nor the polygon runs, nor a line of the centre's own dimensions, which goes straight out
   * through a hole level with the centre or upright from it. The first hole has its diameter's label up and to the right,
   * so the side further from there is taken. All in px, y down.
   */
  function boltRims(c, px, r) {
    return px.map(([x, y]) => {
      const out = Math.atan2(y - c[1], x - c[0]);
      const fromLabel = (a) => Math.abs(Math.atan2(Math.sin(a + Math.PI / 4), Math.cos(a + Math.PI / 4)));
      const a = [out - Math.PI / 4, out + Math.PI / 4].sort((p, q) => fromLabel(q) - fromLabel(p))[0];
      const k = gripPx(r, a);
      return [x + k * Math.cos(a), y + k * Math.sin(a)];
    });
  }

  /**
   * The angles a circle's size can be pressed at, the one whose label is clearest of what is drawn first, and that label's
   * place: outside the radius `from` mm round the centre, on the canvas. As { angle, place } for dimensionBetween.
   */
  function freeAngles(frame, center, from, angles, drawn) {
    const spots = angles.flatMap((a) => [35, 55, 75, 100].map((off) => {
      const place = polar(center, from + off / frame.pxPerMm, a);
      return { a, place, gap: onCanvas(frame, [toPx(frame, place)]) ? Math.min(clearance(place, drawn) * frame.pxPerMm, 15) : -1 };
    })).sort((p, q) => q.gap - p.gap);
    return { angle: Array.from(new Set(spots.map((s) => s.a))), place: spots[0].place };
  }

  /**
   * Concentric between the pitch circle and an earlier circle on the same centre (with), or null: the pitch circle is
   * pressed between two holes, down and to the left, where neither the polygon nor a dimension of that centre runs.
   */
  async function boltConcentric(frame, { count, pitchDiameter, center, angle = 0 }, earlier, landed) {
    const R = pitchDiameter / 2;
    if (!earlier || earlier.polygon || R * (1 - Math.cos(Math.PI / count)) * frame.pxPerMm < 7) return null;
    if (Math.abs(earlier.diameter / 2 - R) * frame.pxPerMm < 8) return null;
    const off = (a) => Math.abs(((((a - 225) % 360) + 540) % 360) - 180);
    const between = boltAngles({ count, angle }).map((a) => a + 180 / count).sort((a, b) => off(a) - off(b))[0];
    const at = (r, deg) => toPx(frame, [center[0] + r * Math.cos((deg * Math.PI) / 180), center[1] + r * Math.sin((deg * Math.PI) / 180)]);
    return tieCircle('Concentric', [at(R, between), at(earlier.diameter / 2, 270)], async () => (await landed[0]()) && landed[1]());
  }

  /**
   * A bolt circle the way a person draws one: count equal holes evenly round a construction pitch circle. Onshape's
   * Circumscribed polygon gives that circle with a regular polygon in it, whose corners are the hole centres, so the
   * spacing takes no angle and no dimension. The centre is placed like any circle's, one constraint keeps it from
   * turning (see boltHold), and there are two sizes: the pitch circle's and one hole's. angle: where the first hole is,
   * in degrees from +u towards +v. drawn: the geometry already in the sketch, which the pitch circle's label keeps off (a
   * press for a label on another curve picks that curve instead). ties, around and options.related: as in placedCircle,
   * so that the holes belong to the flange or the bore they go round, and move with it.
   */
  async function placedBoltCircle(options, frame, { drawn = [], ties = {}, around } = {}) {
    const { count, pitchDiameter, diameter, center, related = [], typed = {} } = options;
    const vp = viewport();
    const r = (diameter / 2) * frame.pxPerMm;
    if (r < LEAST_RADIUS) return tooSmall(2 * r, 2 * LEAST_RADIUS);
    const R = pitchDiameter / 2;
    const c = toPx(frame, center);
    const reach = R * frame.pxPerMm + r;
    if (!onCanvas(frame, [[c[0] - reach, c[1] - reach], [c[0] + reach, c[1] + reach], frame.origin])) return { ok: false, reason: 'Shape or Origin off screen: zoom out (zoomTo)' };
    const holes = boltHoles(options);
    const hold = boltHold(options, !!ties.both);
    const io = constructionPicks(frame);
    const angles = boltAngles(options);
    const { result: ring, problem } = await asConstruction(io, async () => {
      const m = toPx(frame, holes[0]);
      await activate(SEL.sketchTools.outerPolygon);
      await sleep(300);
      await unsnapped(async () => {
        await pressCanvas(vp, c[0], c[1]);
        for (let i = 1; i <= 5; i++) move(vp, vp.cx + c[0] + ((m[0] - c[0]) * i) / 5, vp.cy + c[1] + ((m[1] - c[1]) * i) / 5);
        await pressCanvas(vp, m[0], m[1]);
      });
      await sleep(300);
      for (const d of String(count)) key(d);
      await sleep(300);
      key('Enter');
      await sleep(500);
      key('Escape');
      await sleep(300);
      const held = hold.holes.map((k) => toPx(frame, holes[k]));
      const onPlane = held.length === 1 && center[hold.axis] === 0 && !related[hold.axis];
      const landed = [landedAt(frame, center, 0), landedAt(frame, center, 1)];
      const concentric = await boltConcentric(frame, options, ties.both, landed);
      const keep = () => onPlane
        ? constrain('Coincident', [held[0], zeroPlane(frame, hold.axis)])
        : constrain(hold.axis ? 'Horizontal' : 'Vertical', held.length === 1 ? [c, held[0]] : held);
      // Before the centre's dimensions where it has any: their lines run from it through a hole level with it or upright
      // from it, and take the press (seen live 2026-12-25). A hole held on a plane needs the centre there first.
      const early = !concentric && (center.some((x) => x !== 0) || related.some(Boolean)) && !onPlane;
      let turn = early ? await keep() : null;
      const placed = [];
      if (concentric) placed.push(concentric);
      else if (center[0] === 0 && center[1] === 0 && !related.some(Boolean)) placed.push(await constrain('Coincident', [c, SEL.origin]));
      else {
        const above = Math.min(c[1] - reach, frame.origin[1]) - 45;
        const beside = Math.max(c[0] + reach, frame.origin[0]) + 45;
        const labels = [[(c[0] + frame.origin[0]) / 2, above], [beside, (c[1] + frame.origin[1]) / 2]];
        for (const [i, [tie, name]] of [[ties.u, 'Vertical'], [ties.v, 'Horizontal']].entries()) {
          placed.push((tie && (await tieCircle(name, [c, toPx(frame, tie.center)], landed[i]))) ||
            (related[i] ? await placeRelated(frame, { center, diameter: pitchDiameter + diameter }, i, related[i], around, landed[i])
              : await placeFrom(frame, c, labels[i], center[i], i, landed[i], typed.center && typed.center[i])));
        }
      }
      if (!placed.every((d) => d && d.ok)) return { ok: false, placed, reason: 'The centre of the bolt circle was not placed' };
      if (!turn) turn = await keep();
      if (!turn.ok) return { ok: false, placed, turn, reason: 'The bolt circle was not kept from turning' };
      measuredView = { sketch: openSketchName(), frame };
      // On the pitch circle between two holes, where it is furthest from the polygon. With many holes even that is too
      // close to a side, and the distance from the centre to a hole is typed instead.
      let size = null;
      if (R * (1 - Math.cos(Math.PI / count)) * frame.pxPerMm >= 7) {
        const free = freeAngles(frame, center, R, angles.slice(0, 4).map((a) => a + 180 / count), drawn);
        size = await dimensionBetween({ kind: 'diameter', center, size: R, ...free, value: typed.pitchDiameter || pitchDiameter });
      }
      if (!size || (!size.ok && !size.left)) {
        const to = holes[hold.holes[0]];
        const kind = hold.holes.length === 2 ? 'aligned' : hold.axis ? 'horizontal' : 'vertical';
        size = await dimensionBetween({ kind, from: center, to, value: typed.pitchDiameter ? plainText('(' + typed.pitchDiameter + ') / 2') : R });
      }
      if (!size.ok) return { ok: false, placed, turn, size, reason: 'The pitch diameter was not set: ' + size.reason };
      const read = [];
      for (const p of [center, ...holes]) read.push(await checkPoint(frame, p));
      const state = await sketchState();
      // The label's own line can cover one corner (seen live). The others and the centre leave it no other place.
      const found = read[0].ok && read.filter((p) => !p.ok).length <= (read.every((p) => p.ok || !p.read) ? 1 : 0);
      const ok = found && state === 'defined';
      return {
        ok, placed, turn, size, read, state,
        labels: labelsOf(frame, [[size.kind === 'diameter' ? 'pitchDiameter' : 'half the pitchDiameter', size, size.expected],
          ...[0, 1].map((i) => [related[i] ? related[i].name : 'uv'[i], placed[i]])]),
        reason: ok ? undefined : found ? 'The pitch circle is in place but the sketch reads ' + state : 'The pitch circle or a hole centre is not where it should be',
      };
    });
    if (!ring || !ring.ok || problem) return Object.assign({}, ring, { ok: false, reason: problem || ring.reason });
    const [a, b] = holes;
    const side = { kind: 'line', expected: Math.hypot(b[0] - a[0], b[1] - a[1]), at: [0.5, 0.35, 0.65].map((f) => [0, 1].map((i) => a[i] + f * (b[i] - a[i]))) };
    const picked = await io.select(side);
    const construction = !!picked && io.on() === true;
    const released = !picked || (await io.release(picked));
    if (!construction || !released) return Object.assign({}, ring, { ok: false, reason: 'The polygon under the holes does not read as construction' });
    // The upper right hole on screen first, with its diameter's label off the pitch circle.
    const centers = holes.slice().sort((p, q) => upperRight(toPx(frame, q)) - upperRight(toPx(frame, p)));
    const px = centers.map((p) => toPx(frame, p));
    return equalCircles(frame, { centers, px, rims: boltRims(c, px, r), diameter, text: typed.diameter, clear: clearOf(frame, drawn.concat({ circles: [{ center, diameter: pitchDiameter }] })) }, ring);
  }

  /**
   * Where the lines and arcs of a rounded rectangle are, as a profile: for planProfile, and for mirror and
   * pattern to know what to pick and read back.
   */
  function roundedRectangle({ width, height, center, cornerRadius: r }) {
    const [cu, cv] = center;
    const x0 = cu - width / 2;
    const x1 = cu + width / 2;
    const y0 = cv - height / 2;
    const y1 = cv + height / 2;
    return {
      points: [
        [x0 + r, y0], [x1 - r, y0], { to: [x1, y0 + r], arc: 'tangent' }, [x1, y1 - r],
        { to: [x1 - r, y1], arc: 'tangent' }, [x0 + r, y1], { to: [x0, y1 - r], arc: 'tangent' }, [x0, y0 + r],
      ],
      close: 'tangent',
    };
  }

  function roundedOk({ width, height, center, cornerRadius }) {
    return finiteMm(width, height, cornerRadius, ...[].concat(center)) && [].concat(center).length === 2 &&
      cornerRadius > 0 && width > 2 * cornerRadius && height > 2 * cornerRadius;
  }

  /**
   * Several shapes in the open sketch, drawn the way one sketch feeds one feature: a plate outline and
   * its holes, a row of slots. The view is measured once for all of them. Each item is one of
   *   { rectangle: { width, height, center, cornerRadius } }, { circle: { diameter, center } },
   *   { cornerCircles: { width, height, center, diameter } } (see placedCornerCircles),
   *   { boltCircle: { count, pitchDiameter, diameter, center, angle } } (see placedBoltCircle),
   *   { slot: { center, length, width, along: 'u' | 'v' } }, length between the centres of its round ends (see slotSketch),
   *   { polygon: { sides, diameter, center } }, diameter of the circle touching every edge (see polygonSketch),
   *   { profile: { points, close } }, { mirror: { of: [indexes], about: 'u' | 'v' } },
   *   { pattern: { of: [indexes], count, spacing, along: 'u' | 'v' } }, or { pattern: { of, count, around } } for a full
   *   turn about the Origin [0, 0] or the centre of an earlier round shape ([u, v] or its index)
   * construction: true on a rectangle, circle or profile draws it as construction geometry (see
   * makeConstruction): a layout box or a pitch circle that guides the sketch and makes no region.
   * mirror copies earlier shapes across the plane's axis u = 0 or v = 0 (see mirrorShapes); pattern
   * repeats them count times in all, spacing mm apart along u or v (see patternShapes); both can be variables or
   * expressions, which Onshape's own count and spacing then follow.
   * cornerRadius rounds all four corners with one radius (see placedRounded).
   * equal: false on a circle gives it its own diameter, and no later circle is made Equal to it.
   * A circle level with an earlier one, upright from it or on its centre is tied to it instead of getting the same
   * distance again (see circleTies); align: false on a circle keeps it out of that, both ways. A bolt circle's centre is
   * tied to an earlier circle the same way.
   * A coordinate of a circle's, bolt circle's or rectangle's center can be { of, edge, by } or { of, by }, measured from an earlier shape (see relatedTo).
   * A circle with the same diameter as an earlier one gets an Equal constraint to it instead of its own
   * diameter. Drawing stops at the first shape that fails; ok needs every shape drawn, placed and read
   * back, and the sketch fully defined.
   */
  async function drawShapes(list) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    if (!Array.isArray(list) || !list.length) return { ok: false, reason: 'Expected a list of shapes' };
    for (const [i, item] of list.entries()) {
      const kinds = item && typeof item === 'object' ? Object.keys(item) : [];
      if (kinds.length !== 1 || !SHAPE_KINDS.includes(kinds[0]) || !item[kinds[0]] || typeof item[kinds[0]] !== 'object') {
        return { ok: false, reason: 'Shape ' + i + ' must be one of { rectangle }, { circle }, { cornerCircles }, { boltCircle }, { slot }, { polygon }, { profile }, { mirror }, { pattern }' };
      }
      if (kinds[0] === 'pattern') {
        const { of, count, spacing, along, around } = item.pattern;
        const round = around !== undefined;
        if (round && (along !== undefined || spacing !== undefined)) return { ok: false, reason: 'Shape ' + i + ': a pattern goes along an axis (along and spacing) or around a point, not both' };
        if (!round && along !== 'u' && along !== 'v') return { ok: false, reason: "Shape " + i + ": pattern along must be 'u' or 'v', or give around: [u, v] for a circular one" };
        const ids = [].concat(of);
        if (!ids.length || new Set(ids).size !== ids.length ||
          !ids.every((k) => Number.isInteger(k) && k >= 0 && k < i && !list[k].mirror && !list[k].pattern)) {
          return { ok: false, reason: 'Shape ' + i + ': pattern of must name earlier shapes (not mirrors or patterns) by index, each once' };
        }
        if (ids.some((k) => constructionOf(list[k]))) return { ok: false, reason: 'Shape ' + i + ': pattern of construction shapes is not supported' };
        if (ids.some((k) => list[k].polygon)) return { ok: false, reason: 'Shape ' + i + ': pattern of a polygon is not supported: give each its own center (one of the same size is held Equal)' };
        if (!(Number.isInteger(count) && count >= 2 && count <= 50)) {
          return { ok: false, reason: 'Shape ' + i + ': pattern count is the number of instances, originals included: a whole number from 2 to 50' };
        }
        const pivot = round ? pivotOf(list, i, around) : null;
        if (round && !pivot) return { ok: false, reason: 'Shape ' + i + ': pattern around must be [0, 0] or the centre of an earlier circle, boltCircle or polygon, as [u, v] or by its index' };
        if (!round && !(finiteMm(spacing) && spacing !== 0)) return { ok: false, reason: 'Shape ' + i + ': pattern spacing must be a non-zero number of mm' };
        const geo = ids.map((k) => shapeGeometry(list[k]));
        const anchor = patternAnchor(geo);
        if (!anchor) return { ok: false, reason: 'Shape ' + i + ': a pattern needs a circle or a straight side among its shapes' };
        const copiesAt = copyMap(item.pattern, pivot);
        if (round && Math.hypot(...anchor) < 1e-6) return { ok: false, reason: 'Shape ' + i + ': a pattern around a point cannot start from a circle centre or a lower left corner on the Origin' };
        if (round && copiesTouch(geo, count, copiesAt)) return { ok: false, reason: 'Shape ' + i + ': the ' + count + ' copies of the pattern would touch each other' };
        // Copies closer than the shapes are wide would overlap one another.
        const w = along === 'v' ? 1 : 0;
        const ends = geo.flatMap((g) => g.points.concat(g.picks).map((p) => p[w]).concat(g.circles.flatMap((c) => [c.center[w] - c.diameter / 2, c.center[w] + c.diameter / 2])));
        if (!round && Math.abs(spacing) <= Math.max(...ends) - Math.min(...ends)) {
          return { ok: false, reason: 'Shape ' + i + ': pattern spacing must be more than the shapes are wide along ' + along + ' (' + (Math.max(...ends) - Math.min(...ends)) + ' mm)' };
        }
        const earlier = drawnBefore(list, i);
        for (let k = 1; k < count; k++) {
          if (geo.some((g) => overlaps(movedGeometry(g, copiesAt(k)), earlier))) {
            return { ok: false, reason: 'Shape ' + i + ': pattern copy ' + k + ' would land on geometry already drawn' };
          }
        }
        continue;
      }
      if (kinds[0] === 'mirror') {
        const { of, about } = item.mirror;
        if (about !== 'u' && about !== 'v') return { ok: false, reason: "Shape " + i + ": mirror about must be 'u' or 'v'" };
        const ids = [].concat(of);
        if (!ids.length || !ids.every((k) => Number.isInteger(k) && k >= 0 && k < i && !list[k].mirror && !list[k].pattern)) {
          return { ok: false, reason: 'Shape ' + i + ': mirror of must name earlier shapes (not mirrors or patterns) by index' };
        }
        if (ids.some((k) => constructionOf(list[k]))) return { ok: false, reason: 'Shape ' + i + ': mirror of construction shapes is not supported' };
        if (about === 'v' && ids.some((k) => list[k].polygon && list[k].polygon.sides % 2)) {
          return { ok: false, reason: 'Shape ' + i + ": a polygon with an odd number of sides stands on a corner when mirrored about 'v': draw its outline as a profile" };
        }
        // A shape mirrored twice the same way gets a second copy on top of the first, which the
        // read-backs cannot tell from one.
        if (new Set(ids).size !== ids.length) return { ok: false, reason: 'Shape ' + i + ': mirror of names a shape twice' };
        const again = ids.find((k) => list.slice(0, i).some((m) => m && m.mirror && m.mirror.about === about && [].concat(m.mirror.of).includes(k)));
        if (again !== undefined) {
          return { ok: false, reason: 'Shape ' + i + ': shape ' + again + " is already mirrored about '" + about + "'" };
        }
        // A copy whose corner or centre lands on geometry already drawn (a hole centred on the axis, or
        // reflected onto another hole) would sit on top of it, and its read-back would read the old one.
        // Earlier copies count as drawn too. A side lying along a drawn side overlaps it even when their
        // corners differ.
        const earlier = drawnBefore(list, i);
        const lands = ids.find((k) => overlaps(mirroredGeometry(shapeGeometry(list[k]), about), earlier));
        if (lands !== undefined) {
          return { ok: false, reason: 'Shape ' + i + ': the copy of shape ' + lands + ' would land on geometry already drawn' };
        }
        continue;
      }
      if (kinds[0] === 'profile') {
        const plan = planProfile(item.profile);
        if (!plan.ok) return { ok: false, reason: 'Shape ' + i + ': ' + plan.reason };
      }
      // Every shape is checked before any is drawn, so a bad one later in the list cannot leave the
      // sketch half drawn.
      const o = item[kinds[0]];
      if (o.construction !== undefined && typeof o.construction !== 'boolean') {
        return { ok: false, reason: 'Shape ' + i + ': construction must be true or false' };
      }
      if (o.equal !== undefined && (!['circle', 'polygon'].includes(kinds[0]) || typeof o.equal !== 'boolean')) {
        return { ok: false, reason: 'Shape ' + i + ': equal is for a circle or polygon, and true or false' };
      }
      if (o.align !== undefined && (kinds[0] === 'profile' || typeof o.align !== 'boolean')) {
        return { ok: false, reason: 'Shape ' + i + ': align is for a circle, boltCircle, polygon, rectangle, cornerCircles or slot, and true or false' };
      }
      const at = Array.isArray(o.center) && o.center.length === 2 ? o.center : null;
      if (kinds[0] === 'circle' && !(at && finiteMm(o.diameter, ...at) && o.diameter > 0)) {
        return { ok: false, reason: 'Shape ' + i + ': a circle needs diameter > 0 and center: [u, v] in mm' };
      }
      if (kinds[0] === 'rectangle' && !(at && finiteMm(o.width, o.height, ...at) && o.width > 0 && o.height > 0)) {
        return { ok: false, reason: 'Shape ' + i + ': a rectangle needs width and height > 0 and center: [u, v] in mm' };
      }
      if (kinds[0] === 'cornerCircles' && !(at && finiteMm(o.width, o.height, o.diameter, ...at) && o.diameter > 0 && Math.min(o.width, o.height) > o.diameter)) {
        return { ok: false, reason: 'Shape ' + i + ': cornerCircles needs center: [u, v], diameter > 0, and width and height (the spacings) more than the diameter, in mm' };
      }
      if (kinds[0] === 'slot' && !(at && finiteMm(o.length, o.width, ...at) && o.length > 0 && o.width > 0 && ['u', 'v', undefined].includes(o.along) && !o.construction)) {
        return { ok: false, reason: 'Shape ' + i + ": a slot needs center: [u, v], length (between the centres of its ends) and width > 0 in mm, and along: 'u' or 'v'; it cannot be construction, and for a sloping one use slot()" };
      }
      if (kinds[0] === 'polygon' && (polygonProblem(o) || o.construction)) {
        return { ok: false, reason: 'Shape ' + i + ': polygon: ' + (polygonProblem(o) || 'it cannot be construction') };
      }
      if (kinds[0] === 'boltCircle' && boltProblem(o)) return { ok: false, reason: 'Shape ' + i + ': ' + boltProblem(o) };
      if (kinds[0] === 'rectangle' && o.cornerRadius !== undefined && !roundedOk(o)) {
        return { ok: false, reason: 'Shape ' + i + ': cornerRadius must be positive and under half of width and height' };
      }
    }
    let frame = await openSketchView();
    if (!frame.ok) return frame;
    const done = [];
    const circles = [];
    const polygons = [];
    const lined = [];
    for (const item of list) {
      const [kind] = Object.keys(item);
      let options = item[kind];
      // How each coordinate of a centre was given, for what it lines up with: before it is measured from its plate.
      const given = options.related || [];
      const where = [0, 1].map((k) => (given[k] ? given[k].key : options.typed && options.typed.center && options.typed.center[k]));
      if (['rectangle', 'cornerCircles', 'slot', ...ROUND].includes(kind) && options.align !== false) {
        const related = centredIn(boxOf(kind, options), list.slice(0, list.indexOf(item)), 14 / frame.pxPerMm);
        if (related.some(Boolean)) options = Object.assign({}, options, { related });
      }
      let r;
      // What the label of a dimension from another shape has to stay clear of.
      const around = options.related && { drawn: drawnBefore(list, list.indexOf(item)).concat(shapeGeometry(item)), labels: done.flatMap((d) => d.labels || []).map((l) => l.label) };
      if (kind === 'rectangle') {
        const box = Object.assign({}, options, { around });
        r = options.cornerRadius !== undefined ? await placedRounded(box, frame) : await placedRectangle(box, frame);
      }
      if (kind === 'slot') {
        r = await slotSketch(Object.assign(slotEnds(options), { around }));
        // Its width label can need the view further out and back in again.
        const next = r.ok ? await openSketchView() : frame;
        if (next.ok) frame = next;
        else r = Object.assign({}, r, { ok: false, sketchModified: true, reason: 'The view could not be measured after the slot: ' + next.reason });
      }
      if (kind === 'profile') r = await drawProfile(options, frame);
      if (kind === 'cornerCircles') r = await placedCornerCircles(Object.assign({}, options, { around }), frame);
      const related = options.related || [];
      const ties = options.align !== false && ROUND.includes(kind) ? circleTies(options.center, where, lined) : {};
      if (kind === 'boltCircle') r = await placedBoltCircle(options, frame, { drawn: drawnBefore(list, list.indexOf(item)), ties, around });
      if (kind === 'mirror') r = await mirrorShapes(frame, [].concat(options.of).map((k) => list[k]), options.about);
      if (kind === 'pattern') {
        const n = list.indexOf(item);
        r = await patternShapes(frame, [].concat(options.of).map((k) => list[k]), options, drawnBefore(list, n), options.around === undefined ? null : pivotOf(list, n, options.around));
      }
      if (kind === 'polygon') {
        const { sides, diameter, center } = options;
        const text = options.typed && options.typed.diameter;
        const rim = polygonRim(options, frame.pxPerMm);
        const alone = options.equal === false;
        const twin = alone ? undefined : polygons.find((p) => p.sides === sides && p.diameter === diameter && p.text === text);
        r = await polygonSketch(Object.assign({}, options, { ties, related, around, drawn: drawnBefore(list, list.indexOf(item)).concat(shapeGeometry(item)), equalTo: twin && twin.rim }), frame);
        if (r.ok && !twin && !alone) polygons.push({ sides, diameter, text, rim });
        if (r.ok && options.align !== false) lined.push({ diameter, center, text: where, polygon: true });
      }
      if (kind === 'circle') {
        // Equal ties two holes together, so only circles typed the same way (the same number, or the same
        // variable) are paired: a 12 mm hole is not made equal to one driven by #w = 12 mm.
        const text = options.typed && options.typed.diameter;
        // equal: false keeps a circle out of it: the same size today, for another purpose.
        const alone = options.equal === false;
        const twin = alone ? undefined : circles.find((c) => c.diameter === options.diameter && c.text === text);
        r = await placedCircle({ diameter: options.diameter, center: options.center, equalTo: twin && twin.center, ties, related, around, drawn: drawnBefore(list, list.indexOf(item)), typed: options.typed }, frame);
        if (r.ok && !twin && !alone) circles.push({ diameter: options.diameter, center: options.center, text });
        if (r.ok && options.align !== false) lined.push({ diameter: options.diameter, center: options.center, text: where });
      }
      // Drawn and placed first, then turned to construction: its dimensions and constraints stay.
      let construction;
      if (r.ok && options.construction) {
        construction = await makeConstruction(frame, item);
        r = Object.assign({}, r, { ok: construction.ok, reason: construction.reason, construction });
      }
      // A failed shape keeps its read-backs (dimensions, placements, corners) so the caller can see which
      // value did not land.
      const detail = r.ok ? undefined : Object.fromEntries(Object.entries(r).filter(([k]) => !['ok', 'reason', 'state', 'frame'].includes(k)));
      done.push({
        kind, ok: !!r.ok, reason: r.reason, state: r.state, labels: r.labels, equal: r.equal ? !!r.equal.ok : undefined,
        tied: ROUND.includes(kind) && r.placed ? r.placed.map((d) => d && d.constraint).filter(Boolean) : undefined,
        construction: options.construction ? !!(construction && construction.ok) : undefined, detail,
      });
      if (!r.ok) break;
    }
    const state = await sketchState();
    const bad = done.find((d) => !d.ok);
    return {
      ok: done.length === list.length && done.every((d) => d.ok) && state === 'defined',
      shapes: done, state, pxPerMm: frame.pxPerMm,
      reason: bad ? 'Shape ' + done.indexOf(bad) + ': ' + (bad.reason || 'not drawn as asked, see its detail') : undefined,
    };
  }

  /**
   * The coordinates of a shape's center given from earlier shapes (see relatedTo) as numbers, and those relations.
   * sized: it is placed by its edges, so by these sizes across and up (null: none that way).
   */
  async function resolveRelated(options, earlier, sized) {
    const out = Object.assign({}, options);
    delete out.related;
    const is = (c) => !!c && typeof c === 'object';
    if (!Array.isArray(options.center) || !options.center.some(is)) return { options: out };
    out.center = options.center.slice();
    out.related = [];
    let own;
    if (sized) {
      own = [];
      for (const k of sized) {
        if (!k) {
          own.push(0);
          continue;
        }
        const size = typeof options[k] === 'string' ? await lengthNow(options[k]) : { mm: options[k] };
        if (size.problem) return { problem: k + ': ' + size.problem };
        if (!(finiteMm(size.mm) && size.mm > 0)) return { problem: k + ' must be more than 0' };
        own.push(size.mm);
      }
    }
    for (const [i, c] of options.center.entries()) {
      if (!is(c)) continue;
      const text = typeof c.by === 'string' ? c.by.trim() : undefined;
      const by = text ? await lengthNow(text) : { mm: c.by };
      if (by.problem) return { problem: 'center: ' + by.problem };
      if (!finiteMm(by.mm)) return { problem: 'center: by must be a number of mm, a variable or an expression' };
      const r = relatedTo(c, i, earlier, by.mm, text, own);
      if (r.problem) return { problem: 'center: ' + r.problem };
      out.center[i] = r.at;
      out.related[i] = r;
    }
    return { options: out };
  }

  const shapes = async (list) => {
    if (!Array.isArray(list)) return iconsHidden(() => drawShapes(list));
    const resolved = [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const kind = item && typeof item === 'object' ? Object.keys(item)[0] : null;
      const keys = kind === 'rectangle' ? ['width', 'height', 'cornerRadius', 'center'] : kind === 'circle' ? ['diameter', 'center']
        : kind === 'cornerCircles' ? ['width', 'height', 'diameter', 'center'] : kind === 'boltCircle' ? ['pitchDiameter', 'diameter', 'center']
          : kind === 'slot' ? ['length', 'width', 'center'] : kind === 'polygon' ? ['diameter', 'center'] : [];
      if (!(keys.length || kind === 'profile' || kind === 'pattern') || !item[kind] || typeof item[kind] !== 'object') {
        resolved.push(item);
        continue;
      }
      const own = ['circle', 'rectangle', 'boltCircle', 'cornerCircles', 'slot', 'polygon'].includes(kind)
        ? await resolveRelated(item[kind], resolved, ['rectangle', 'cornerCircles'].includes(kind) ? ['width', 'height'] : kind !== 'slot' ? null : item[kind].along === 'v' ? [null, 'length'] : ['length', null]) : { options: item[kind] };
      if (own.problem) return { ok: false, reason: 'Shape ' + i + ': ' + own.problem };
      const r = kind === 'profile' ? await resolveProfile(item[kind]) : kind === 'pattern' ? await resolvePattern(item[kind]) : await resolveSizes(own.options, keys);
      if (r.problem) return { ok: false, reason: 'Shape ' + i + ': ' + r.problem };
      resolved.push(Object.assign({}, item, { [kind]: r.options }));
    }
    return iconsHidden(() => drawShapes(resolved));
  };

  /**
   * Accept the open sketch and check its row: it must be there without an error. Works for a sketch
   * opened by newSketch and for an existing sketch opened for editing.
   */
  async function closeSketch() {
    measuredView = null;
    const name = openSketchName();
    if (!name) return { ok: false, reason: 'No sketch is open' };
    await confirmDialog();
    await sleep(400);
    let row = null;
    try {
      await revealRow(name);
      row = reader.features().find((f) => f.name === name) || null;
    } catch {
      row = null;
    }
    const ok = !!row && !row.error && !openDialog();
    // A sketch reopened later under the same name (editFeature) is tried again.
    if (!openDialog()) partsTriedIn = null;
    const partsShown = openDialog() ? null : await restoreParts();
    return {
      ok,
      ...(partsShown === null ? {} : { partsShown }),
      made: row ? [name + (row.error ? ' [error: ' + row.message + ']' : '')] : [],
      state: row ? (row.states.includes('underdefined') ? 'underdefined' : 'defined') : null,
      snapshot: reader.snapshot(),
    };
  }

  // ---------- features ----------

  /**
   * Choose a dialog option by its text (Extrude's New / Add / Remove, Boolean's Union / Subtract, ...).
   * Onshape sets its own default just after a dialog opens (Add when the sketch touches a part), which
   * can land after an early press, so the choice is checked and pressed again until it holds.
   */
  async function chooseOption(text) {
    const find = () => {
      const d = openDialog();
      return d && Array.from(d.querySelectorAll('*')).find(
        (e) => visible(e) && e.childElementCount === 0 && reader.text(e) === text,
      );
    };
    const chosen = () => {
      const el = find();
      const option = el && el.closest(SEL.paramOption);
      // Only an option seen active counts: a re-rendered dialog or an unknown control is not proof.
      return !!option && option.classList.contains(SEL.activeOptionClass);
    };
    for (let i = 0; i < 3; i++) {
      const el = find();
      if (!el) throw new Error('No option "' + text + '" in the open dialog');
      press(el);
      await sleep(500);
      if (chosen()) return text;
    }
    throw new Error('Option "' + text + '" did not stay chosen');
  }

  /**
   * Choose an option of the open dialog unless it is already the active one. Onshape opens a dialog on the
   * options used last (seen live: Extrude opened on Surface after a surface extrude), so a body type or
   * unit is set every time; pressing an active option is skipped because its text can be shared with a
   * field label.
   */
  async function ensureOption(option, onlyIfOffered = false) {
    const choices = () => inspectDialog().choices.filter((c) => c.options.includes(option));
    const active = () => choices().some((c) => c.active.includes(option));
    if (onlyIfOffered && !choices().length) return null;
    if (active()) return option;
    await chooseOption(option);
    if (!active()) throw new Error('The dialog did not take ' + option);
    return option;
  }

  // How Onshape names a picked row in a selection field. It can relabel a pick a moment after it
  // lands: "Origin" became "Vertex of Origin" live, and planes show as "Top plane".
  function entryName(entry) {
    return String(entry).replace(SEL.entryPrefixPattern, '').replace(SEL.entryPlaneSuffixPattern, '');
  }

  function sameEntry(entry, name) {
    return entry === name || entryName(entry) === entryName(name);
  }

  function entries(param) {
    return Array.from(param.querySelectorAll(SEL.selectionEntry)).map((e) => reader.text(e).replace(/\s*×$/, ''));
  }

  // Fields that take parts or surfaces, never features: their rows are looked for in the parts list first.
  const BODY_FIELDS = ['mergeScope', 'upToPart', 'entitiesToMirror', 'partsToSplit', 'booleanTools', 'booleanTargets', 'partsToHollow',
    'ribParts', 'thickenFaces', 'offsetFaces', 'bodiesToDelete'].map((k) => SEL.labels[k]);

  /**
   * Put feature-list or part-list rows into a dialog's selection field, and only those rows.
   * - The field is pressed until Onshape marks it as the one receiving picks.
   * - Rows already in the field are not pressed again (pressing a picked row removes it).
   * - Entries Onshape pre-filled from the current selection but that were not asked for are removed.
   * Planes show up as "<name> plane". Throws when a pick does not land.
   */
  async function pickInto(label, rows, { part = BODY_FIELDS.includes(label) } = {}) {
    const want = [].concat(rows);
    if (want.some((r) => typeof r !== 'string' || !r.trim()) || new Set(want).size !== want.length) {
      throw new Error('Expected distinct nonempty row names');
    }
    const param = dialogParam(label);
    const list = param.querySelector(SEL.selectionList) || param;
    const focused = () => !!param.querySelector('.' + SEL.selectionFocusClass) || param.classList.contains(SEL.selectionFocusClass);
    for (let i = 0; i < 3 && !focused(); i++) {
      press(list);
      await sleep(300);
    }
    const isWanted = (entry) => want.some((r) => sameEntry(entry, r));
    for (const e of Array.from(param.querySelectorAll(SEL.selectionEntry))) {
      if (!isWanted(reader.text(e).replace(/\s*×$/, ''))) {
        press(e.querySelector(SEL.selectionEntryDelete) || e);
        await sleep(300);
      }
    }
    for (const r of want) {
      const has = () => entries(param).some((e) => sameEntry(e, r));
      if (has()) continue;
      if (!focused()) throw new Error('Selection field did not receive focus');
      await onRow(r, async (target) => {
        if (!focused() || !param.isConnected) throw new Error('Selection field lost focus');
        press(target);
        // In a big Part Studio the page can be busy for 3 to 6 s after a pick (read live 2026-12-26 with 86 parts).
        if (!(await waitFor(has, 10000))) throw new Error('Picking "' + r + '" into ' + [].concat(label).join(' / ') + ' did not land');
      }, { part });
    }
    // Re-read the current field: a pick can replace the control or displace a previous pick. Right after a dialog opens
    // the picks were gone for 2.5 s and came back by themselves (read live 2026-12-26).
    await waitFor(() => {
      const now = entries(dialogParam(label));
      return now.length >= want.length && want.every((r) => now.some((e) => sameEntry(e, r)));
    }, 5000);
    const picked = entries(dialogParam(label));
    const unmatched = picked.slice();
    for (const r of want) {
      const index = unmatched.findIndex((e) => sameEntry(e, r));
      if (index < 0) throw new Error('Selection lost "' + r + '"');
      unmatched.splice(index, 1);
    }
    if (unmatched.length) throw new Error('Unexpected selections: ' + unmatched.join(', '));
    return picked;
  }

  function scalar(text) {
    const match = SEL.quantityPattern.exec(text.trim());
    if (!match) return null;
    const [kind, scale] = SEL.unitFactors[match[2] || ''];
    const amount = Number(match[1]) * scale;
    if (!Number.isFinite(amount) || (amount === 0 && /[1-9]/.test(match[1].split(/[eE]/)[0]))) {
      throw new Error('Dimension outside numeric range');
    }
    return { kind, amount };
  }

  function checkNumber(label, value) {
    // Read the current field. Changing the operation or scope can replace the original input.
    const input = dialogParam(label).querySelector(SEL.numberField);
    if (!input) throw new Error('Missing number field: ' + label);
    // Onshape writes the text escaped there: "#n > 2" is "#n &gt; 2" (read live 2027-01-01).
    const raw = (input.getAttribute(SEL.automationText) || input.value)
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    const expected = withUnits(value).trim();
    const prefix = label + ':';
    const actual = raw.trim().startsWith(prefix) ? raw.trim().slice(prefix.length).trim() : raw.trim();
    const a = scalar(expected);
    const b = scalar(actual);
    // Expressions are never evaluated. Only an unchanged literal can pass in that case.
    // A plain number is typed in the document's own unit, which Onshape then shows: compare the
    // shown number itself.
    const shown = a && b && a.kind === 'unitless' && b.kind !== 'unitless'
      ? Number(SEL.quantityPattern.exec(actual)[1]) : null;
    const same = shown !== null ? Math.abs(a.amount - shown) <= Math.abs(a.amount) * 1e-9
      : a && b ? a.kind === b.kind &&
      Math.abs(a.amount - b.amount) <= Math.abs(a.amount) * 1e-9 : expected === actual;
    if (!same) throw new Error('Field "' + label + '" did not retain ' + expected + ' (saw ' + raw + ')');
    return raw;
  }

  async function setNumber(label, value) {
    if (!(Number.isFinite(value) || (typeof value === 'string' && value.trim()))) {
      throw new Error('Expected a dimension for ' + label);
    }
    if (/^[+-]?(?:NaN|Infinity)\b/i.test(withUnits(value).trim())) throw new Error('Non-finite dimension');
    scalar(withUnits(value));
    const input = dialogParam(label).querySelector(SEL.numberField);
    if (!input) throw new Error('Field "' + label + '" has no number box');
    await setField(input, withUnits(value), { enter: false });
    // Onshape's read-back of the committed value, e.g. "Radius: 2 mm". A busy computer shows it later than the
    // 600 ms setField allows (seen live 2026-12-25, with other work running), so it is waited for.
    await waitFor(() => {
      try {
        checkNumber(label, value);
        return true;
      } catch {
        return false;
      }
    }, 2000);
    return checkNumber(label, value);
  }

  /** Onshape's preview notices that are showing now, as text. */
  function notices(since) {
    return Array.from(doc.querySelectorAll(SEL.noticeMessage))
      .filter(visible)
      .filter((e) => !since || since.get(e) !== reader.text(e))
      .map((e) => reader.text(e));
  }

  /** The bubbles showing now, to tell later ones apart: Onshape leaves a bubble up until it is dismissed. */
  function noticeMark() {
    return new Map(Array.from(doc.querySelectorAll(SEL.noticeMessage)).filter(visible).map((e) => [e, reader.text(e)]));
  }

  /**
   * Press the open dialog's direction arrow. Returns the arrow's icon before and after the press: the
   * Draft dialog's icon changes with its state, so a caller there can check that the press took.
   */
  async function flipDirection() {
    const use = directionArrow();
    if (!use) throw new Error('No direction arrow in the open dialog');
    const from = iconHref(use);
    press(use.parentElement.closest(SEL.iconButton) || use.parentElement);
    await sleep(1200);
    const after = directionArrow();
    return { from, to: after ? iconHref(after) : null };
  }

  const iconHref = (u) => u.getAttribute('href') || u.getAttribute('xlink:href');

  /** The open dialog's direction arrow (its <use>), or undefined. */
  function directionArrow() {
    const arrows = [SEL.flipDirectionIcon, SEL.oppositeDirectionIcon].concat(SEL.flipRotationIcons);
    const d = openDialog();
    return (d && Array.from(d.querySelectorAll('use')).find((u) => arrows.includes(iconHref(u)))) || undefined;
  }

  /**
   * Set the open dialog's direction, whatever it is now: the way New starts, or the other way. Onshape turns
   * the arrow by itself when Remove or Intersect is chosen (Thicken, read live 2026-12-25), so the operation
   * comes first and the arrow is read, not assumed. Returns true when it had to be pressed.
   */
  async function setDirection(opposite) {
    const want = opposite ? SEL.flipDirectionIcon : SEL.oppositeDirectionIcon;
    const now = directionArrow();
    if (!now) throw new Error('No direction arrow in the open dialog');
    if (iconHref(now) === want) return false;
    const { to } = await flipDirection();
    if (to !== want) throw new Error('The direction did not change when pressed (' + to + ')');
    return true;
  }

  async function selectSketch(sketch) {
    return onRow(sketch, async (label) => {
      press(label);
      await sleep(300);
      const selected = doc.querySelectorAll(SEL.listItem + '.' + SEL.selectedClass);
      if (selected.length !== 1 || !selected[0].classList.contains(SEL.userFeatureClass) ||
          reader.text(selected[0].querySelector(SEL.listItemName)) !== sketch) {
        return { ok: false, reason: 'Expected only the requested sketch to be selected', selectionBlocked: true };
      }
      return null;
    });
  }

  /** Why a regions option cannot be used, or null. Exported for tests. */
  function regionsProblem(regions) {
    if (regions === undefined) return null;
    if (!regions || !SEL.namedViews[regions.view] || !Array.isArray(regions.at) || !regions.at.length ||
        !regions.at.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) {
      return "regions needs { view: 'Top' | 'Front' | 'Right', at: [[u, v], ...] }";
    }
    // A second press on a region takes it out of the selection again.
    const keys = regions.at.map((p) => p.join());
    if (new Set(keys).size !== keys.length) return 'regions lists the same point twice';
    return null;
  }

  /** The profile entries are the whole sketch, or exactly `regionCount` regions of it. Exported for tests. */
  function profileFits(profile, sketch, regionCount) {
    if (regionCount) return profile.length === regionCount && profile.every((p) => p === SEL.sketchFacePrefix + sketch);
    return profile.length === 1 && (profile[0] === sketch || profile[0] === SEL.sketchFacesPrefix + sketch);
  }

  function checkExtrusion(sketch, operation, scopePicked, regionCount = 0) {
    const dialog = openDialog();
    if (!dialog) throw new Error('Extrude dialog closed during preview');
    if (operation) {
      const groups = Array.from(dialog.querySelectorAll(SEL.paramTabs)).filter(visible)
        .map((group) => Array.from(group.querySelectorAll(SEL.paramOption)).filter(visible))
        .filter((options) => options.some((option) => reader.text(option) === operation));
      const active = groups.length === 1 ? groups[0].filter((o) => o.classList.contains(SEL.activeOptionClass)) : [];
      if (active.length !== 1 || reader.text(active[0]) !== operation) {
        throw new Error('Extrude operation did not stay ' + operation);
      }
    }
    const field = dialogParam(SEL.extrudeProfiles);
    const profile = entries(field);
    if (!visible(field) || !profileFits(profile, sketch, regionCount)) {
      throw new Error('Expected ' + (regionCount ? regionCount + ' region(s) of' : 'only the requested extrusion profile') +
        ' "' + sketch + '", saw ' + profile.join(', '));
    }
    if (scopePicked.length) {
      const scope = dialogParam(SEL.labels.mergeScope);
      const current = entries(scope).sort();
      if (!visible(scope) || current.length !== scopePicked.length ||
          scopePicked.slice().sort().some((name, i) => current[i] !== name)) {
        throw new Error('Extrude merge scope changed during preview');
      }
    }
    return regionCount ? profile.slice() : profile[0];
  }

  /**
   * Extrude a sketch by name. operation: New, Add, Remove or Intersect. scope: parts the Add/Remove/Intersect
   * acts on (Onshape: "Merge scope"); a Remove without one fails with "No merge scope selected."
   * flip: true to extrude the other way. For Remove and Intersect, when Onshape's preview says the tools
   * and targets do not intersect, the direction is flipped once by itself (a sketch on a plane under a
   * part cuts away from it by default); ok stays false if the notice is still there.
   *
   * end: 'Blind' (the default, needs depth), 'Through all', 'Up to next', 'Up to part' or 'Up to face'.
   * upTo: the part's or surface's name for 'Up to part'; for 'Up to face', the face as sketchOnFace takes it,
   * { view, at: [u, v] }, pressed in that view before the dialog opens. symmetric: true extrudes both
   * ways about the sketch plane, for Blind (depth is the total) and Through all.
   *
   * regions: { view, at: [[u, v], ...] } extrudes only the sketch regions under those points instead of
   * the whole sketch, the way a user presses regions into the dialog: a boss from one loop of a sketch
   * that also holds the plate's outline, say. Points are in the view's plane mm, as sketchOnFace takes
   * them; each one must sit inside a different region and add one "Face of <sketch>" entry, so a press
   * that lands on a part's face or on a region already picked fails instead of extruding something else.
   */
  async function extrude({ sketch, depth, operation, scope, flip, end = 'Blind', upTo, symmetric, regions } = {}) {
    const regionProblem = regionsProblem(regions);
    if (regionProblem) return { ok: false, reason: regionProblem };
    if (regions && end === 'Up to face' && upTo && upTo.view !== regions.view) {
      return { ok: false, reason: 'regions and Up to face must be picked in the same view' };
    }
    if (!SEL.endTypes.includes(end)) return { ok: false, reason: 'end must be one of ' + SEL.endTypes.join(', ') };
    if (symmetric !== undefined && typeof symmetric !== 'boolean') return { ok: false, reason: 'symmetric must be true or false' };
    if (symmetric && end !== 'Blind' && end !== 'Through all') return { ok: false, reason: 'symmetric needs end Blind or Through all' };
    if (symmetric && flip) return { ok: false, reason: 'A symmetric extrude has no direction to flip' };
    if (end === 'Blind' && depth === undefined) return { ok: false, reason: 'A Blind extrude needs a depth' };
    if (end !== 'Blind' && depth !== undefined) return { ok: false, reason: 'Only a Blind extrude takes a depth' };
    if (end === 'Up to part' && (typeof upTo !== 'string' || !upTo.trim())) return { ok: false, reason: "Up to part needs upTo: the part's name" };
    if (end === 'Up to face' && !(upTo && SEL.namedViews[upTo.view] && Array.isArray(upTo.at) &&
        upTo.at.length === 2 && upTo.at.every(Number.isFinite))) {
      return { ok: false, reason: "Up to face needs upTo: { view: 'Top' | 'Front' | 'Right', at: [u, v] }" };
    }
    if (end !== 'Up to part' && end !== 'Up to face' && upTo !== undefined) return { ok: false, reason: 'upTo is only for Up to part and Up to face' };
    // The face's screen spot is measured first: calibrating opens and cancels a sketch, which would
    // not survive inside the Extrude dialog.
    // Regions are measured the same way, once: a second calibration would move the camera under the first.
    let faceSpot = null;
    let regionSpots = null;
    if (end === 'Up to face' || regions) {
      const view = regions ? regions.view : upTo.view;
      const aimed = await aimAt(view, end === 'Up to face' ? upTo.at : regions.at[0]);
      if (!aimed.ok) return aimed;
      if (end === 'Up to face') faceSpot = aimed.spot;
      if (regions) {
        regionSpots = regions.at.map((p) => toPx(aimed.look, p));
        if (!onCanvas(aimed.look, regionSpots, 40)) return { ok: false, reason: 'A region point is off the canvas in the ' + view + ' view' };
      }
    }
    // 'Up to part' takes a surface too, whose row is not in the page while its group is folded (seen live 2026-12-28).
    if (end === 'Up to part') await revealGroup(SEL.surfacesGroup);
    if (!(await clearSelection())) return selectionFailure();
    const before = mark();
    const partsBefore = await partCountNow();
    const seen = noticeMark();
    if (!regions) {
      const blocked = await selectSketch(sketch);
      if (blocked) return blocked;
    }
    await activate(SEL.tools.extrude);
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Extrude dialog did not open' };
    await sleep(500);
    await ensureOption(SEL.labels.bodySolid, true);
    if (regions) {
      // Each press must add exactly one entry naming this sketch; fill throws (and the dialog is
      // cancelled by the caller's guard) when a press picks a part's face or drops an earlier region.
      const face = SEL.sketchFacePrefix + sketch;
      try {
        await fill(SEL.extrudeProfiles, regionSpots.map((at) => ({ at, expect: face })));
      } catch (e) {
        // The field's candidate labels read as one list in fill's message; name the field once instead.
        throw new Error('A region point did not pick one region of ' + sketch + ' (each point must sit inside a ' +
          'different region of a shown sketch). ' + e.message.split(String(SEL.extrudeProfiles)).join('the profile field'));
      }
    }
    if (operation) await chooseOption(operation);
    if (end !== 'Blind') await fill(SEL.labels.endType, end);
    let target = [];
    if (end === 'Up to part') target = await fill(SEL.labels.upToPart, upTo);
    if (end === 'Up to face') target = await fill(SEL.labels.upToFace, { at: faceSpot });
    if (depth !== undefined) await setNumber(SEL.labels.depth, depth);
    if (symmetric) await fill(SEL.labels.symmetric, true);
    const scopePicked = scope ? await pickInto(SEL.labels.mergeScope, scope) : [];
    let flipped = false;
    if (flip) {
      await flipDirection();
      flipped = true;
    }
    await sleep(1200);
    const misses = () => notices(seen).some((n) => SEL.noIntersectPattern.test(n));
    if (!flip && !symmetric && (operation === 'Remove' || operation === 'Intersect') && misses()) {
      await flipDirection();
      flipped = true;
    }
    const notice = notices(seen);
    const missed = misses();
    const set = depth !== undefined ? checkNumber(SEL.labels.depth, depth) : null;
    if (end !== 'Blind') checkControl(SEL.labels.endType, end, 'list');
    if (symmetric) checkControl(SEL.labels.symmetric, true, 'checkbox');
    if (target.length) checkControl(end === 'Up to part' ? SEL.labels.upToPart : SEL.labels.upToFace, target, 'selection');
    const profilePicked = checkExtrusion(sketch, operation, scopePicked, regions ? regions.at.length : 0);
    await confirmDialog();
    // "New" must add a part. With no operation given Onshape picks one itself (Add when the extrude
    // touches an existing part), so the part count is not checked then.
    const result = await settle(
      before, 'Extrude', { depth: set, end, upTo: target, symmetric: !!symmetric, profilePicked, scopePicked, flipped, notice },
      operation === 'New' ? (b, a) => a > b : null, partsBefore,
    );
    if (missed) result.ok = false;
    return result;
  }

  /**
   * Hide every part and surface that shows, so that a line of a sketch can be picked with nothing in front of it.
   * restoreParts() shows them again, as after a sketch: that record outlives a reload of Ghost Draft.
   */
  async function hidePartsForPick(label) {
    const parts = await partVisibility();
    if (parts.size && !(await hideForSketch(label, parts, sketchParts()))) return false;
    return !parts.surfacesShow || hideSurfaces(label);
  }

  // The sketches hidden for a pick. On the page, as the hidden parts are, so that a new injection still knows them.
  const SKETCHES_KEY = '__ghostDraftHiddenSketches';
  const hiddenSketches = () => win[SKETCHES_KEY] || (win[SKETCHES_KEY] = []);

  /**
   * Hide or show one sketch with its row's menu: the eye of a sketch's row only comes with a real pointer (read live
   * 2026-12-27). True once the row reads as asked. Not with a dialog open, where a press on a row can go into its field.
   */
  async function setSketchShown(name, show) {
    if (openDialog()) return false;
    const done = await onRow(name, async (label) => {
      const as = () => isHidden(label.closest(SEL.listItem)) !== show;
      if (as()) return true;
      press(label, { button: 2 });
      const items = () => Array.from(doc.querySelectorAll(SEL.contextMenuItem)).filter(visible);
      const item = await waitFor(() => items().find((e) => reader.text(e) === (show ? SEL.menu.show : SEL.menu.hide)));
      // Only a sketch's menu speaks of the other sketches: nothing else is hidden here.
      if (!item || (!show && !items().some((e) => reader.text(e) === SEL.menu.hideOtherSketches))) {
        key('Escape');
        return false;
      }
      press(item.firstElementChild || item);
      return !!(await waitFor(as, 3000));
    });
    // The right press selected the row.
    return (await clearSelection()) && done;
  }

  /** Show the sketches hidden for a pick again. Returns those that are still hidden. */
  async function restoreSketches() {
    const left = [];
    for (const name of hiddenSketches()) {
      try {
        if (!(await setSketchShown(name, true))) left.push(name);
      } catch (e) {
        // A sketch gone from the list since has nothing to show.
        if (!(e instanceof MissingRow)) left.push(name);
      }
    }
    win[SKETCHES_KEY] = left;
    return left;
  }

  /**
   * Run pick() until it takes a line of the sketch: { picked, hidden }. A line of another sketch that lies on the same
   * spot is taken first (seen live 2026-12-27: a sketch on Right, edge-on along the axis in the Front view). What was picked names it,
   * so that sketch alone is hidden with hide(name) and the pick made again, for up to five of them. Exported for tests.
   */
  async function pickPast(sketch, pick, hide) {
    const hidden = [];
    for (;;) {
      const picked = await pick();
      if (picked.length === 1 && picked[0].endsWith(' of ' + sketch)) return { picked, hidden };
      const other = picked.length === 1 && SEL.edgeEntryPattern.test(picked[0]) ? picked[0].slice(picked[0].indexOf(' of ') + 4) : null;
      if (!other || hidden.includes(other) || hidden.length >= 5 || !(await hide(other))) {
        throw new Error('The axis has to be a line of ' + sketch + ', and the press took ' + picked.join(', ') +
          (hidden.length ? ', with ' + hidden.join(', ') + ' hidden' : ''));
      }
      hidden.push(other);
    }
  }

  /** Why a revolve with its axis given in mm cannot be run, or null. Exported for tests. */
  function revolveProblem({ sketch, axis, axisAt, axisLabel, operation = 'New', scope } = {}) {
    if (typeof sketch !== 'string' || !sketch.trim()) return 'sketch needs the name of the sketch with the half section';
    if (axisAt !== undefined || axisLabel !== undefined) return 'Give axis: { view, at } in mm or axisAt in px, not both';
    if (!axis || typeof axis !== 'object' || !SEL.namedViews[axis.view] || !Array.isArray(axis.at) || axis.at.length !== 2 || !finiteMm(...axis.at)) {
      return "axis needs { view, at: [u, v] }: a point on the axis line in the sketch's own mm, away from its ends, and the view that looks straight at the sketch, such as 'Front'";
    }
    return operationProblem({ operation, scope });
  }

  /**
   * Revolve a half section a full turn about a line of the same sketch, given in the sketch's mm:
   * revolve({ sketch: 'Section', axis: { view: 'Front', at: [0, 12] } }). The parts are hidden while the line is picked,
   * since the nearest thing under a press is taken, and what was picked has to be a line of that sketch. Another sketch
   * with a line there is hidden too, until the revolve is done. operation New (default) makes a part; Add, Remove and
   * Intersect need scope.
   */
  async function revolveAbout(opts) {
    const problem = revolveProblem(opts);
    if (problem) return { ok: false, reason: problem };
    // Left hidden by a run that was cut short.
    await restoreSketches();
    let result;
    try {
      result = await revolvePicked(opts);
    } finally {
      if (hiddenSketches().length) {
        if (openDialog()) await cancelDialog();
        const left = await restoreSketches();
        if (result) result.sketchesShown = !left.length;
      }
    }
    return result;
  }

  async function revolvePicked(opts) {
    const { sketch, axis, operation = 'New', scope } = opts;
    const aimed = await aimAt(axis.view, axis.at);
    if (!aimed.ok) return aimed;
    if (!(await clearSelection())) return selectionFailure();
    const before = mark();
    const partsBefore = await partCountNow();
    if (!Number.isInteger(partsBefore)) return { ok: false, reason: 'Cannot read the starting part count' };
    let axisPicked;
    let sketchesHidden;
    let partsShown;
    try {
      if (!(await hidePartsForPick('axis of ' + sketch))) return { ok: false, reason: 'Could not hide the parts to pick the axis' };
      const count = reader.featureCount();
      ({ picked: axisPicked, hidden: sketchesHidden } = await pickPast(sketch, async () => {
        const blocked = await selectSketch(sketch);
        if (blocked) throw new Error(blocked.reason);
        await activate(SEL.tools.revolve);
        if (!(await waitFor(() => openDialog()))) throw new Error('Revolve dialog did not open');
        await sleep(500);
        try {
          return await fill(SEL.labels.revolveAxis, { at: aimed.spot });
        } catch (e) {
          throw new Error('No axis line was picked at ' + JSON.stringify(axis.at) + ' in the ' + axis.view + ' view. ' + e.message);
        }
      }, async (other) => {
        await cancelDialog();
        if (!(await waitFor(() => reader.featureCount() === count, 5000)) || !(await clearSelection())) return false;
        // Noted before the press: a hide that takes longer than the wait is still undone.
        hiddenSketches().push(other);
        return setSketchShown(other, false);
      }));
    } finally {
      partsShown = await restoreParts();
    }
    const scopePicked = await setOperation(operation, scope);
    await keepOperation(operation);
    checkControl(SEL.labels.revolveAxis, axisPicked, 'selection');
    checkControl('operation', operation, 'choice');
    await confirmDialog();
    return settle(before, SEL.tools.revolve, { axisPicked, sketchesHidden, operation, scopePicked, partsShown }, partsFor(operation), partsBefore);
  }

  /**
   * Revolve a sketch a full turn about a line drawn in it: with axis: { view, at } in mm, see revolveAbout. axisAt is the
   * older way, a point in px from the viewport's centre. Onshape's default revolve type is a full turn.
   */
  async function revolve(opts = {}) {
    if (opts.axis !== undefined) return revolveAbout(opts);
    const { sketch, axisAt, axisLabel, operation, scope } = opts;
    if ((operation !== undefined && operation !== SEL.operations.newSolid) || scope !== undefined) {
      return { ok: false, reason: 'With axisAt only a new solid can be asked for: give axis: { view, at } in mm for Add, Remove or Intersect' };
    }
    if (!Array.isArray(axisAt) || axisAt.length !== 2 || !Number.isFinite(axisAt[0]) || !Number.isFinite(axisAt[1]) ||
        (axisLabel !== undefined && (typeof axisLabel !== 'string' || !axisLabel.trim()))) {
      return { ok: false, reason: 'Expected a finite revolve axis point and optional nonempty axis label' };
    }
    const point = { at: axisAt.slice(), expect: axisLabel };
    if (!(await clearSelection())) return selectionFailure();
    const before = mark();
    const partsBefore = await partCountNow();
    if (operation && !Number.isInteger(partsBefore)) return { ok: false, reason: 'Cannot verify starting part count' };
    const blocked = await selectSketch(sketch);
    if (blocked) return blocked;
    await activate(SEL.tools.revolve);
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Revolve dialog did not open' };
    // Onshape sets its own defaults just after the dialog opens; choose after that, as extrude does.
    await sleep(500);
    await ensureOption(SEL.labels.bodySolid, true);
    if (operation) await chooseOption(operation);
    const axisPicked = await fill(SEL.labels.revolveAxis, point);
    await sleep(400);
    checkControl(SEL.labels.revolveAxis, axisPicked, 'selection');
    if (operation) checkControl('operation', operation, 'choice');
    await confirmDialog();
    return settle(before, SEL.tools.revolve, { axisPicked }, operation ? (b, a) => a === b + 1 : null, partsBefore);
  }

  /** Why a mirror request cannot be run, or null. Exported for tests. */
  function mirrorProblem({ parts, features, plane, operation = 'New', scope } = {}) {
    if ((parts === undefined) === (features === undefined)) return 'Give parts or features to mirror, one of the two';
    if (!rowNames(parts === undefined ? features : parts, 1)) return (parts === undefined ? 'features' : 'parts') + ' needs a name or a list of different names';
    if (typeof plane !== 'string' || !plane.trim()) return "plane needs the name of a plane, such as 'Right'";
    if (features !== undefined) {
      return operation !== 'New' || scope !== undefined ? 'A mirrored feature adds or cuts as the feature itself does: no operation or scope' : null;
    }
    return operationProblem({ operation, scope: scope === undefined && operation === 'Add' ? parts : scope });
  }

  /**
   * Mirror about a plane, everything picked from the lists by name. mirror({ parts, plane }) makes a new part for each;
   * operation 'Add' joins the copy to scope, by default the mirrored part itself (half a part drawn, the other half
   * mirrored). mirror({ features, plane }) repeats features on the other side of their part: a boss, a cut, a fillet.
   * The type and the operation are set every time rather than trusted to be what the dialog opens with, and the picks are
   * read back before OK.
   */
  async function mirror(opts = {}) {
    const problem = mirrorProblem(opts);
    if (problem) return { ok: false, reason: problem };
    const { parts, features, plane, operation = 'New' } = opts;
    const names = [].concat(features === undefined ? parts : features);
    const scope = opts.scope === undefined && operation === 'Add' ? parts : opts.scope;
    const field = features === undefined ? SEL.labels.entitiesToMirror : SEL.labels.featuresToMirror;
    if (!(await clearSelection())) return selectionFailure();
    const before = mark();
    const partsBefore = await partCountNow();
    if (!Number.isInteger(partsBefore)) return { ok: false, reason: 'Cannot read the starting part count' };
    await activate(SEL.tools.mirror);
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Mirror dialog did not open' };
    await sleep(500);
    const type = await fill(SEL.labels.mirrorType, SEL.labels.mirrorTypes[features === undefined ? 'parts' : 'features']);
    const picked = await pickInto(field, names);
    const planePicked = await pickInto(SEL.labels.mirrorPlane, [plane]);
    // After the picks, as in bodyFromRows: a later pick could land in Merge scope.
    let scopePicked = [];
    if (features === undefined) {
      await ensureOption(operation);
      if (scope !== undefined) {
        await fill(SEL.labels.mergeWithAll, false);
        scopePicked = await pickInto(SEL.labels.mergeScope, [].concat(scope));
      }
    }
    await sleep(1000);
    checkControl(field, picked, 'selection');
    checkControl(SEL.labels.mirrorPlane, planePicked, 'selection');
    if (features === undefined) checkControl('operation', operation, 'choice');
    await confirmDialog();
    return settle(before, SEL.tools.mirror, { type, picked, planePicked, operation: features === undefined ? operation : undefined, scopePicked },
      features === undefined && operation === 'New' ? (b, a) => a === b + names.length : partsFor(features === undefined ? operation : 'Add'), partsBefore);
  }

  /**
   * Split parts with a plane or a surface, all picked from the lists by name: split({ parts: 'Body', surface: 'Seam' }).
   * The surface is used up unless keep is true. The part count must rise.
   */
  async function split({ parts, plane, surface, keep } = {}) {
    if (!rowNames(parts, 1)) return { ok: false, reason: 'parts needs the part to split, or a list of them' };
    if ((plane === undefined) === (surface === undefined) || !rowNames(plane === undefined ? surface : plane, 1)) {
      return { ok: false, reason: "Give plane or surface: the name of what to split with" };
    }
    if (keep !== undefined && (surface === undefined || typeof keep !== 'boolean')) return { ok: false, reason: 'keep is true or false, for a surface' };
    if (!(await clearSelection())) return selectionFailure();
    const before = mark();
    const partsBefore = await partCountNow();
    if (surface !== undefined && !(await revealGroup(SEL.surfacesGroup))) return { ok: false, reason: 'No Surfaces group to pick from in the parts list' };
    await activate(SEL.tools.split);
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Split dialog did not open' };
    await sleep(500);
    const picked = await pickInto(SEL.labels.partsToSplit, parts);
    const toolPicked = await pickInto(SEL.labels.splitTool, surface === undefined ? plane : surface, { part: surface !== undefined });
    await setKeep(keep);
    await confirmDialog();
    return settle(before, 'Split', { picked, toolPicked }, (b, a) => a > b, partsBefore);
  }

  /**
   * Boolean the named parts. operation: Union, Subtract or Intersect. offset (Subtract only) takes that much more away all
   * round: the printing gap between two parts that fit in each other, which then follows both. keep: true leaves the tool
   * parts in place.
   */
  async function boolean({ parts, operation = 'Union', targets, offset, keep = false }) {
    if (offset !== undefined && (operation !== 'Subtract' || !isSize(offset))) return { ok: false, reason: 'offset is for Subtract, and needs ' + SIZE };
    if (!(await clearSelection())) return selectionFailure();
    const before = mark();
    const partsBefore = await partCountNow();
    await activate(SEL.tools.boolean);
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Boolean dialog did not open' };
    await sleep(500);
    if (operation !== 'Union') await chooseOption(operation);
    const picked = await pickInto(SEL.labels.booleanTools, parts);
    const targetPicked = targets ? await pickInto(SEL.labels.booleanTargets, targets) : [];
    const gap = offset === undefined ? {} : {
      offset: [await fill(SEL.labels.booleanOffset, true), await fill(SEL.labels.booleanOffsetAll, true), await setNumber(SEL.labels.offsetDistance, offset)].pop(),
    };
    await setKeep(keep);
    await confirmDialog();
    return settle(
      before, 'Boolean', { picked, targetPicked, ...gap },
      operation === 'Union' && !keep ? (b, a) => a < b : null, partsBefore,
    );
  }

  /**
   * True for a size a feature dialog can take: a positive number of mm, or text with a variable in it ("#r",
   * "#wall / 2"), typed as it is, so the feature follows the variable. Other text is refused: "5" would be five of
   * whatever unit the document uses.
   */
  const isSize = (v) => (typeof v === 'number' ? Number.isFinite(v) && v > 0 : typeof v === 'string' && /#[A-Za-z_]/.test(v));
  const SIZE = 'a positive number of mm or text with a variable, such as "#r"';

  /** Why an edges option cannot be used, or null. Exported for tests. */
  function edgesProblem(edges) {
    if (!edges || !lookFrom(edges.view) || !Array.isArray(edges.at) || !edges.at.length ||
        !edges.at.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) {
      return "edges needs { view: 'Top' | 'Front' | 'Right' | 'Bottom' | 'Back' | 'Left', at: [[u, v], ...] }";
    }
    // A second press on an edge takes it out of the selection again.
    const keys = edges.at.map((p) => p.join());
    if (new Set(keys).size !== keys.length) return 'edges lists the same point twice';
    return null;
  }

  /**
   * Why the edges of a fillet or chamfer (or the faces of a shell), from one view or a list of views, cannot be used, or
   * null. Exported for tests.
   */
  function edgeViewsProblem(edges, what = 'edge') {
    const groups = [].concat(edges);
    const bad = groups.length ? groups.map(edgesProblem).find(Boolean) : edgesProblem(null);
    if (bad) return bad.replace(/^edges/, what + 's') + (Array.isArray(edges) ? ' for each view' : '');
    if (new Set(groups.map((g) => g.view)).size !== groups.length) return what + 's names a view twice: put all its points in one at';
    return null;
  }

  /**
   * One Fillet or Chamfer feature on several edges (or a Shell on several faces, with what = 'face'), picked the way
   * a user does: each edge is pressed in a
   * named view at a point on it, given in that view's plane mm (as sketchOnFace takes points). With edges from several
   * views, each view is measured first and the view is turned between the picks, which the view cube has to show
   * (turnTo): a press in the wrong view would round another edge. Each view is
   * calibrated once, every press must add exactly one "Edge of …" entry (a vertex, a face or an edge
   * already picked fails, and the dialog is cancelled), and the entries are read back before OK. In a
   * view, Onshape should pick the edge nearest the camera where two overlap (not verified live).
   */
  async function edgeFeature(toolName, label, edges, setUp, what = 'edge') {
    const problem = edgeViewsProblem(edges, what);
    if (problem) return { ok: false, reason: problem };
    const groups = [].concat(edges);
    const looks = [];
    for (const { view, at } of groups) {
      const aimed = await aimAt(view, at[0]);
      if (!aimed.ok) return aimed;
      const px = at.map((p) => toPx(aimed.look, p));
      if (!onCanvas(aimed.look, px, 40)) return { ok: false, reason: (what === 'edge' ? 'An edge' : 'A face') + ' point is off the canvas in the ' + view + ' view' };
      const face = groups.length > 1 ? await cubeFace() : null;
      if (groups.length > 1 && (!face || looks.some((l) => sameFace(l.face, face)))) {
        return { ok: false, reason: 'The view cube could not be read, so a turned view cannot be checked: use one feature for each view' };
      }
      // The view measured last still shows, so its edges go first.
      looks.unshift({ view, px, face });
    }
    const spots = looks.flatMap(({ view, px, face }, n) => px.map((at, i) => ({ at, turn: n && !i ? () => turnTo(view, face) : undefined })));
    if (!(await clearSelection())) return selectionFailure();
    const before = mark();
    const partsBefore = await partCountNow();
    await activate(toolName);
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: toolName + ' dialog did not open' };
    await sleep(500);
    // A shell of a whole part has no field for faces.
    if (what === 'face') await fill(SEL.labels.hollow, false);
    let picked;
    try {
      picked = await fill(label, spots);
    } catch (e) {
      throw new Error((/^The view did not turn/.test(e.message) ? '' : (what === 'edge' ? 'An edge' : 'A face') + ' point did not pick one new ' + what + '. ') + e.message);
    }
    const entry = what === 'edge' ? SEL.edgeEntryPattern : SEL.faceEntryPattern;
    if (picked.length !== spots.length || !picked.every((p) => entry.test(p))) {
      throw new Error('Expected ' + spots.length + ' ' + what + '(s) in ' + label + ', saw ' + picked.join(', '));
    }
    const set = await setUp();
    await sleep(800);
    const now = entries(dialogParam(label));
    if (now.length !== picked.length || now.some((p, i) => p !== picked[i])) {
      throw new Error(label + ' changed while the dialog was set up: ' + now.join(', '));
    }
    await confirmDialog();
    // A fillet, chamfer or shell changes a part, never the part count.
    return settle(before, toolName, { [what + 's']: picked, ...set }, (b, a) => a === b, partsBefore);
  }

  /**
   * Fillet with a typed radius, a number of mm or text with a variable ("#r"). edges: { view, at: [[u, v], ...] }, or a list of
   * these for several views, picks every edge into one feature (see edgeFeature). The older edgesAt: [[dx, dy], ...] presses viewport px from the centre, unchecked.
   */
  async function fillet({ edges, edgesAt, radius } = {}) {
    if (edges !== undefined) {
      if (edgesAt !== undefined) return { ok: false, reason: 'Give edges or edgesAt, not both' };
      if (!isSize(radius)) return { ok: false, reason: 'radius must be ' + SIZE };
      return edgeFeature(SEL.tools.fillet, SEL.labels.entitiesToFillet, edges,
        async () => ({ radius: await setNumber(SEL.labels.radius, radius) }));
    }
    if (!(await clearSelection())) return selectionFailure();
    const before = mark();
    await activate(SEL.tools.fillet);
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Fillet dialog did not open' };
    const vp = viewport();
    for (const p of edgesAt) await pressCanvas(vp, p[0], p[1]);
    const set = await setNumber(SEL.labels.radius, radius);
    await confirmDialog();
    return settle(before, 'Fillet', { radius: set });
  }

  /** Why a pattern request cannot be run, or null. Exported for tests. */
  function patternProblem({ of, type = 'part', along, count }, field) {
    const names = [].concat(of === undefined ? [] : of);
    if (!names.length || !names.every((n) => typeof n === 'string' && n.trim())) {
      return 'of needs the name of a part or feature, or a list of them';
    }
    if (!SEL.labels.patternTypes[type]) return "type must be 'part' or 'feature'";
    if (!(Number.isInteger(count) && count >= 2)) return 'count must be a whole number of instances, 2 or more (the original counts)';
    const bad = edgesProblem(along);
    if (bad || along.at.length !== 1) return field + " needs { view: 'Top' | 'Front' | 'Right', at: [u, v] } as one point on an edge";
    return null;
  }

  /**
   * One Linear or Circular pattern feature. `of` names the parts (type 'part') or features (type
   * 'feature') to repeat, picked from the lists; the direction or axis is an edge pressed in a named view
   * at a point in that view's plane mm, as fillet's edges are, and must read "Edge of …". The instance
   * count includes the original, and can be a variable ('#teeth'). A part pattern must add (count - 1) parts for each part patterned; a
   * feature pattern changes a part, so the part count must stay the same.
   */
  async function patternFeature(toolName, axisLabel, given, setUp) {
    // A count can be a variable, as in a sketch's pattern; only the count, as spacing is no field of these.
    const worked = await resolvePattern({ count: given.count });
    if (worked.problem) return { ok: false, reason: worked.problem };
    const opts = Object.assign({}, given, { count: worked.options.count });
    const type = opts.type || 'part';
    const along = opts.direction || opts.axis;
    const at = along && Array.isArray(along.at) && Array.isArray(along.at[0]) ? along.at : along && [along.at];
    const pick = along && { view: along.view, at };
    const problem = patternProblem({ ...opts, type, along: pick }, opts.direction ? 'direction' : 'axis');
    if (problem) return { ok: false, reason: problem };
    const names = [].concat(opts.of);
    const aimed = await aimAt(pick.view, pick.at[0]);
    if (!aimed.ok) return aimed;
    const spot = toPx(aimed.look, pick.at[0]);
    if (!(await clearSelection())) return selectionFailure();
    const before = mark();
    const partsBefore = await partCountNow();
    if (!Number.isInteger(partsBefore)) return { ok: false, reason: 'Cannot read the starting part count' };
    await activate(toolName);
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: toolName + ' dialog did not open' };
    await sleep(500);
    const typeSet = await fill(SEL.labels.patternType, SEL.labels.patternTypes[type]);
    await sleep(500);
    const of = await pickInto(SEL.labels.entitiesToPattern, names);
    let edge;
    try {
      edge = await fill(axisLabel, [{ at: spot }]);
    } catch (e) {
      throw new Error('The ' + axisLabel + ' point did not pick one edge. ' + e.message);
    }
    if (edge.length !== 1 || !SEL.edgeEntryPattern.test(edge[0])) throw new Error('Expected an edge in ' + axisLabel + ', saw ' + edge.join(', '));
    const set = await setUp();
    const count = await setNumber(SEL.labels.instanceCount, String((worked.options.typed || opts).count));
    let flipped = false;
    if (opts.opposite) {
      await flipDirection();
      flipped = true;
    }
    await sleep(1000);
    const nowOf = entries(dialogParam(SEL.labels.entitiesToPattern)).sort();
    const nowEdge = entries(dialogParam(axisLabel));
    if (nowOf.length !== of.length || of.slice().sort().some((n, i) => nowOf[i] !== n) ||
        nowEdge.length !== 1 || nowEdge[0] !== edge[0]) {
      throw new Error('The pattern\'s picks changed while it was set up: ' + nowOf.join(', ') + ' / ' + nowEdge.join(', '));
    }
    await confirmDialog();
    const added = type === 'part' ? (opts.count - 1) * names.length : 0;
    return settle(before, toolName, { type: typeSet, of, edge: edge[0], count, flipped, ...set },
      (b, a) => a === b + added, partsBefore);
  }

  /**
   * Linear pattern: linearPattern({ of: 'Part 9', direction: { view: 'Top', at: [u, v] }, distance: 30, count: 3 }).
   * distance is the spacing between instances, and like count can be a variable ('#pitch'); opposite: true flips the direction.
   */
  async function linearPattern(opts = {}) {
    if (opts.axis !== undefined) return { ok: false, reason: 'A linear pattern takes direction, not axis' };
    if (!isSize(opts.distance)) return { ok: false, reason: 'distance must be a positive number of mm, or text with a variable, such as "#gap"' };
    return patternFeature(SEL.tools.linearPattern, SEL.labels.patternDirection, opts,
      async () => ({ distance: await setNumber(SEL.labels.distance, opts.distance) }));
  }

  /**
   * Circular pattern about an axis edge (a circular edge's centre line, or a straight edge):
   * circularPattern({ of: 'Part 7', axis: { view: 'Top', at: [u, v] }, count: 4 }) spreads 4 instances
   * evenly over 360 degrees; angle (degrees, default 360) narrows the spread.
   */
  async function circularPattern(opts = {}) {
    if (opts.direction !== undefined) return { ok: false, reason: 'A circular pattern takes axis, not direction' };
    const angle = opts.angle === undefined ? 360 : opts.angle;
    if (!(Number.isFinite(angle) && angle > 0 && angle <= 360)) return { ok: false, reason: 'angle must be more than 0 and at most 360 degrees' };
    return patternFeature(SEL.tools.circularPattern, SEL.labels.patternAxis, opts,
      async () => ({ angle: await setNumber(SEL.labels.angle, angle + ' deg') }));
  }

  /** Why a draft request cannot be run, or null. Exported for tests. */
  function draftProblem({ faces, neutral = 'Top', angle } = {}) {
    const bad = edgesProblem(faces);
    if (bad) return bad.replace(/^edges/, 'faces');
    if (typeof neutral !== 'string' || !neutral.trim()) return "neutral needs the name of a plane, such as 'Top'";
    if (!(Number.isFinite(angle) && angle > 0 && angle < 90)) return 'angle must be more than 0 and less than 90 degrees';
    return null;
  }

  /**
   * Draft (neutral plane mode): draft({ faces: { view: 'Front', at: [[u, v], ...] }, neutral: 'Top', angle: 5 }).
   * Each face is pressed in a named view at a point in that view's plane mm and must read "Face of …"; the
   * neutral plane is a plane's row in the feature list ('Top' by default). Side faces are seen edge-on from
   * above, so they are picked from Front or Right. opposite: true flips the pull direction. The picks are
   * read back before OK, and the part count must not change.
   */
  async function draft(opts = {}) {
    const { faces, neutral = 'Top', angle, opposite } = opts;
    const problem = draftProblem({ faces, neutral, angle });
    if (problem) return { ok: false, reason: problem };
    const aimed = await aimAt(faces.view, faces.at[0]);
    if (!aimed.ok) return aimed;
    const spots = faces.at.map((p) => toPx(aimed.look, p));
    if (!onCanvas(aimed.look, spots, 40)) return { ok: false, reason: 'A face point is off the canvas in the ' + faces.view + ' view' };
    if (!(await clearSelection())) return selectionFailure();
    const before = mark();
    const partsBefore = await partCountNow();
    if (!Number.isInteger(partsBefore)) return { ok: false, reason: 'Cannot read the starting part count' };
    await activate(SEL.tools.draft);
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Draft dialog did not open' };
    await sleep(500);
    // The mode's option shares its text with the Neutral plane field's label, so it is pressed only when
    // another mode is active.
    const modes = inspectDialog().choices.find((c) => c.options.includes(SEL.labels.draftPartingMode));
    if (!modes) throw new Error('No Neutral plane / Parting line choice in the Draft dialog');
    if (!modes.active.includes(SEL.labels.draftNeutralMode)) await chooseOption(SEL.labels.draftNeutralMode);
    const plane = await pickInto(SEL.labels.neutralPlane, [neutral]);
    let picked;
    try {
      picked = await fill(SEL.labels.entitiesToDraft, spots.map((at) => ({ at })));
    } catch (e) {
      throw new Error('A face point did not pick one new face. ' + e.message);
    }
    if (picked.length !== spots.length || !picked.every((p) => SEL.faceEntryPattern.test(p))) {
      throw new Error('Expected ' + spots.length + ' face(s) in ' + SEL.labels.entitiesToDraft + ', saw ' + picked.join(', '));
    }
    const set = await setNumber(SEL.labels.draftAngle, angle + ' deg');
    let flipped = false;
    if (opposite) {
      const { from, to } = await flipDirection();
      if (to === from) throw new Error('Opposite direction did not change when pressed (' + from + ')');
      flipped = true;
    }
    await sleep(1000);
    const nowPlane = entries(dialogParam(SEL.labels.neutralPlane));
    const nowFaces = entries(dialogParam(SEL.labels.entitiesToDraft));
    if (nowPlane.length !== 1 || nowPlane[0] !== plane[0] ||
        nowFaces.length !== picked.length || nowFaces.some((p, i) => p !== picked[i])) {
      throw new Error('The draft\'s picks changed while it was set up: ' + nowPlane.join(', ') + ' / ' + nowFaces.join(', '));
    }
    await confirmDialog();
    return settle(before, SEL.tools.draft, { neutral: plane[0], faces: picked, angle: set, flipped },
      (b, a) => a === b, partsBefore);
  }

  /** Why a hole request cannot be run, or null. Exported for tests. */
  function holeProblem({ points, diameter, end = 'Through all', depth, scope, counterbore, countersink } = {}) {
    const bad = edgesProblem(points);
    if (bad) return bad.replace(/^edges/, 'points');
    if (!isSize(diameter)) return 'diameter must be ' + SIZE;
    if (!SEL.labels.holeEnds.includes(end)) return 'end must be ' + SEL.labels.holeEnds.map((e) => "'" + e + "'").join(' or ');
    if (end === 'Blind' && !isSize(depth)) return 'A Blind hole needs a depth: ' + SIZE;
    if (end !== 'Blind' && depth !== undefined) return 'Only a Blind hole takes a depth';
    if (scope !== undefined) {
      const names = [].concat(scope);
      if (!names.length || !names.every((n) => typeof n === 'string' && n.trim())) return 'scope needs a part name or a list of them';
    }
    if (counterbore !== undefined && countersink !== undefined) return 'A hole takes counterbore or countersink, not both';
    // Two sizes can be compared only when both are numbers; Onshape judges the rest.
    const over = (d, than) => isSize(d) && (typeof d !== 'number' || typeof than !== 'number' || d > than);
    if (counterbore !== undefined) {
      const { diameter: d, depth: h } = counterbore || {};
      if (!over(d, diameter)) return 'counterbore.diameter must be larger than the hole: ' + SIZE;
      if (!isSize(h)) return 'counterbore.depth must be ' + SIZE;
      if (end === 'Blind' && typeof h === 'number' && typeof depth === 'number' && h >= depth) return 'counterbore.depth must be less than the hole depth';
    }
    if (countersink !== undefined) {
      const { diameter: d, angle } = countersink || {};
      if (!over(d, diameter)) return 'countersink.diameter must be larger than the hole: ' + SIZE;
      if (!(Number.isFinite(angle) && angle > 0 && angle < 180)) return 'countersink.angle must be more than 0 and less than 180 degrees';
    }
    return null;
  }

  /**
   * Simple metric holes: hole({ points: { view: 'Top', at: [[u, v], ...] }, diameter: 5, end: 'Through all' }).
   * Each point is a sketch point or a circle's centre in a shown sketch, pressed in a named view at its
   * position in that view's plane mm, and must read "Vertex of …". Metric and Simple are chosen every time
   * (Onshape opens on the last ones used). end is 'Through all' (default) or 'Blind' with depth. Onshape fills
   * Merge scope with the part under the points; scope, when given, must match it. opposite: true flips the
   * hole's direction. counterbore: { diameter, depth } or countersink: { diameter, angle } (degrees) makes
   * that style instead of Simple; every size is typed, a number of mm or text with a variable ("#hole_d"). The picks are read back before OK, and the part count
   * must not change.
   */
  async function hole(opts = {}) {
    const { points, diameter, end = 'Through all', depth, scope, opposite, counterbore, countersink } = opts;
    const problem = holeProblem({ points, diameter, end, depth, scope, counterbore, countersink });
    if (problem) return { ok: false, reason: problem };
    const aimed = await aimAt(points.view, points.at[0]);
    if (!aimed.ok) return aimed;
    const spots = points.at.map((p) => toPx(aimed.look, p));
    if (!onCanvas(aimed.look, spots, 40)) return { ok: false, reason: 'A hole point is off the canvas in the ' + points.view + ' view' };
    if (!(await clearSelection())) return selectionFailure();
    const before = mark();
    const partsBefore = await partCountNow();
    if (!Number.isInteger(partsBefore)) return { ok: false, reason: 'Cannot read the starting part count' };
    await activate(SEL.tools.hole);
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Hole dialog did not open' };
    await sleep(500);
    const active = (option) => inspectDialog().choices.some((c) => c.options.includes(option) && c.active.includes(option));
    if (!active(SEL.labels.holeMetric)) await chooseOption(SEL.labels.holeMetric);
    const style = counterbore ? SEL.labels.holeStyles[1] : countersink ? SEL.labels.holeStyles[2] : SEL.labels.holeSimple;
    if (!active(style)) await chooseOption(style);
    if (!active(SEL.labels.holeMetric) || !active(style)) throw new Error('The Hole dialog did not take Metric and ' + style);
    let picked;
    try {
      picked = await fill(SEL.labels.holePoints, spots.map((at) => ({ at })));
    } catch (e) {
      throw new Error('A hole point did not pick one sketch point. ' + e.message);
    }
    if (picked.length !== spots.length || !picked.every((p) => SEL.vertexEntryPattern.test(p))) {
      throw new Error('Expected ' + spots.length + ' sketch point(s) in ' + SEL.labels.holePoints + ', saw ' + picked.join(', '));
    }
    const set = { diameter: await setNumber(SEL.labels.diameter, diameter) };
    set.end = await fill(SEL.labels.termination, end);
    if (end === 'Blind') set.depth = await setNumber(SEL.labels.depth, depth);
    set.style = style;
    // The style's sizes go in last, and are typed again if they change: Onshape works out its own defaults
    // for them from the hole's other settings a moment later (seen live: a typed counterbore diameter of
    // 8 mm read back as 101.6 mm).
    const styleSizes = counterbore
      ? [[SEL.labels.counterboreDiameter, counterbore.diameter], [SEL.labels.counterboreDepth, counterbore.depth]]
      : countersink ? [[SEL.labels.countersinkDiameter, countersink.diameter], [SEL.labels.countersinkAngle, countersink.angle + ' deg']]
        : [];
    const typeSizes = async () => {
      const read = [];
      for (const [label, v] of styleSizes) {
        let got = null;
        for (let i = 0; i < 3 && got === null; i++) {
          if (i) await sleep(1200);
          try {
            got = await setNumber(label, v);
          } catch (e) {
            if (i === 2) throw e;
          }
        }
        read.push(got);
      }
      return read;
    };
    const sizesRead = () => styleSizes.map(([label, v]) => checkNumber(label, v));
    if (styleSizes.length) {
      for (let round = 0; ; round++) {
        await typeSizes();
        await sleep(1500);
        try {
          set[counterbore ? 'counterbore' : 'countersink'] = sizesRead();
          break;
        } catch (e) {
          if (round === 2) throw e;
        }
      }
    }
    let flipped = false;
    if (opposite) {
      const { from, to } = await flipDirection();
      if (to === from) throw new Error('Opposite direction did not change when pressed (' + from + ')');
      flipped = true;
    }
    await sleep(1000);
    let merged = entries(dialogParam(SEL.labels.mergeScope));
    // Onshape fills this in when the points are picked and the hole then points at a part. Turned round afterwards,
    // it stays empty (seen live 2026-12-25), so the part that was asked for is picked.
    if (!merged.length && scope !== undefined) {
      await pickInto(SEL.labels.mergeScope, [].concat(scope));
      merged = entries(dialogParam(SEL.labels.mergeScope));
    }
    if (!merged.length) {
      throw new Error('Merge scope stayed empty: no part lies the way the hole goes. Give scope, and opposite: true when the part is on the other side');
    }
    if (scope !== undefined) {
      const want = [].concat(scope).slice().sort();
      const have = merged.slice().sort();
      if (want.length !== have.length || want.some((n, i) => !sameEntry(have[i], n))) {
        throw new Error('Merge scope is ' + merged.join(', ') + ', not ' + want.join(', '));
      }
    }
    if (styleSizes.length) sizesRead();
    const nowPoints = entries(dialogParam(SEL.labels.holePoints));
    if (nowPoints.length !== picked.length || nowPoints.some((p, i) => p !== picked[i])) {
      throw new Error('The hole\'s points changed while it was set up: ' + nowPoints.join(', '));
    }
    await confirmDialog();
    return settle(before, (f) => f.type === SEL.holeFeatureType, { points: picked, scope: merged, ...set, flipped },
      (b, a) => a === b, partsBefore);
  }

  /** Names for a field of rows, or null when they cannot be used. */
  function rowNames(value, min) {
    const names = [].concat(value === undefined ? [] : value);
    if (names.length < min || !names.every((n) => typeof n === 'string' && n.trim())) return null;
    return new Set(names).size === names.length ? names : null;
  }

  const BODY_OPERATIONS = ['New', 'Add', 'Remove', 'Intersect'];

  /** Why an operation and scope for a loft, sweep or thicken cannot be used, or null. */
  function operationProblem({ operation = 'New', scope } = {}) {
    if (!BODY_OPERATIONS.includes(operation)) return 'operation must be one of ' + BODY_OPERATIONS.join(', ');
    if (operation === 'New') return scope === undefined ? null : 'scope is for Add, Remove or Intersect: the parts to merge with or cut';
    return rowNames(scope, 1) ? null : operation + ' needs scope: a part name or a list of different part names';
  }

  /**
   * How the part count must move for an operation: New adds one, Add and Intersect keep it (the body joins
   * or trims the parts it meets), Remove keeps it or raises it (a cut can split a part in two).
   */
  const partsFor = (operation = 'New') => operation === 'New' ? (b, a) => a === b + 1
    : operation === 'Remove' ? (b, a) => a >= b : (b, a) => a === b;

  /**
   * Choose Solid (when the dialog offers it) and the operation, then pick the scope parts into Merge scope.
   * Returns the scope as picked.
   */
  async function setOperation(operation = 'New', scope) {
    await ensureOption(SEL.labels.bodySolid, true);
    await ensureOption(operation);
    return scope === undefined ? [] : pickInto(SEL.labels.mergeScope, [].concat(scope));
  }

  /**
   * Wait for the preview, and choose New once more when Onshape changed it: a new body that touches a part turns the
   * operation to Add by itself a moment after the picks (read live 2026-12-25, a sweep). The check before OK decides.
   */
  async function keepOperation(operation = 'New') {
    await sleep(1500);
    if (operation !== 'New') return;
    const active = () => inspectDialog().choices.some((c) => c.options.includes(operation) && c.active.includes(operation));
    if (active()) return;
    await ensureOption(operation);
    await sleep(1500);
  }

  /** Why a loft or sweep request cannot be run, or null. Exported for tests. */
  function bodyProblem(kind, { profiles, path, operation, scope, surface } = {}) {
    const op = operationProblem({ operation, scope });
    if (op) return op;
    if (surface !== undefined && (kind !== 'sweep' || typeof surface !== 'boolean')) return 'surface is true or false, for a sweep';
    if (surface && (operation !== undefined || scope !== undefined)) return 'A swept surface takes no operation or scope';
    if (kind === 'loft') {
      if (!rowNames(profiles, 2)) return 'profiles needs two or more different sketch names, in order';
      if (path !== undefined) return 'A loft takes profiles, not path';
    } else {
      if (!rowNames(profiles, 1)) return 'profiles needs a sketch name or a list of them';
      if (typeof path !== 'string' || !path.trim()) return 'path needs the name of the sketch that holds the path';
      if ([].concat(profiles).includes(path)) return 'The path must be in a different sketch from the profile';
    }
    return null;
  }

  /**
   * A Solid body from rows of the feature list: each [label, names] field gets exactly those rows (a sketch
   * lands as "Faces of Sketch 17"), every field is read back before OK, and the part count must move as the
   * operation should (partsFor). operation New (default), Add, Remove or Intersect; scope the parts it
   * meets, picked into Merge scope.
   */
  async function bodyFromRows(toolName, fields, { operation = 'New', scope } = {}) {
    if (!(await clearSelection())) return selectionFailure();
    const before = mark();
    const partsBefore = await partCountNow();
    if (!Number.isInteger(partsBefore)) return { ok: false, reason: 'Cannot read the starting part count' };
    await activate(toolName);
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: toolName + ' dialog did not open' };
    await sleep(500);
    const picked = {};
    for (const [label, names] of fields) picked[label] = await pickInto(label, names);
    // After the profiles: choosing Add, Remove or Intersect first can let a later pick land in Merge scope.
    const scopePicked = await setOperation(operation, scope);
    await keepOperation(operation);
    for (const [label, names] of fields) {
      const now = entries(dialogParam(label));
      if (now.length !== names.length || names.some((n, i) => !sameEntry(now[i], n))) {
        throw new Error(label + ' changed while the dialog was set up: ' + now.join(', '));
      }
    }
    checkControl('operation', operation, 'choice');
    await confirmDialog();
    return settle(before, toolName, { picked, operation, scopePicked }, partsFor(operation), partsBefore);
  }

  /**
   * Loft through two or more profile sketches, in order: loft({ profiles: ['Sketch 17', 'Sketch 18'] }).
   * A Solid body; the profiles are rows of the feature list. operation New (default) makes a part; Add,
   * Remove and Intersect need scope, the part or parts to work on.
   */
  async function loft(opts = {}) {
    const problem = bodyProblem('loft', opts);
    if (problem) return { ok: false, reason: problem };
    return bodyFromRows(SEL.tools.loft, [[SEL.labels.loftProfiles, [].concat(opts.profiles)]], opts);
  }

  /**
   * Sweep a profile sketch along the curves of a path sketch: sweep({ profiles: 'Sketch 19', path: 'Sketch 20' }).
   * A Solid body; both are rows of the feature list. operation and scope as for loft. surface: true sweeps the profile's
   * open curves into a surface instead, along the whole path wherever the profile stands on it: an arc along an arc is a
   * surface curved both ways.
   */
  async function sweep(opts = {}) {
    const problem = bodyProblem('sweep', opts);
    if (problem) return { ok: false, reason: problem };
    if (opts.surface) {
      return makeSurface(SEL.tools.sweep, async () => {
        const profiles = await pickInto(SEL.labels.sweepCurves, opts.profiles);
        const path = await pickInto(SEL.labels.sweepPath, opts.path);
        // A profile part of the way along went one way only, half the path (seen live 2026-12-28).
        await fill(SEL.labels.sweepFullPath, true);
        return { profiles, path };
      }, () => {
        checkRows(SEL.labels.sweepCurves, opts.profiles);
        checkRows(SEL.labels.sweepPath, opts.path);
      });
    }
    return bodyFromRows(SEL.tools.sweep, [
      [SEL.labels.sweepProfiles, [].concat(opts.profiles)],
      [SEL.labels.sweepPath, [opts.path]],
    ], opts);
  }

  /** The heading row of a group below the parts ("Surfaces (1)"), or null when it is not rendered. */
  function groupHeading(name) {
    return Array.from(doc.querySelectorAll('.' + SEL.notSelectableClass)).find((el) => {
      const m = SEL.groupHeadingPattern.exec(reader.text(el.querySelector(SEL.listItemName)));
      return !!m && m[1] === name;
    }) || null;
  }

  /** Whether the group whose heading is in the page is open. */
  function groupOpen(name) {
    const icon = groupHeading(name) && groupHeading(name).querySelector(SEL.groupExpander + ' svg');
    return !!icon && icon.classList.contains(SEL.expandedIconClass);
  }

  async function groupInPage(name) {
    const box = groupHeading(name) ? null : partsScroller();
    if (box) await scrollBox(box, box.scrollHeight, 400);
    return groupHeading(name);
  }

  /** Open a group of the parts list so its rows can be picked. Only the list's view changes. */
  async function revealGroup(name) {
    const h = await groupInPage(name);
    if (!h) return false;
    if (groupOpen(name)) return true;
    press(h.querySelector(SEL.groupExpander) || h);
    return !!(await waitFor(() => groupOpen(name) || null, 2000));
  }

  /** Close a group that revealGroup opened. */
  async function closeGroup(name) {
    const h = await groupInPage(name);
    if (h && groupOpen(name)) press(h.querySelector(SEL.groupExpander) || h);
  }

  /** Part and surface counts, read with the end of the list in view. */
  async function bodyCounts() {
    await scrollListToEnd();
    await scrollPartsToTop();
    const parts = reader.partCount();
    let surfaces = reader.surfaceCount();
    const box = partsScroller();
    if (surfaces === null && box) {
      // The Surfaces heading comes after every part: read it with the end of the parts list in the page,
      // where no heading means no surfaces.
      await scrollBox(box, box.scrollHeight, 400);
      const h = groupHeading(SEL.surfacesGroup);
      const m = h && /\((\d+)\)/.exec(reader.text(h.querySelector(SEL.listItemName)));
      surfaces = m ? Number(m[1]) : 0;
      await scrollPartsToTop();
    } else if (surfaces === null && parts !== null && reader.parts().length === parts) {
      // A list too short to scroll has all its rows in the page, so no heading means no surfaces: an empty Part Studio, or
      // two parts whose surfaces were deleted (seen live 2026-12-28). A folded Parts group shows no rows, and stays unknown.
      surfaces = 0;
    }
    return { parts, surfaces };
  }

  /** Why a surface request cannot be run, or null. Exported for tests. */
  function surfaceProblem(kind, opts = {}) {
    if (kind === 'extrude') {
      if (typeof opts.sketch !== 'string' || !opts.sketch.trim()) return 'sketch needs the name of the sketch whose curves are extruded';
      if (!isSize(opts.depth)) return 'depth must be ' + SIZE;
      if (opts.symmetric !== undefined && typeof opts.symmetric !== 'boolean') return 'symmetric must be true or false';
    } else {
      if (!rowNames(opts.surfaces, 1)) return "surfaces needs a surface's name from the Surfaces group, or a list of them";
      const size = kind === 'offset' ? 'offset' : 'thickness';
      if (!isSize(opts[size])) return size + ' must be ' + SIZE;
      if (opts.opposite !== undefined && typeof opts.opposite !== 'boolean') return 'opposite must be true or false';
      if (kind === 'offset') return null;
      if (opts.keep !== undefined && typeof opts.keep !== 'boolean') return 'keep must be true or false';
      const op = operationProblem(opts);
      if (op) return op;
    }
    return null;
  }

  /**
   * Set Keep tools, where the open dialog has it. Onshape brings back what the last feature had, of another kind too: after
   * a split that kept its surface a union kept both parts beside the joined one (seen live 2026-12-28).
   */
  async function setKeep(keep) {
    const now = inspectDialog().fields.find((f) => f.label === SEL.labels.keepTools);
    if (now) await fill(SEL.labels.keepTools, !!keep);
    else if (keep) throw new Error('This dialog has no ' + SEL.labels.keepTools);
  }

  /** Throws unless a dialog's selection field holds exactly these rows. */
  function checkRows(label, rows) {
    const names = [].concat(rows);
    const now = entries(dialogParam(label));
    if (now.length !== names.length || !names.every((n) => now.some((e) => sameEntry(e, n)))) {
      throw new Error(label + ' changed while the dialog was set up: ' + now.join(', '));
    }
  }

  /**
   * Run one feature that makes surfaces: the dialog is opened with Surface and New chosen (where it has them), set fills
   * it, check looks at it once more before OK. The part count must not change and the "Surfaces (n)" count must rise by one,
   * or by `makes`.
   */
  async function makeSurface(toolName, set, check, { body = true, makes = 1 } = {}) {
    if (!(await clearSelection())) return selectionFailure();
    const before = mark();
    const counts = await bodyCounts();
    if (!Number.isInteger(counts.parts) || !Number.isInteger(counts.surfaces)) return { ok: false, reason: 'Cannot read the starting part and surface counts' };
    if (!body && !(await revealGroup(SEL.surfacesGroup))) return { ok: false, reason: 'No Surfaces group to pick from in the parts list' };
    await activate(toolName);
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: toolName + ' dialog did not open' };
    await sleep(500);
    if (body) {
      await ensureOption(SEL.labels.bodySurface);
      await ensureOption(SEL.labels.operationNew);
    }
    const done = await set();
    await sleep(1000);
    check();
    await confirmDialog();
    const result = await settle(before, toolName, done, (b, a) => a === b, counts.parts);
    const after = await bodyCounts();
    if (result.ok && after.surfaces !== counts.surfaces + makes) {
      return { ...result, ok: false, reason: 'Expected ' + (makes === 1 ? 'one more surface' : makes + ' more surfaces') + ', saw ' + counts.surfaces + ' then ' + after.surfaces };
    }
    return { ...result, surfacesBefore: counts.surfaces, surfacesAfter: after.surfaces };
  }

  /**
   * An open surface from a sketch's curves, extruded Blind: surfaceExtrude({ sketch: 'Sketch 21', depth: 10 }).
   * depth takes text with a variable; symmetric: true goes both ways about the sketch plane, depth being the total.
   */
  async function surfaceExtrude(opts = {}) {
    const problem = surfaceProblem('extrude', opts);
    if (problem) return { ok: false, reason: problem };
    return makeSurface(SEL.tools.extrude, async () => {
      const curves = await pickInto(SEL.labels.extrudeCurves, [opts.sketch]);
      const depth = await setNumber(SEL.labels.depth, opts.depth);
      if (opts.symmetric !== undefined) await fill(SEL.labels.symmetric, opts.symmetric);
      return { curves, depth, symmetric: !!opts.symmetric };
    }, () => checkRows(SEL.labels.extrudeCurves, opts.sketch));
  }

  /**
   * A copy of surfaces a distance off them, as new surfaces: offsetSurface({ surfaces: 'Seam', offset: 4 }). The first ones
   * stay. opposite: true is the other side.
   */
  async function offsetSurface(opts = {}) {
    const problem = surfaceProblem('offset', opts);
    if (problem) return { ok: false, reason: problem };
    const names = [].concat(opts.surfaces);
    return makeSurface(SEL.tools.offsetSurface, async () => {
      const surfaces = await pickInto(SEL.labels.offsetFaces, names);
      const offset = await setNumber(SEL.labels.surfaceOffset, opts.offset);
      const flipped = await setDirection(!!opts.opposite);
      return { surfaces, offset, flipped };
    }, () => checkRows(SEL.labels.offsetFaces, names), { body: false, makes: names.length });
  }

  /**
   * Thicken surfaces into a part: thicken({ surfaces: 'Surface 1', thickness: 2 }); operation New (default),
   * Add, Remove or Intersect with the parts in scope, as for loft. The surfaces are rows of the Surfaces
   * group (opened if needed) and are used up. Thickness 1 is typed, Thickness 2 set to 0 and Mid plane must be
   * off, so the wall goes one way, the same for every operation; opposite: true is the other way. keep: true leaves the
   * surfaces for later features.
   */
  async function thicken(opts = {}) {
    const problem = surfaceProblem('thicken', opts);
    if (problem) return { ok: false, reason: problem };
    const names = [].concat(opts.surfaces);
    if (!(await clearSelection())) return selectionFailure();
    const before = mark();
    const counts = await bodyCounts();
    if (!Number.isInteger(counts.parts)) return { ok: false, reason: 'Cannot read the starting part count' };
    if (!(await revealGroup(SEL.surfacesGroup))) return { ok: false, reason: 'No Surfaces group to pick from in the parts list' };
    await activate(SEL.tools.thicken);
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Thicken dialog did not open' };
    await sleep(500);
    const picked = await pickInto(SEL.labels.thickenFaces, names);
    const scopePicked = await setOperation(opts.operation, opts.scope);
    const mid = inspectDialog().fields.find((f) => f.label === SEL.labels.midPlane);
    if (mid && mid.value) throw new Error('Mid plane is on in the Thicken dialog');
    const set = { thickness: await setNumber(SEL.labels.thickness1, opts.thickness) };
    set.second = await setNumber(SEL.labels.thickness2, 0);
    const flipped = await setDirection(!!opts.opposite);
    await setKeep(opts.keep);
    await keepOperation(opts.operation);
    const now = entries(dialogParam(SEL.labels.thickenFaces));
    if (now.length !== names.length || names.some((n, i) => !sameEntry(now[i], n))) {
      throw new Error(SEL.labels.thickenFaces + ' changed while the dialog was set up: ' + now.join(', '));
    }
    checkControl('operation', opts.operation || 'New', 'choice');
    await confirmDialog();
    return settle(before, SEL.tools.thicken, { surfaces: picked, ...set, flipped, operation: opts.operation || 'New', scopePicked },
      partsFor(opts.operation), counts.parts);
  }

  /** Why a rib request cannot be run, or null. Exported for tests. */
  function ribProblem({ sketch, parts, thickness, direction = 'parallel', extend, merge, opposite } = {}) {
    if (!rowNames(sketch, 1)) return 'sketch needs the name of the sketch with the open line, or a list of them';
    if (!rowNames(parts, 1)) return 'parts needs the part the rib stands on, or a list of them';
    if (!isSize(thickness)) return 'thickness must be ' + SIZE;
    if (!Object.prototype.hasOwnProperty.call(SEL.labels.ribDirections, direction)) return "direction must be 'parallel' or 'normal' to the sketch plane";
    if ([extend, merge, opposite].some((b) => b !== undefined && typeof b !== 'boolean')) return 'extend, merge and opposite are true or false';
    return null;
  }

  /**
   * A rib from an open line in a sketch: rib({ sketch: 'Sketch 5', parts: 'Part 1', thickness: 3 }). The line is the rib's free
   * edge. It fills the space between that and the part, along the sketch plane (direction 'parallel') or away from it
   * ('normal'), with half the thickness on each side of the line. Which side of the line that is depends on how it was
   * drawn: a rib that misses the part is undone and made once more the other way. opposite: true or false settles the
   * side, and then nothing else is tried. extend: true makes a line that stops short of the part reach it; merge: false leaves the rib as a part of its own. Every box is set
   * every time, Draft off. Merged, the part count must stay the same.
   */
  async function rib(opts = {}) {
    const problem = ribProblem(opts);
    if (problem) return { ok: false, reason: problem };
    const first = await ribOnce(opts);
    return ribMissed(opts, first) ? ribOnce({ ...opts, opposite: true }) : first;
  }

  // Only a rib that is out of the tree again may be made a second time. Exported for tests.
  const ribMissed = (opts, result) => opts.opposite === undefined && !result.ok && result.undone === true && SEL.ribMissedPattern.test(result.reason);

  async function ribOnce(opts) {
    const { sketch, parts, thickness, direction = 'parallel', extend = false, merge = true, opposite } = opts;
    if (!(await clearSelection())) return selectionFailure();
    const before = mark();
    const partsBefore = await partCountNow();
    if (!Number.isInteger(partsBefore)) return { ok: false, reason: 'Cannot read the starting part count' };
    await activate(SEL.tools.rib);
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Rib dialog did not open' };
    await sleep(500);
    const profiles = await pickInto(SEL.labels.ribProfiles, [].concat(sketch));
    const partsPicked = await pickInto(SEL.labels.ribParts, [].concat(parts));
    const set = { thickness: await setNumber(SEL.labels.ribThickness, thickness) };
    set.direction = await fill(SEL.labels.ribDirection, SEL.labels.ribDirections[direction]);
    await fill(SEL.labels.ribDraft, false);
    set.extend = await fill(SEL.labels.ribExtend, extend);
    set.merge = await fill(SEL.labels.ribMerge, merge);
    if (opposite) await flipDirection();
    await sleep(1000);
    checkControl(SEL.labels.ribProfiles, profiles, 'selection');
    checkControl(SEL.labels.ribParts, partsPicked, 'selection');
    await confirmDialog();
    return settle(before, SEL.tools.rib, { profiles, parts: partsPicked, ...set, opposite: !!opposite },
      merge ? (b, a) => a === b : (b, a) => a > b, partsBefore);
  }

  /** Why a variable request cannot be run, or null. Exported for tests. */
  function variableProblem({ name, value, type = 'Length', measure } = {}) {
    if (typeof name !== 'string' || !SEL.variableNamePattern.test(name)) return 'name must be letters, digits and _ (not starting with a digit), without the #';
    if (!Object.prototype.hasOwnProperty.call(SEL.labels.variableTypes, type)) return 'type must be ' + Object.keys(SEL.labels.variableTypes).join(', ');
    if (measure !== undefined) {
      if (value !== undefined || type !== 'Length') return 'measure gives a length: leave value and type out';
      return lookFrom(measure && measure.view) && isUV(measure.at) ? null : "measure needs { view: 'Top', at: [u, v] }: a point on the edge to measure";
    }
    if (!(Number.isFinite(value) || (typeof value === 'string' && value.trim()))) return 'value must be a number, or an expression as text';
    return null;
  }

  /**
   * A variable the model can refer to as #name: variable({ name: 'plate_t', value: 6 }) makes "#plate_t = 6 mm".
   * type is 'Length' (mm, default), 'Angle' (deg) or 'Number'; a text value is typed as it is (an expression,
   * or a value with its own unit). Assigned and the type are chosen every time. Use it in another feature as a
   * text value: extrude({ ..., depth: '#plate_t' }). measure: { view: 'Top', at: [u, v] } in place of a value makes it the
   * length of the sketch line or edge seen there, which it then follows: the width of a text, say.
   */
  async function variable(opts = {}) {
    const { name, value, type = 'Length', measure } = opts;
    const problem = variableProblem(opts);
    if (problem) return { ok: false, reason: problem };
    // Onshape takes the same name again without a word, and what is made next then uses the new value.
    const now = await variableNow(name);
    if (now !== null) return { ok: false, reason: '#' + name + ' is there already (' + now + '): change it with setVariable, or take another name' };
    if (!(await clearSelection())) return selectionFailure();
    const aimed = measure && (await aimAt(measure.view, measure.at));
    if (aimed && !aimed.ok) return aimed;
    const before = mark();
    const partsBefore = await partCountNow();
    await activate(SEL.tools.variable);
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Variable dialog did not open' };
    await sleep(500);
    await ensureOption(measure ? SEL.labels.variableMeasured : SEL.labels.variableAssigned);
    await ensureOption(type);
    const box = dialogParam(SEL.labels.variableName).querySelector('input');
    if (!box) throw new Error('The Variable dialog has no Name box');
    await setField(box, name);
    await sleep(300);
    const typed = typeof value === 'number' ? value + SEL.labels.variableTypes[type] : value;
    let set;
    if (measure) {
      press(dialogParam(SEL.labels.variableEntities));
      await sleep(200);
      const at = toPx(aimed.look, measure.at);
      await pressCanvas(viewport(), at[0], at[1]);
      const picked = await waitFor(() => {
        const now = entries(dialogParam(SEL.labels.variableEntities));
        return now.length ? now : null;
      }, 2500);
      if (!picked || picked.length !== 1) throw new Error('No edge at [' + measure.at.join(', ') + '] in the ' + measure.view + ' view');
      set = picked[0];
    } else set = await setNumber(SEL.labels.variableValue, typed);
    await sleep(800);
    const nameNow = dialogParam(SEL.labels.variableName).querySelector('input');
    if (!nameNow || nameNow.value !== name) throw new Error('The variable name reads ' + (nameNow ? '"' + nameNow.value + '"' : 'nothing') + ', not ' + name);
    await confirmDialog();
    const row = '#' + name + ' =';
    return settle(before, (f) => f.type === SEL.variableFeatureType && f.name.indexOf(row) === 0,
      { name: '#' + name, value: set, type }, (b, a) => a === b, partsBefore);
  }

  /**
   * Give an existing variable a new value: setVariable({ name: 'plate_t', value: 8 }). Its row is found by
   * "#plate_t =", opened with Edit, and the value typed in the variable's own type, read from its row unless type says it
   * (mm is added to a number for a length, deg for an angle, nothing for a plain number; text is typed as it is). ok when
   * the row then reads the new value and no feature has gained an error in the regeneration that follows.
   */
  async function setVariable(opts = {}) {
    const { name, value } = opts;
    const problem = variableProblem(opts);
    if (problem) return { ok: false, reason: problem };
    const type = opts.type || (typeof value === 'number' ? await variableType(name) : 'Length');
    const prefix = '#' + name + ' =';
    const test = variableRow(name);
    await scrollListToEnd();
    const errorsBefore = reader.snapshot().features.filter((f) => /\[.*error/.test(f)).length;
    const opened = await editFeature(test);
    if (!opened.ok) return opened;
    const typed = typeof value === 'number' ? value + SEL.labels.variableTypes[type] : value;
    let set;
    try {
      set = await setNumber(SEL.labels.variableValue, typed);
    } catch (e) {
      await cancelDialog();
      return { ok: false, reason: e.message, cancelled: true };
    }
    await confirmDialog();
    await sleep(1500);
    // The edit is committed now: report what is found instead of throwing (Loopy review). The list is
    // virtualized, so the row is revealed, not only looked for among the rows in the page.
    let now = null;
    try {
      now = await onRow(test, (row) => reader.text(row.closest(SEL.listItem).querySelector(SEL.listItemName)));
    } catch {
      now = null;
    }
    await scrollListToEnd();
    const snapshot = reader.snapshot();
    const errorsAfter = snapshot.features.filter((f) => /\[.*error/.test(f)).length;
    // A number shows in the row as typed ("#t = 8 mm"). Text can be an expression, which the row may show
    // worked out: then the dialog's own read-back of the typed text (set) is the check, and the row need
    // only still be there (Loopy review).
    const want = typeof value === 'number' ? prefix + ' ' + typed : null;
    const rowOk = now !== null && (want === null || now === want);
    const ok = rowOk && errorsAfter <= errorsBefore && !openDialog();
    const reason = ok ? undefined
      : now === null ? 'The value was set, but the row ' + test.label + ' was not found afterwards'
        : !rowOk ? 'The row reads ' + now + ', not ' + want
          : 'A feature failed to regenerate';
    return { ok, row: now, value: set, errorsBefore, errorsAfter, snapshot, reason };
  }

  /** An equal-distance chamfer of `distance` mm on edges picked as fillet's edges are. */
  async function chamfer({ edges, distance } = {}) {
    if (!isSize(distance)) return { ok: false, reason: 'distance must be ' + SIZE };
    return edgeFeature(SEL.tools.chamfer, SEL.labels.entitiesToChamfer, edges, async () => {
      const type = await fill(SEL.labels.chamferType, SEL.labels.chamferEqual);
      return { type, distance: await setNumber(SEL.labels.distance, distance) };
    });
  }

  /**
   * Shell. shell({ faces: { view, at: [[u, v], ...] }, thickness }) removes the faces seen at those points (mm) from a named view,
   * or a list of these for several views, and leaves a wall: picked and checked as a fillet's edges are. The wall goes
   * inside the part, or outside it with opposite: true. thickness is a number of mm or text with a variable.
   * With `parts` it uses Onshape's Hollow mode (parts picked from the part list, no viewport pick);
   * the older `faceAt` removes the face under that viewport point (px from centre), unchecked.
   */
  async function shell({ parts, faces, faceAt, thickness, opposite } = {}) {
    if (faces !== undefined) {
      if (parts !== undefined || faceAt !== undefined) return { ok: false, reason: 'Give one of faces, parts and faceAt' };
      if (!isSize(thickness)) return { ok: false, reason: 'thickness must be ' + SIZE };
      return edgeFeature(SEL.tools.shell, SEL.labels.facesToRemove, faces, async () => {
        const set = { thickness: await setNumber(SEL.labels.shellThickness, thickness), opposite: !!opposite };
        if (opposite) {
          const { from, to } = await flipDirection();
          if (to === from) throw new Error('Opposite direction did not change when pressed (' + from + ')');
        }
        return set;
      }, 'face');
    }
    if (opposite !== undefined) return { ok: false, reason: 'opposite is for faces' };
    if (parts === undefined && !(Array.isArray(faceAt) && faceAt.length === 2 && faceAt.every(Number.isFinite))) {
      return { ok: false, reason: "shell needs faces: { view: 'Top', at: [[u, v]] } to open the part there, or parts to hollow" };
    }
    if (!(await clearSelection())) return selectionFailure();
    const before = mark();
    await activate(SEL.tools.shell);
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: 'Shell dialog did not open' };
    let picked = [];
    if (parts) {
      press(dialogParam(SEL.labels.hollow).querySelector('input') || dialogParam(SEL.labels.hollow));
      await waitFor(() => {
        try {
          return dialogParam(SEL.labels.partsToHollow);
        } catch {
          return null;
        }
      }, 3000);
      picked = await pickInto(SEL.labels.partsToHollow, parts);
    } else {
      const vp = viewport();
      await pressCanvas(vp, faceAt[0], faceAt[1]);
    }
    const set = await setNumber(SEL.labels.shellThickness, thickness);
    await confirmDialog();
    return settle(before, 'Shell', { picked, thickness: set });
  }

  /** onRow for a part. null when the name is a feature's; throws when no row has it. */
  async function onPart(name, work) {
    try {
      return await onRow(name, work, { part: true });
    } catch (e) {
      if (!(e instanceof MissingRow) || !(await rowExists(name))) throw e;
      return null;
    }
  }

  /** Whether any row of the feature or parts list has this name, also one out of the page. */
  async function rowExists(name) {
    if (Array.from(doc.querySelectorAll(SEL.listItemName)).some((e) => reader.text(e) === name)) return true;
    if (!listScroller() && !partsScroller()) return false;
    try {
      return await onRow(name, () => true);
    } catch (e) {
      if (e instanceof AmbiguousRow) return true;
      if (e instanceof MissingRow) return false;
      throw e;
    }
  }

  /** Rename a feature, a sketch or a part through its row's context menu. */
  async function renameFeature(from, to) {
    if (from !== to && (await rowExists(to))) {
      return { ok: false, reason: 'There is already a "' + to + '" in the list: rows are found by name, so give another one' };
    }
    // With another part still selected the menu is for both, and has no Rename (seen live 2026-12-28, after massProperties).
    if (!openDialog() && !(await clearSelection())) return selectionFailure();
    const problem = await onRow(from, async (label) => {
      const row = label.closest(SEL.listItem);
      press(label, { button: 2 });
      const item = await waitFor(() =>
        Array.from(doc.querySelectorAll(SEL.contextMenuItem)).find((e) => visible(e) && reader.text(e).indexOf(SEL.menu.rename) === 0),
      );
      if (!item) return 'The feature menu had no Rename item';
      press(item.firstElementChild || item);
      // The name box opens in the row; a focused input elsewhere (the filter box, say) is not it.
      const input = await waitFor(() => {
        const inRow = row && Array.from(row.querySelectorAll('input')).find(visible);
        if (inRow) return inRow;
        const a = doc.activeElement;
        return a && a.tagName === 'INPUT' && visible(a) && !a.matches(SEL.filterBox) && !openDialog() ? a : null;
      });
      if (!input) return 'No name box opened';
      await setField(input, to);
      return null;
    });
    if (problem) return { ok: false, reason: problem };
    // Parts are renamed through the same menu but live in the parts list.
    const names = () => {
      const tree = reader.readTree();
      return tree.features.map((f) => f.name).concat(tree.parts);
    };
    const done = names().includes(to) || (await rowExists(to));
    const ok = !!done && !names().includes(from);
    // A renamed plane still looks the way it did.
    if (ok && planeViews.has(from)) {
      planeViews.set(to, planeViews.get(from));
      planeViews.delete(from);
    }
    return { ok, snapshot: reader.snapshot() };
  }

  // ---------- any feature ----------

  /** What kind of field a dialog row is, from the controls it holds. */
  function fieldKind(item) {
    if (item.querySelector(SEL.selectionList)) return 'selection';
    if (item.querySelector(SEL.numberField)) return 'number';
    if (item.querySelector(SEL.checkboxInput)) return 'checkbox';
    if (item.matches(SEL.paramTabs) || item.querySelector(SEL.paramTabs)) return 'choice';
    if (item.querySelector(SEL.selectToggle)) return 'list';
    return 'other';
  }

  /**
   * The fields of the open feature dialog, top to bottom, as { label, kind, value, options }. kind is
   * 'selection' (picks), 'number', 'checkbox', 'choice' (a row of buttons such as New / Add / Remove),
   * 'list' (a dropdown such as Blind / Up to face) or 'other'. Use it to learn any feature's fields before
   * filling them with feature() or fill().
   */
  function describeDialog() {
    const d = openDialog();
    if (!d) return null;
    return Array.from(d.querySelectorAll(SEL.dialogParamItem))
      .filter(visible)
      .map((item) => {
        const kind = fieldKind(item);
        const labelEl = item.querySelector(SEL.dialogLabel);
        const named = item.querySelector('[' + SEL.listLabelAttr + ']');
        let label = labelEl ? reader.text(labelEl) : named ? named.getAttribute(SEL.listLabelAttr) : '';
        // A number label can carry its value ("X translation: 0 mm"); report the name alone.
        if (kind === 'number' && /^[^:]+: \S/.test(label)) label = label.slice(0, label.indexOf(': '));
        const field = { label, kind };
        if (kind === 'selection') field.value = entries(item);
        if (kind === 'number') {
          const input = item.querySelector(SEL.numberField);
          field.value = input.getAttribute(SEL.automationText) || input.value;
        }
        if (kind === 'checkbox') field.value = !!item.querySelector(SEL.checkboxInput).checked;
        if (kind === 'choice') field.options = Array.from(item.querySelectorAll(SEL.paramOption)).map((o) => reader.text(o));
        if (kind === 'list') field.value = reader.text(item.querySelector(SEL.selectValue));
        return field;
      })
      .filter((f) => f.label || f.kind === 'choice');
  }

  // Read-only, serializable evidence. Some operation tabs sit outside parameter rows.
  function inspectDialog() {
    const d = openDialog();
    if (!d) return null;
    const fields = describeDialog();
    const choices = Array.from(d.querySelectorAll(SEL.paramTabs)).filter(visible).map((group) => {
      const options = Array.from(group.querySelectorAll(SEL.paramOption)).filter(visible);
      return {
        options: options.map(reader.text),
        active: options.filter((o) => o.classList.contains(SEL.activeOptionClass)).map(reader.text),
      };
    });
    const seen = new Set();
    const duplicateLabels = new Set();
    for (const { label } of fields) {
      if (!label) continue;
      if (seen.has(label)) duplicateLabels.add(label);
      seen.add(label);
    }
    return { fields, choices, duplicateLabels: Array.from(duplicateLabels), notices: notices() };
  }

  // Preserve the first failure even if the page cannot be read or Cancel stops working.
  async function failedDialog(reason, extra = {}) {
    checkTab(true);
    const result = { ...extra, ok: false, reason, cancelled: false };
    const dialog = openDialog();
    if (!dialog) return result;
    try {
      result.diagnostics = inspectDialog();
      result.dialog = result.diagnostics.fields;
    } catch (e) {
      result.diagnosticError = e.message;
    }
    if (openDialog() !== dialog || !dialog.querySelector(SEL.dialogCancel)) {
      result.cleanupError = 'Original dialog or its Cancel button is unavailable';
      return result;
    }
    try {
      await cancelDialog();
      result.cancelled = !openDialog();
      if (!result.cancelled) result.cleanupError = 'A feature dialog is still open after Cancel';
    } catch (e) {
      result.cleanupError = e.message;
    }
    return result;
  }

  /** The dialog row for a label, or for a choice row that offers `option`. */
  function fieldFor(label, value) {
    try {
      return dialogParam(label);
    } catch (missing) {
      if (!(missing instanceof MissingField)) throw missing;
      // Only a genuinely missing label may fall back to one unlabelled option group.
      const groups = Array.from(openDialog().querySelectorAll(SEL.paramTabs)).filter((group) => {
        const row = group.closest(SEL.dialogParamItem);
        if (!visible(group) || (row && row.querySelector(SEL.dialogLabel))) return false;
        return !!uniqueOption(group.querySelectorAll(SEL.paramOption), value);
      });
      if (groups.length > 1) throw new Error('Multiple choice groups offer "' + value + '"');
      if (groups.length) return groups[0];
      throw missing;
    }
  }

  // Resolve the current control again because changing one option can rebuild the dialog.
  function checkControl(label, value, kind) {
    const item = fieldFor(label, value);
    let actual;
    if (fieldKind(item) !== kind) throw new Error('Field changed type: ' + label);
    if (kind === 'selection') {
      const current = entries(item);
      if (current.length !== value.length || current.some((entry, i) => !sameEntry(entry, value[i]))) {
        throw new Error('Selection changed before confirmation: ' + label);
      }
      return current;
    }
    if (kind === 'number') return checkNumber(label, value);
    if (kind === 'checkbox') actual = item.querySelector(SEL.checkboxInput).checked;
    if (kind === 'list') actual = reader.text(item.querySelector(SEL.selectValue));
    if (kind === 'choice') {
      const active = Array.from(item.querySelectorAll(SEL.paramOption))
        .filter((o) => visible(o) && o.classList.contains(SEL.activeOptionClass));
      if (active.length === 1) actual = reader.text(active[0]);
    }
    if (actual !== value) throw new Error('Field "' + label + '" did not retain ' + value + ' (saw ' + actual + ')');
    return actual;
  }

  /**
   * Set one field of the open dialog by its label. value by kind:
   * number: 5 (mm) or '30 deg' or '2 in'; checkbox: true / false; choice and list: the option's text;
   * selection: a row name ('Part 1', 'Top', 'Sketch 2'), a viewport point { at: [dx, dy] }, or an array of
   * these. A point's turn(), if any, runs before it is pressed (to look from another side). A choice row without a label (New / Add / Remove) can be set with label 'operation' or any text.
   */
  async function fill(label, value) {
    const item = fieldFor(label, value);
    const kind = fieldKind(item);
    if (kind === 'number') return setNumber(label, value);
    if (kind === 'checkbox') {
      if (typeof value !== 'boolean') throw new Error('Expected a boolean for ' + label);
      const box = item.querySelector(SEL.checkboxInput);
      if (!!box.checked !== !!value) {
        press(box);
        await sleep(500);
      }
      return checkControl(label, value, kind);
    }
    if (kind === 'choice') {
      const option = uniqueOption(item.querySelectorAll(SEL.paramOption), value);
      if (!option) throw new Error('No option "' + value + '" in ' + label);
      press(option);
      await sleep(500);
      return checkControl(label, value, kind);
    }
    if (kind === 'list') {
      press(item.querySelector(SEL.selectToggle));
      const option = await waitFor(() =>
        uniqueOption(doc.querySelectorAll(SEL.selectOption), value),
      3000);
      if (!option) throw new Error('No choice "' + value + '" in the ' + label + ' list');
      press(option);
      await sleep(600);
      return checkControl(label, value, kind);
    }
    if (kind === 'selection') {
      const rows = [];
      const points = [];
      for (const pick of [].concat(value)) {
        if (typeof pick === 'string') rows.push(pick);
        else if (pick && Array.isArray(pick.at) && pick.at.length === 2 &&
            Number.isFinite(pick.at[0]) && Number.isFinite(pick.at[1]) &&
            (pick.expect === undefined || (typeof pick.expect === 'string' && pick.expect.trim()))) {
          points.push({ at: pick.at.slice(), expect: pick.expect, turn: pick.turn });
        } else throw new Error('Invalid selection for ' + label);
      }
      const vp = points.length && viewport();
      const bounds = vp && vp.el.getBoundingClientRect();
      if (vp) {
        for (const { at: [dx, dy] } of points) {
          if (!(Math.abs(dx) < bounds.width / 2 && Math.abs(dy) < bounds.height / 2)) {
            throw new Error('Selection outside viewport for ' + label);
          }
        }
      }
      // Even a point-only request must remove stale rows before adding picks.
      let picked = await pickInto(label, rows);
      for (const { at: [dx, dy], expect, turn } of points) {
        if (turn) await turn();
        const focused = () => {
          const field = dialogParam(label);
          return field.classList.contains(SEL.selectionFocusClass) || !!field.querySelector('.' + SEL.selectionFocusClass);
        };
        if (!focused()) {
          press(dialogParam(label).querySelector(SEL.selectionList));
          await sleep(300);
        }
        const guardPick = () => {
          if (!focused()) throw new Error('Selection field did not receive focus');
          const now = viewport();
          const size = now.el.getBoundingClientRect();
          if (now.el !== vp.el || now.cx !== vp.cx || now.cy !== vp.cy ||
              size.width !== bounds.width || size.height !== bounds.height) {
            throw new Error('Viewport changed during selection');
          }
        };
        guardPick();
        await pressCanvas(vp, dx, dy, guardPick);
        let after = entries(dialogParam(label));
        if (after.length === picked.length) {
          await sleep(400);
          after = entries(dialogParam(label));
        }
        const added = after.slice();
        for (const prior of picked) {
          const index = added.indexOf(prior);
          if (index === -1) throw new Error('Viewport pick displaced an earlier selection in ' + label);
          added.splice(index, 1);
        }
        if (added.length !== 1 || !added[0] || (expect !== undefined && added[0] !== expect)) {
          throw new Error('Unexpected viewport selection in ' + label + ': ' + (added.length ? added.join(', ') : 'nothing was picked'));
        }
        picked = after;
      }
      return picked;
    }
    throw new Error('Field "' + label + '" is not one Ghost Draft can fill (kind ' + kind + ')');
  }

  const partChecks = {
    more: (b, a) => a > b,
    fewer: (b, a) => a < b,
    same: (b, a) => a === b,
  };

  /**
   * Run any Part Studio feature by its toolbar name: press the tool, fill the fields in the order given,
   * confirm, and check that exactly one new feature appeared without an error. Read the fields first with
   * describeDialog() if you do not know them.
   *   await feature('Chamfer', { 'Entities to chamfer': { at: [120, -40] }, Distance: 1 })
   *   await feature('Plane', { 'Entities': 'Top', 'Offset distance': 10 }, { parts: 'same' })
   * options.parts: 'more', 'fewer' or 'same' to check the part count too. options.prefix: the expected
   * feature name start (defaults to the tool name's first word).
   */
  async function feature(toolName, fields = {}, options = {}) {
    if (!(await clearSelection())) return selectionFailure();
    const before = mark();
    const partsBefore = await partCountNow();
    const seen = noticeMark();
    await activate(toolName);
    if (!(await waitFor(() => openDialog()))) return { ok: false, reason: toolName + ' dialog did not open' };
    await sleep(300);
    const set = {};
    const checks = [];
    try {
      for (const [label, value] of Object.entries(fields)) {
        const kind = fieldKind(fieldFor(label, value));
        set[label] = await fill(label, value);
        checks.push({ label, value: kind === 'selection' ? set[label] : value, kind });
      }
      await sleep(800);
      for (const { label, value, kind } of checks) checkControl(label, value, kind);
    } catch (e) {
      return failedDialog(e.message, { set });
    }
    const notice = notices(seen);
    await confirmDialog();
    if (openDialog()) {
      return failedDialog('Onshape did not accept the feature (dialog still open)', { set, notice });
    }
    const prefix = options.prefix !== undefined ? options.prefix : toolName.split(' ')[0];
    return settle(before, prefix, { set, notice }, partChecks[options.parts] || null, partsBefore);
  }

  /**
   * A named mate connector, placed by typed offsets from the Part Studio origin so assemblies can
   * mate by name instead of by clicking geometry. Offsets are in world mm and are applied before
   * the rotation (seen live: X 32, Z 8, then 90 degrees about X put the connector on an axle bore
   * with its primary axis along Y).
   *   mateConnector({ name: 'Front axle', at: [32, 0, 8], rotate: { axis: 'X', deg: 90 }, owner: 'Part 1' })
   */
  async function mateConnector({ name, at = [0, 0, 0], rotate, owner } = {}) {
    if (!Array.isArray(at) || at.length !== 3 || !at.every(Number.isFinite)) {
      return { ok: false, reason: 'Expected at: [x, y, z] in mm' };
    }
    if (rotate && (!['X', 'Y', 'Z'].includes(rotate.axis) || !Number.isFinite(rotate.deg))) {
      return { ok: false, reason: "Expected rotate: { axis: 'X' | 'Y' | 'Z', deg }" };
    }
    if (name !== undefined && (typeof name !== 'string' || !name.trim())) return { ok: false, reason: 'Invalid name' };
    if (name && reader.features().some((f) => f.name === name)) return { ok: false, reason: 'A feature named "' + name + '" exists' };
    const fields = { [SEL.labels.mateOrigin]: SEL.origin, [SEL.labels.mateMove]: true };
    ['X', 'Y', 'Z'].forEach((axis, i) => {
      if (at[i]) fields[axis + SEL.labels.translationSuffix] = at[i];
    });
    if (rotate && rotate.deg) {
      fields[SEL.labels.rotationAxis] = 'Rotate about ' + rotate.axis;
      fields[SEL.labels.rotationAngle] = rotate.deg + ' deg';
    }
    if (owner) fields[SEL.labels.mateOwner] = owner;
    const made = await feature(SEL.tools.mateConnector, fields, { prefix: SEL.tools.mateConnector, parts: 'same' });
    if (!made.ok || !name) return made;
    const renamed = await renameFeature(made.made[0], name);
    return Object.assign(made, { ok: !!renamed.ok, name, renamed });
  }

  /** Open an existing feature's dialog for editing (right press on its row, then Edit). */
  async function editFeature(name) {
    measuredView = null;
    if (!(await clearSelection())) return selectionFailure();
    const d = await onRow(name, async (label) => {
      press(label, { button: 2 });
      const item = await waitFor(() =>
        Array.from(doc.querySelectorAll(SEL.contextMenuItem)).find((e) => visible(e) && reader.text(e) === SEL.menu.edit),
      );
      if (!item) return 'no menu item';
      press(item.firstElementChild || item);
      return waitFor(() => openDialog(), 10000);
    });
    if (d === 'no menu item') return { ok: false, reason: 'The feature menu had no Edit item' };
    return { ok: !!d, fields: d ? describeDialog() : null, reason: d ? undefined : 'The dialog did not open within 10 s' };
  }

  /**
   * Confirm an edited feature and read its row back: ok when it regenerates without an error.
   * Edit a sketch with editFeature + the sketch actions + closeSketch instead.
   */
  async function finishEdit(name) {
    const seen = noticeMark();
    await confirmDialog();
    await sleep(800);
    const row = await onRow(name, () => reader.features().find((f) => f.name === name));
    return {
      ok: !!row && !row.error && !openDialog(),
      row: row ? name + (row.error ? ' [error: ' + row.message + ']' : '') : null,
      notice: notices(seen),
      snapshot: reader.snapshot(),
    };
  }

  /**
   * An input at the top of the Part Studio, which anyone can change without opening a feature:
   * configInput({ name: 'Team_number', type: 'Text', value: '33950' }), configInput({ name: 'Magnets', type: 'Integer',
   * value: 4, min: 4, max: 8 }). type: Length (mm, default), Angle, Integer, Real or Text. Other values use it as '#name';
   * text in a sketch takes a Text input (sketchText's input). Onshape keeps a typed value between min and max.
   */
  async function configInput({ name, type = 'Length', value, min, max } = {}) {
    const C = SEL.configuration;
    if (!SEL.variableNamePattern.test(name || '')) return { ok: false, reason: 'name needs letters, digits and _, such as Team_number' };
    if (!C.types.includes(type)) return { ok: false, reason: 'type must be one of ' + C.types.join(', ') };
    const isText = type === 'Text';
    if (isText ? typeof value !== 'string' || !value : !Number.isFinite(value)) return { ok: false, reason: 'value needs ' + (isText ? 'some text' : 'a number') };
    if ([min, max].some((v) => v !== undefined && (isText || !Number.isFinite(v)))) return { ok: false, reason: 'min and max need numbers, and Text has none' };
    const shown = (sel) => Array.from(doc.querySelectorAll(sel)).find(visible);
    if (!shown(C.pane)) {
      const toggle = doc.querySelector(C.toggle);
      if (!toggle) return { ok: false, reason: 'No Configuration panel button' };
      press(toggle);
    }
    const pane = await waitFor(() => shown(C.pane), 3000);
    if (!pane) return { ok: false, reason: 'The Configuration panel did not open' };
    const has = () => new RegExp('(^|\\s)' + name + '(\\s|$)').test(reader.text(shown(C.pane)));
    if (has()) return { ok: false, reason: 'There is an input named ' + name + ' already' };
    press(shown(C.add));
    const item = await waitFor(() => Array.from(doc.querySelectorAll(C.item)).find((e) => visible(e) && reader.text(e) === C.variable), 3000);
    if (!item) return { ok: false, reason: 'No "' + C.variable + '" in the panel\'s list' };
    press(item);
    const dialog = await waitFor(() => shown(C.dialog), 3000);
    if (!dialog) return { ok: false, reason: 'The Variable input dialog did not open' };
    const giveUp = (reason) => {
      press(dialog.querySelector(C.cancel));
      return { ok: false, reason };
    };
    const choice = Array.from(dialog.querySelectorAll('*')).find((e) => !e.children.length && reader.text(e) === type);
    if (!choice) return giveUp('No type ' + type + ' in the dialog');
    press(choice);
    await sleep(400);
    const unit = { Length: ' mm', Angle: ' deg' }[type] || '';
    for (const [label, v] of [['Name', name], ['Minimum', min], ['Maximum', max], ['Default', value]]) {
      if (v === undefined) continue;
      const row = Array.from(dialog.querySelectorAll(C.row)).find((r) => reader.text(r.querySelector(C.label)) === label);
      const box = row && row.querySelector('input');
      if (!box) return giveUp('No ' + label + ' box in the dialog');
      await setField(box, label === 'Name' ? v : v + unit, { enter: false });
      await sleep(150);
    }
    const ok = dialog.querySelector(C.ok);
    if (!(await waitFor(() => !ok.classList.contains('disabled'), 2000))) return giveUp('Onshape does not take these values');
    press(ok);
    if (!(await waitFor(() => !visible(dialog), 3000))) return giveUp('Onshape did not accept the input');
    const listed = !!(await waitFor(has, 4000));
    return { ok: listed, name, type, value, ...(listed ? {} : { reason: name + ' does not show in the Configuration panel' }) };
  }

  /**
   * Real Onshape text in the open sketch, centred on the Origin: sketchText({ text: '33950', font: 'Allerta Stencil',
   * height: '#num_h' }). The middle line of the text box gets the Origin as its midpoint and the height as its dimension,
   * so the sketch is fully defined and the text stays centred when it is changed. font: as Onshape lists it; a stencil
   * font needs no bridges. ok when font and text read back and the sketch is defined. text: '#Team_number' makes the text
   * follow that Text input (configInput), by Onshape's own "Convert to expression".
   */
  async function sketchText({ text, font = 'Allerta Stencil', height } = {}) {
    if (typeof text !== 'string' || !text.trim()) return { ok: false, reason: 'text needs the words to write' };
    if (!isSize(height)) return { ok: false, reason: 'height needs ' + SIZE };
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const size = await lengthNow(withUnits(height));
    if (size.problem) return { ok: false, reason: 'height: ' + size.problem };
    const h = size.mm;
    const frame = await openSketchView();
    if (!frame.ok) return frame;
    const vp = viewport();
    const follows = /^#[A-Za-z_]\w*$/.test(text);
    const left = -0.42 * h * (follows ? 5 : text.length);
    const corners = [[left, h / 2], [left + h, -h / 2]].map((p) => toPx(frame, p));
    if (!onCanvas(frame, corners)) return { ok: false, reason: 'The text does not fit on the canvas: zoomTo the plate first' };
    await hidePartsForSketch();
    await activate(SEL.sketchTools.text);
    await unsnapped(async () => {
      for (const p of corners) await pressCanvas(vp, p[0], p[1]);
    });
    const dialog = await waitFor(() => Array.from(doc.querySelectorAll(SEL.sketchText.dialog)).find(visible), 3000);
    if (!dialog) {
      key('Escape');
      return { ok: false, reason: 'The Text dialog did not open' };
    }
    const giveUp = (reason) => {
      press(dialog.querySelector(SEL.sketchText.cancel));
      key('Escape');
      return { ok: false, reason };
    };
    const list = dialog.querySelector(SEL.sketchText.font);
    const option = Array.from(list.options).find((o) => o.text.trim() === font);
    if (!option) return giveUp('No font "' + font + '". Onshape has: ' + Array.from(list.options).map((o) => o.text.trim()).join(', '));
    // The list is set by its value: opened, a native list would cover the page.
    list.value = option.value;
    dispatch(list, new win.Event('change', { bubbles: true }));
    await sleep(300);
    let box = dialog.querySelector(SEL.sketchText.text);
    if (follows) {
      press(box, { button: 2 });
      const item = await waitFor(() => Array.from(doc.querySelectorAll(SEL.sketchText.menuItem))
        .find((e) => visible(e) && reader.text(e) === SEL.sketchText.toExpression), 2000);
      if (!item) return giveUp('No "' + SEL.sketchText.toExpression + '" in the menu of the text box');
      press(item);
      box = await waitFor(() => Array.from(dialog.querySelectorAll(SEL.sketchText.expression)).find(visible), 2000);
      if (!box) return giveUp('The text box did not become an expression');
      await setField(box, text);
    } else {
      box.focus();
      Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(box, text);
      dispatch(box, new win.Event('input', { bubbles: true }));
      dispatch(box, new win.Event('change', { bubbles: true }));
    }
    await sleep(500);
    if (box.value !== text || list.options[list.selectedIndex] !== option) return giveUp('The text or its font did not take');
    press(dialog.querySelector(SEL.sketchText.ok));
    if (!(await waitFor(() => !visible(dialog), 3000))) return giveUp('Onshape did not accept the text');
    await sleep(600);
    key('Escape');
    await sleep(300);
    // The top line of the box tells how wide the text came out, and so where its middle line is.
    const top = toPx(frame, [left + h / 4, h / 2]);
    const m = SEL.lengthReadout.exec((await readoutAt(vp, top[0], top[1], SEL.lengthReadout)) || '');
    if (!m) return { ok: false, sketchModified: true, reason: 'The text was written, but its box could not be read, so it is not centred' };
    await letGo();
    const width = Number(m[1]);
    const middle = toPx(frame, [left + width / 2, -0.45 * h]);
    const centred = await constrain('Midpoint', [middle, 'Origin']);
    if (!centred.ok) return Object.assign(centred, { sketchModified: true, width });
    const on = toPx(frame, [0, -0.45 * h]);
    const sized = await dimensionAt(on, [toPx(frame, [-width / 2 - 0.15 * h, 0.1 * h]), toPx(frame, [-width / 2 - 0.25 * h, 0.2 * h])], height);
    const state = await sketchState();
    return { ok: sized.ok && state === 'defined', text, font, width, height: withUnits(height), state, sketchModified: true,
      ...(sized.ok ? {} : { reason: sized.reason }) };
  }

  /**
   * Use any sketch tool by its tooltip name with viewport presses, e.g. draw('Center point arc', [[0, 0],
   * [40, 0], [0, -40]]) or draw('Slot', ...). Size the result afterwards with dimensionAt().
   */
  async function draw(toolName, points) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const vp = viewport();
    await activate(toolName);
    await sleep(300);
    for (const p of points) await pressCanvas(vp, p[0], p[1]);
    key('Escape');
    await sleep(300);
    return { ok: true, state: await sketchState() };
  }

  /**
   * Dimension sketch geometry: press `on` (one point on a curve, or two for a distance between them), drop
   * the label at `place`, and type `value` (5 = 5 mm; '30 deg' for an angle).
   */
  async function dimensionAt(on, place, value) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const vp = viewport();
    const picks = Array.isArray(on[0]) ? on : [on];
    if (picks.length === 2) {
      await activate(SEL.sketchTools.dimension);
      await pressCanvas(vp, picks[0][0], picks[0][1]);
      const d = await dimension(vp, picks[1], place, withUnits(value));
      key('Escape');
      return Object.assign(d, { state: await sketchState() });
    }
    const d = await dimension(vp, picks[0], place, withUnits(value));
    key('Escape');
    return Object.assign(d, { state: await sketchState() });
  }

  /**
   * Zoom the open sketch in on the box between two corners, from and to ([u, v] mm), so that small shapes can
   * be picked: a part among many others shows at a few px per mm, and a screw hole is then under the 24 px a
   * press needs. The Origin is always kept in view (shapes are placed from it) and room is left round the box
   * for dimension labels. Onshape's own zoom to window (W, then a drag; read live 2026-12-25: a synthetic
   * wheel does nothing). An area that is not all in view
   * is reached by way of the named view, and one larger than that with Z (see stepOut). The zoom lasts until the next sketch, which opens on its named view.
   * Zoom before drawing. Returns { ok, pxPerMm, before }.
   */
  async function zoomTo({ from, to } = {}) {
    return againIfMissed(() => zoomOnce(from, to));
  }

  /**
   * Run a zoom, and once more when it left the view as it was: the first drag in a freshly loaded page did that,
   * and the same call again zoomed (read live 2026-12-25). Each try measures the view, so a zoom that did happen
   * is never done twice.
   */
  async function againIfMissed(run) {
    const first = await run();
    if (!first.missed) return first;
    return Object.assign(await run(), { before: first.before, tries: 2 });
  }

  async function zoomOnce(from, to) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    if (!isUV(from) || !isUV(to)) return { ok: false, reason: 'from and to need [u, v] in mm: two opposite corners of the area to see' };
    const area = [from, to, [0, 0]];
    const view = showsWhole();
    let guess = guessedView(view);
    const start = guess || (await openSketchView());
    if (!start.ok) return start;
    // After a closer zoom the area can lie outside the view: back to the named view first, then in on it (seen live
    // 2026-12-25: there was no window to drag, so this said ok with three quarters of the area off screen).
    let frame = await zoomOutFor(start, area);
    if (!frame.ok) return frame;
    // A window cannot be dragged past the canvas, so an area that reaches out of the whole view needs a wider one first.
    if (!windowShows(frame, from, to)) {
      frame = await stepOut(frame, (f) => windowShows(f, from, to));
      if (!frame.ok) return frame;
    }
    // Any other view than the guessed one has been measured.
    if (frame !== start) guess = null;
    const box = zoomWindow(frame, from, to);
    if (guess && !box.corners) {
      // Nothing to drag, so nothing would be measured after it either.
      wholeViews.delete(view);
      return zoomOnce(from, to);
    }
    if (box.problem) return { ok: false, reason: box.problem };
    if (!box.corners) {
      const seen = onCanvas(frame, area.map((p) => toPx(frame, p)));
      return { ok: seen, pxPerMm: frame.pxPerMm, before: start.pxPerMm, reason: seen ? undefined : 'The area or the Origin is off screen in the whole view' };
    }
    const vp = viewport();
    const [[x0, y0], [x1, y1]] = box.corners;
    key('Escape');
    await sleep(200);
    // Sent to a focused field the key would be typed into it.
    if (doc.activeElement && doc.activeElement !== doc.body && doc.activeElement.blur) doc.activeElement.blur();
    key('w');
    await sleep(400);
    const at = (t) => [vp.cx + x0 + (x1 - x0) * t, vp.cy + y0 + (y1 - y0) * t];
    const mouse = (type, [x, y], buttons) => {
      const init = { bubbles: true, cancelable: true, view: win, clientX: x, clientY: y, button: 0, buttons, pointerId: 1, pointerType: 'mouse', isPrimary: true };
      dispatch(vp.el, mouseEvent('pointer' + type, init));
      dispatch(vp.el, mouseEvent('mouse' + type, init));
    };
    move(vp, ...at(0));
    await sleep(150);
    mouse('down', at(0), 1);
    for (let i = 1; i <= 6; i++) {
      await sleep(60);
      mouse('move', at(i / 6), 1);
    }
    mouse('up', at(1), 0);
    await sleep(1500);
    key('Escape');
    measuredView = null;
    openedOn = null;
    const now = await openSketchView();
    if (!now.ok) return now;
    const zoomed = now.pxPerMm > frame.pxPerMm * 1.02;
    const seen = onCanvas(now, area.map((p) => toPx(now, p)));
    if (guess && !(seen && now.pxPerMm > (0.8 * frame.pxPerMm * frame.size[0]) / (x1 - x0))) {
      // The model has grown or the view was another one: the view is measured now, so the second go does not guess.
      wholeViews.delete(view);
      return Object.assign(await zoomOnce(from, to), { before: frame.pxPerMm });
    }
    // A window almost as large as the canvas hardly changes the view (seen live 2026-12-25: zoomTo called twice with the
    // same area said it had failed). With the area in view there was nothing left to do.
    if (!zoomed && seen && frame.size[0] / (x1 - x0) < 1.3) return { ok: true, pxPerMm: now.pxPerMm, before: start.pxPerMm };
    return { ok: zoomed && seen, missed: zoomed ? undefined : true, pxPerMm: now.pxPerMm, before: start.pxPerMm,
      reason: !zoomed ? 'The view did not zoom' : seen ? undefined : 'The area or the Origin is off screen after the zoom' };
  }

  /**
   * The view a sketch just opened on, taken from the last one on that plane, or null to measure it: when it was never
   * measured, or the canvas has another size. Measuring takes about 9 s and this view only
   * aims the zoom window, or the way out to a wider view. What that gave is always measured, which shows a wrong guess.
   */
  function guessedView(view) {
    const frame = view && !measuredView ? wholeViews.get(view) : null;
    if (!frame) return null;
    const r = viewport().el.getBoundingClientRect();
    if (Math.abs(r.width - frame.size[0]) > 1 || Math.abs(r.height - frame.size[1]) > 1) return null;
    return frame;
  }

  /**
   * After a zoomTo: when a point ([u, v] mm) is off the canvas, go back to the plane's named view, which shows
   * everything, and measure it. Returns the frame, the same one when every point is on the canvas. (Onshape's Z
   * zooms out by uneven steps, read live 2026-12-25: four presses went from 9.7 to about 0.65 px/mm.)
   */
  async function zoomOutFor(frame, points) {
    const seen = (f) => points.map((p) => toPx(f, p)).every((xy) => xy.every((n, i) => Math.abs(n) < f.size[i] / 2 - 20));
    if (seen(frame)) return frame;
    // Not moved since the sketch opened: this is the named view already.
    if (showsWhole()) return stepOut(frame, seen);
    key('Escape');
    await sleep(200);
    const view = { '0,1': 'Top', '0,2': 'Front', '1,2': 'Right' }[frame.axes.join()];
    viewFor(view);
    await sleep(1500);
    measuredView = null;
    openedOn = { sketch: openSketchName(), view };
    const whole = await openSketchView();
    return whole.ok ? stepOut(whole, seen) : whole;
  }

  // One press of Onshape's Z, about the middle of the canvas (read live 2026-12-26 from 5.25 px/mm: 3.00, then 1.71).
  const Z_STEP = 1 / 1.75;

  /** A view as it should be after n presses of Z. */
  const furtherOut = (frame, n) => Object.assign({}, frame, { origin: frame.origin.map((x) => x * Z_STEP ** n) },
    ...['sx', 'sy', 'pxPerMm'].map((k) => ({ [k]: frame[k] * Z_STEP ** n })));

  /**
   * Zoom out with Z until good(view), for what the named view does not show: that one fits the model, and a sketch can be
   * larger. The presses are worked out and the view they gave is measured. Returns the last view, good or not.
   */
  async function stepOut(frame, good) {
    let now = frame;
    for (let go = 0; go < 3 && now.ok && !good(now); go++) {
      let n = 1;
      while (n < 8 && !good(furtherOut(now, n))) n += 1;
      key('Escape');
      await sleep(200);
      // Sent to a focused field the key would be typed into it.
      if (doc.activeElement && doc.activeElement !== doc.body && doc.activeElement.blur) doc.activeElement.blur();
      for (let i = 0; i < n; i++) {
        key('z');
        await sleep(400);
      }
      await sleep(1100);
      measuredView = null;
      openedOn = null;
      now = await openSketchView();
    }
    return now;
  }

  /** Whether the area and the Origin are on the canvas after dragging zoomWindow's window, or as it is when it has none. */
  function windowShows(frame, from, to) {
    const { corners, problem } = zoomWindow(frame, from, to);
    if (problem) return true;
    const k = corners ? frame.size[0] / (corners[1][0] - corners[0][0]) : 1;
    const mid = corners ? [0, 1].map((i) => (corners[0][i] + corners[1][i]) / 2) : [0, 0];
    return onCanvas(frame, [from, to, [0, 0]].map((p) => toPx(frame, p).map((x, i) => (x - mid[i]) * k)));
  }

  /** The part of the sketch plane a view shows, as the { from, to } (mm) that zoomTo brings back. */
  function seenBox(frame) {
    // In from the edges by the room zoomWindow adds back: for labels, and across for the view cube.
    const half = [frame.size[0] / 2 - VIEW_CUBE[0] - 10, frame.size[1] / 2 - 70].map((n) => Math.max(n, 30));
    const at = (sign) => [frame.sx, frame.sy].map((s, i) => (sign * half[i] - frame.origin[i]) / s);
    const [a, b] = [at(-1), at(1)];
    return { from: a, to: b };
  }

  /**
   * The window to drag (px from the canvas centre) so that the box from-to and the Origin fill the canvas with
   * room for labels: { corners }, {} when the view is already as close as that, or { problem }.
   */
  function zoomWindow(frame, from, to) {
    const pts = [from, to, [0, 0]].map((p) => toPx(frame, p));
    const span = [0, 1].map((i) => [Math.min(...pts.map((p) => p[i])), Math.max(...pts.map((p) => p[i]))]);
    // 70 px each side for labels; Onshape fits the dragged window whole, whatever its shape.
    const room = frame.size.map((n) => n - 140);
    if (Math.min(...room) < 60) return { problem: 'The viewport is too small to work in: make the browser window larger' };
    const spread = span.map(([lo, hi]) => Math.max(hi - lo, 1));
    let k = Math.min(...spread.map((n, i) => room[i] / n));
    // Centred, the box must not reach the view cube in the corner: clear of it beside or below, whichever
    // allows the closer view.
    const clear = frame.size.map((n, i) => (n - 2 * VIEW_CUBE[i] - 20) / spread[i]);
    if (k > clear[0] && k > clear[1]) k = Math.max(...clear);
    if (k <= 1.05) return {};
    const half = frame.size.map((n) => n / k / 2);
    // Kept on the canvas: near an edge the window slides inward.
    const centre = span.map(([lo, hi], i) => {
      const reach = frame.size[i] / 2 - half[i] - 2;
      return Math.max(-reach, Math.min(reach, (lo + hi) / 2));
    });
    return { corners: [[centre[0] - half[0], centre[1] - half[1]], [centre[0] + half[0], centre[1] + half[1]]] };
  }

  /** The open sketch's view, measured once and kept until a sketch opens or closes (see measuredView). */
  async function openSketchView() {
    const sketch = openSketchName();
    if (measuredView && measuredView.sketch === sketch) return measuredView.frame;
    const frame = await sketchFrame();
    if (frame.ok) {
      measuredView = { sketch, frame };
      if (showsWhole()) wholeViews.set(openedOn.view, frame);
    }
    return frame;
  }

  // ---------- constrain and draw in mm (0.49.0) ----------

  /**
   * constrain and draw with points in the sketch plane's mm instead of screen px: constrain('Horizontal',
   * [[15, 0]], { mm: true }). For constrain, each point is pressed once first and has to select a point or a curve;
   * what it selected comes back in `took`, so a press on empty canvas or on a region is reported before the
   * constraint is tried. Names of rows ('Origin', 'Right') are left as they are. Constraint icons are hidden
   * meanwhile. Without mm the points are px from the viewport centre, as before.
   */
  const withMm = (action, check) => async (name, points, { mm } = {}) => {
    if (!mm) return action(name, points);
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const rows = (p) => check && typeof p === 'string';
    if (!Array.isArray(points) || !points.length || !points.every((p) => rows(p) || isUV(p))) {
      return { ok: false, reason: 'With mm, give one or more points [u, v] in mm' + (check ? " (or a row's name, such as 'Origin')" : '') };
    }
    const frame = await openSketchView();
    if (!frame.ok) return frame;
    const px = points.map((p) => (rows(p) ? p : toPx(frame, p)));
    if (!onCanvas(frame, px.filter((p) => typeof p !== 'string'))) return { ok: false, reason: 'A point is off screen: zoom out (zoomTo)' };
    await hidePartsForSketch();
    return iconsHidden(async () => {
      const took = [];
      if (check) {
        const vp = viewport();
        key('Escape');
        for (const [i, p] of px.entries()) {
          if (typeof p === 'string') {
            took.push(p);
            continue;
          }
          const text = (await readoutAt(vp, p[0], p[1], null, 1500)) || '';
          if (!text || SEL.regionReadout.test(text)) {
            return { ok: false, constraint: name, took, reason: 'Nothing to constrain at ' + JSON.stringify(points[i]) + (text ? ': the press selects a face' : '') };
          }
          took.push(text);
        }
      }
      const r = await action(name, px);
      return check ? Object.assign(r, { took }) : r;
    });
  };

  // ---------- trim (0.38.0) ----------

  /**
   * Trim the open sketch with Onshape's Trim tool: each point of `at` ([u, v] mm in the plane) is pressed
   * on the piece of curve to remove, which Onshape cuts back to the nearest crossings. Each point is
   * checked before (a curve must be there) and after (no curve must be left there: a region's area may
   * read instead), so a press that took a dimension's text or missed is reported. Returns { ok, trimmed: [{ at, ok, before, after }], state }.
   */
  async function trimSketch({ at } = {}) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const points = Array.isArray(at) && at.length && at.every(isUV) ? at : null;
    if (!points) return { ok: false, reason: 'at needs one or more points [u, v] in mm, each on a piece of curve to trim away' };
    const frame = await openSketchView();
    if (!frame.ok) return frame;
    const px = points.map((p) => toPx(frame, p));
    if (!onCanvas(frame, px)) return { ok: false, reason: 'A point is off screen: zoom out (zoomTo)' };
    await hidePartsForSketch();
    const vp = viewport();
    const trimmed = [];
    for (let i = 0; i < points.length; i++) {
      const [x, y] = px[i];
      key('Escape');
      const before = (await readoutAt(vp, x, y)) || '';
      if (!before || SEL.regionReadout.test(before)) {
        trimmed.push({ at: points[i], ok: false, before, reason: 'No curve at this point' });
        continue;
      }
      await activate(SEL.sketchTools.trim);
      await sleep(300);
      // Trim acts on the piece the pointer hovers, highlighted a moment after the pointer arrives: a press
      // with no hover first trims nothing (read live 2026-12-24; a real hover then a click trimmed). So the
      // pointer comes in over a few steps and rests before the press.
      await hoverCanvas(vp, x, y);
      press(vp.el, { x: vp.cx + x, y: vp.cy + y, target: vp.el, hovered: true });
      await sleep(800);
      key('Escape');
      await sleep(300);
      const after = (await readoutAt(vp, x, y)) || '';
      // A press where the piece was can now land inside a region, which reads "Area: …": no curve is there.
      const gone = !after || SEL.regionReadout.test(after);
      trimmed.push({ at: points[i], ok: gone, before, after, reason: gone ? undefined : 'A curve is still there after the trim' });
    }
    const state = await sketchState();
    const bad = trimmed.find((t) => !t.ok);
    return { ok: !bad && !/^error/.test(state), trimmed, state, reason: bad ? bad.reason + ' at ' + JSON.stringify(bad.at) : undefined };
  }

  const trim = (options) => iconsHidden(() => trimSketch(options));

  // ---------- sketch fillet (0.42.0) ----------

  // Onshape's Sketch fillet previews at the last radius typed, and opens its value box only if that fits. Kept on the
  // page, as Onshape's own memory is, so that it outlives an injection. A radius typed by hand is not seen here.
  const RADIUS_KEY = '__ghostDraftFilletRadius';
  const lastRadius = () => win[RADIUS_KEY] || SEL.filletRadius;

  /**
   * Three points (px) of a line with one bend that a fillet of `radius` px fits: legs of 60 px, bent so little that
   * the fillet takes at most 30 px of each. at is the bend.
   */
  function bentLine([x, y], radius) {
    // A fillet takes radius / tan(angle / 2) of each leg.
    const turn = Math.PI - 2 * Math.max(Math.atan(radius / 30), Math.PI / 4);
    return [[x - 60, y], [x, y], [x + 60 * Math.cos(turn), y - 60 * Math.sin(turn)]];
  }

  /**
   * Where to press corner i of `px` for Sketch fillet. Its preview has a drag handle from the first corner inward,
   * about 60 px long, and a corner under that is not picked (seen live 2026-12-25: 7.5 by 6 mm at 6.8 px/mm, three
   * corners of four rounded). So a corner that near is pressed 8 px beyond, where the point is still picked.
   * radius: the preview's, in px.
   */
  function cornerPress(px, i, radius) {
    const [dx, dy] = [px[i][0] - px[0][0], px[i][1] - px[0][1]];
    const far = Math.hypot(dx, dy);
    if (!(far > 0) || far > 0.42 * radius + 75) return px[i];
    return [px[i][0] + (8 * dx) / far, px[i][1] + (8 * dy) / far];
  }

  /**
   * Whether the corner at p (mm) is round: an arc of radius r begins on a side r from a square corner, and only then
   * is there a point. Level and upright sides only.
   */
  async function roundedAt(frame, p, r) {
    const vp = viewport();
    for (const [du, dv] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const want = [p[0] + r * du, p[1] + r * dv];
      const [x, y] = toPx(frame, want);
      const [cx, cy] = toPx(frame, p);
      const far = Math.hypot(x - cx, y - cy);
      // On it, then a little further from the corner's own point.
      for (const k of [0, 3]) {
        const read = await pointAt(vp, x + (k * (x - cx)) / far, y + (k * (y - cy)) / far);
        if (read && [0, 1].every((i) => Math.abs(read[frame.axes[i]] - want[i]) <= 1e-3)) return true;
      }
    }
    return false;
  }

  /**
   * Make `text` the radius that Sketch fillet tries first, where the one it has does not fit: a bent line is drawn in
   * an empty spot, rounded with it, and undone. The spot has to read empty before and as a line once it is drawn: only
   * then does a spot that no longer reads as one mean that the line is gone (seen live 2026-12-25: a point of another
   * sketch lay there, and the line stayed). Nothing drawn earlier is taken back. Returns { ok, undone } or { ok: false, reason, sketchModified }.
   */
  async function primeRadius(frame, avoid, text) {
    const vp = viewport();
    const at600 = async ([x, y]) => (await readoutAt(vp, x, y, null, 600)) || '';
    const isCurve = async (p) => SEL.lengthReadout.test(await at600(p));
    // Nothing, or the face of a closed shape, which does not take a press meant for a line on it.
    const isEmpty = async (p) => /^(Area|$)/.test(await at600(p));
    // Where each leg is looked for: 20 px from its free end, so clear of the fillet (at most 30 px of the 60).
    const marksOf = ([a, b, c]) => [[a, b], [c, b]].map(([end, bend]) => [0, 1].map((i) => end[i] + (bend[i] - end[i]) / 3));
    const spots = [0.3, 0, -0.3].flatMap((v) => [-0.25, 0, 0.2].map((u) => [u * frame.size[0], v * frame.size[1]]));
    let line = null;
    for (const at of spots) {
      const pts = bentLine(at, lastRadius() * frame.pxPerMm);
      if (!onCanvas(frame, pts) || avoid.some((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) < 90)) continue;
      const [m1, m2] = marksOf(pts);
      if (!(await isEmpty(m1)) || !(await isEmpty(m2))) continue;
      line = pts;
      break;
    }
    if (!line) return { ok: false, reason: 'no empty spot was found for it' };
    await activate(SEL.sketchTools.line);
    await sleep(300);
    await unsnapped(async () => {
      for (const [x, y] of line) await pressCanvas(vp, x, y);
    });
    key('Escape');
    await sleep(300);
    const marks = marksOf(line);
    const drawn = async () => (await isCurve(marks[0])) || (await isCurve(marks[1]));
    if (!(await drawn())) return { ok: false, sketchModified: true, undone: 0, reason: 'the line drawn for it was not found' };
    await activate(SEL.sketchTools.fillet);
    await sleep(300);
    const [x, y] = line[1];
    await hoverCanvas(vp, x, y);
    press(vp.el, { x: vp.cx + x, y: vp.cy + y, target: vp.el, hovered: true });
    await sleep(600);
    key('Enter');
    const settled = await settledBox(6000);
    if (settled.box) {
      await setField(settled.box, text);
      await sleep(800);
    }
    key('Escape');
    await sleep(300);
    // The last step is this line's own, so one is always undone; then until neither leg is there.
    let undone = 0;
    let left = true;
    while (left && undone < 8) {
      await activate(SEL.tools.undo);
      await sleep(900);
      undone += 1;
      left = await drawn();
    }
    if (left) return { ok: false, sketchModified: true, undone, reason: 'the line drawn for it could not be undone' };
    return settled.box ? { ok: true, undone } : { ok: false, undone, reason: 'no radius box opened there either' };
  }

  /**
   * Round corners of the open sketch with Onshape's Sketch fillet: each `at` ([u, v] mm) a corner point,
   * `radius` mm, a length variable ("#r") or other text. All corners are pressed first, then Enter opens one
   * value box: Onshape gives the first corner the radius and ties the others to it by Equal (read live
   * 2026-12-25), so the whole group has one size to change. Checked: a point is at each corner before, the
   * box opened and closed on the radius, no straight edge still reaches a corner, and the sketch is not in
   * error. Returns { ok, radius, filleted: [{ at, ok, checked }], state }. room: the largest radius that fits
   * beside each corner, if known: else Onshape's own first try is trusted only when it is no larger than radius.
   * checks: false when the caller checks the corners itself.
   */
  async function filletSketch({ at, radius, room, checks = true, typed = {} } = {}) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const points = Array.isArray(at) && at.length && at.every(isUV) ? at : null;
    if (!points) return { ok: false, reason: 'at needs one or more corner points [u, v] in mm' };
    if (!(finiteMm(radius) ? radius > 0 : typeof radius === 'string' && radius.trim())) {
      return { ok: false, reason: 'radius must be a positive number of mm or text such as "#r"' };
    }
    const frame = await openSketchView();
    if (!frame.ok) return frame;
    const px = points.map((p) => toPx(frame, p));
    if (!onCanvas(frame, px)) return { ok: false, reason: 'A corner is off screen: zoom out (zoomTo)' };
    await hidePartsForSketch();
    const vp = viewport();
    const text = typed.radius || (typeof radius === 'number' ? radius + ' mm' : radius.trim());
    key('Escape');
    const missing = [];
    for (const p of points) if (!(await checkPoint(frame, p)).ok) missing.push(p);
    if (missing.length) return { ok: false, reason: 'No corner point at ' + missing.map((p) => JSON.stringify(p)).join(', ') };
    // A straight edge next to each corner, 10 px out: once the corner is round, nothing straight is left there.
    // Only told for a radius that clears that spot on screen.
    const clear = typeof radius === 'number' && radius * frame.pxPerMm >= 18;
    const edges = [];
    for (const [x, y] of clear && checks ? px : []) edges.push(await straightNear(vp, x, y));
    const want = typeof radius === 'number' ? radius : amountOf(text, 'length');
    let primed;
    if (lastRadius() > (room || want || 0) + 1e-9) {
      primed = await primeRadius(frame, px, text);
      if (primed.sketchModified) return { ok: false, sketchModified: true, radius: text, primed, reason: 'Setting the radius first failed: ' + primed.reason };
      win[RADIUS_KEY] = primed.ok && want ? want : undefined;
    }
    await activate(SEL.sketchTools.fillet);
    await sleep(300);
    for (let i = 0; i < px.length; i++) {
      const [x, y] = cornerPress(px, i, lastRadius() * frame.pxPerMm);
      // Coming from outside, not over the handle, which would keep the pointer.
      await hoverCanvas(vp, x, y, i ? [Math.sign(px[i][0] - px[0][0]) || 1, Math.sign(px[i][1] - px[0][1]) || 1] : undefined);
      press(vp.el, { x: vp.cx + x, y: vp.cy + y, target: vp.el, hovered: true });
      await sleep(600);
    }
    key('Enter');
    const settled = await settledBox(6000);
    if (!settled.box) {
      key('Escape');
      await sleep(300);
      // A larger radius typed by hand in this page would do this, and is not known here: set the radius first next time.
      if (!primed) win[RADIUS_KEY] = SEL.unknownFilletRadius;
      // Onshape previews corners at the last radius typed (20 mm in a fresh page), and opens no box while that does
      // not fit. It can still round some of the corners at that radius (seen live 2026-12-25: R20 on 28 by 24).
      return { ok: false, sketchModified: true, radius: text, primed, reason: settled.unsettled ? 'The radius box kept changing (undone)'
        : 'No radius box opened, so the radius may not fit: a side with two round corners has to be longer than twice the radius. Some corners may be round now: cancelSketch(), then draw it again' + (primed ? ' with a smaller radius' : ': the radius is then set on a helper line first') };
    }
    await setField(settled.box, text);
    await sleep(800);
    const closed = !visible(doc.querySelector(SEL.canvasValueBox));
    if (closed) win[RADIUS_KEY] = want || undefined;
    key('Escape');
    await sleep(300);
    const filleted = [];
    for (const [i, p] of points.entries()) {
      const spot = edges[i];
      const sharp = !!spot && SEL.lengthReadout.test((await readoutAt(vp, spot[0], spot[1], null, 600)) || '');
      // Without such a spot: the point where the arc begins, on a side that is level or upright.
      const round = checks && !spot && closed && want * frame.pxPerMm >= 5 && (await roundedAt(frame, p, want));
      // The first corner carries the radius dimension: its label covers that point, and shows that it is round. A
      // press on any other can be lost without a sign (seen live 2026-12-25), so not being able to tell is not ok.
      const known = !checks || !!spot || round || i === 0;
      filleted.push({ at: p, ok: closed && !sharp && known, checked: !!spot || round,
        reason: !closed ? 'The radius box stayed open' : sharp ? 'The corner is still sharp'
          : known ? undefined : 'Could not check that the corner is round: look at it, or zoom in (zoomTo) before rounding, corner' });
    }
    const state = await sketchState();
    const bad = filleted.find((f) => !f.ok);
    return { ok: !bad && !/^error/.test(state), radius: text, primed, filleted, state,
      sketchModified: bad ? true : undefined,
      reason: bad ? bad.reason + ' at ' + JSON.stringify(bad.at) : /^error/.test(state) ? 'The sketch is in error: ' + state : undefined };
  }

  /** A spot 10 px from px (x, y) where a press selects a straight edge, or null. Level and upright edges first. */
  async function straightNear(vp, x, y) {
    for (const deg of [0, 90, 180, 270, 45, 135, 225, 315]) {
      const at = [x + 10 * Math.cos((deg * Math.PI) / 180), y + 10 * Math.sin((deg * Math.PI) / 180)];
      if (SEL.lengthReadout.test((await readoutAt(vp, at[0], at[1], null, 600)) || '')) return at;
    }
    return null;
  }

  const sketchFillet = (options) => withSizes(options, ['radius'], (o) => iconsHidden(() => filletSketch(o)));

  // ---------- offset (0.39.0) ----------

  /** Move the pointer onto px [x, y] (from the viewport centre) in small steps and rest, as a hover. from: the side it comes from. */
  async function hoverCanvas(vp, x, y, from = [-1, -1]) {
    for (let k = 8; k >= 0; k--) {
      move(vp, vp.cx + x + from[0] * k * 2, vp.cy + y + from[1] * k);
      await sleep(80);
    }
    await sleep(600);
  }

  const isCurveReadout = (text) => !!text && !SEL.regionReadout.test(text);

  /**
   * Where to press for an offset, all in the plane's mm. lines: segments [[u, v], [u, v]] offset together
   * toward side (a point on that side of the first line). circle: { center, diameter } offset 'out' or
   * 'in'. Returns { picks, hover, preview, check, sign } or { problem }: picks are on the curves; hover
   * chooses the side; preview is on Onshape's preview curve (SEL.offsetPreview mm out) away from where the
   * preview's distance label shows, which is on the hover's ray (read live 2026-12-24); check is where the
   * new curve must be once `distance` is typed.
   */
  function offsetPlan({ lines, circle, side, distance } = {}) {
    if (!(finiteMm(distance) ? distance > 0 : typeof distance === 'string' && distance.trim())) {
      return { problem: 'distance must be a positive number of mm or text such as "#gap"' };
    }
    const d = finiteMm(distance) ? distance : null;
    const pre = SEL.offsetPreview.distance;
    if (circle !== undefined) {
      if (lines !== undefined) return { problem: 'Give lines or circle, not both' };
      if (!(circle && isUV(circle.center) && finiteMm(circle.diameter) && circle.diameter > 0)) {
        return { problem: 'circle needs center: [u, v] and diameter in mm' };
      }
      if (side !== 'out' && side !== 'in') return { problem: "side must be 'out' or 'in' for a circle" };
      const r = circle.diameter / 2;
      const sign = side === 'out' ? 1 : -1;
      if (sign < 0 && (r <= pre || (d !== null && r <= d))) return { problem: 'An inward offset must be smaller than the radius' };
      const at = (deg, rr) => [circle.center[0] + rr * Math.cos((deg * Math.PI) / 180), circle.center[1] + rr * Math.sin((deg * Math.PI) / 180)];
      return { picks: [at(200, r)], hover: at(200, r + sign * (pre + 3)), preview: at(260, r + sign * pre),
        check: d === null ? null : at(135, r + sign * d) };
    }
    if (!(Array.isArray(lines) && lines.length && lines.every(isSegment))) {
      return { problem: 'Give lines: segments [[u, v], [u, v]] in mm, or circle: { center, diameter }' };
    }
    if (!isUV(side)) return { problem: 'side needs a point [u, v] in mm on the side to offset to' };
    const [a, b] = lines[0];
    const dir = unit([b[0] - a[0], b[1] - a[1]]);
    let n = [-dir[1], dir[0]];
    const s = (side[0] - a[0]) * n[0] + (side[1] - a[1]) * n[1];
    if (Math.abs(s) < 1e-6) return { problem: 'side must be off the first line' };
    if (s < 0) n = [-n[0], -n[1]];
    const along = (t, out) => [a[0] + t * (b[0] - a[0]) + out * n[0], a[1] + t * (b[1] - a[1]) + out * n[1]];
    const picks = lines.map((g) => [g[0][0] + 0.4 * (g[1][0] - g[0][0]), g[0][1] + 0.4 * (g[1][1] - g[0][1])]);
    return { picks, hover: along(0.25, pre + 3), preview: along(0.75, pre), check: d === null ? null : along(0.5, d) };
  }

  /**
   * Offset sketch curves with Onshape's Offset tool: lines (segments offset together, toward side) or a
   * circle (out or in), by distance (mm, or text such as "#gap"). The curves are pressed, the pointer rests
   * on the chosen side, the preview is pressed, and the distance is typed in the box Onshape opens. Checked
   * before (a curve under each pick) and after (a curve where the offset must be, for a numeric distance).
   * Returns { ok, distance, found, state }.
   */
  async function offsetSketch(options = {}) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const plan = offsetPlan(options);
    if (plan.problem) return { ok: false, reason: plan.problem };
    const frame = await openSketchView();
    if (!frame.ok) return frame;
    const pts = [...plan.picks, plan.hover, plan.preview, ...(plan.check ? [plan.check] : [])].map((p) => toPx(frame, p));
    if (!onCanvas(frame, pts)) return { ok: false, reason: 'A point is off screen: zoom out (zoomTo)' };
    await hidePartsForSketch();
    const vp = viewport();
    const px = plan.picks.map((p) => toPx(frame, p));
    for (let i = 0; i < px.length; i++) {
      key('Escape');
      const before = await readoutAt(vp, px[i][0], px[i][1]);
      if (!isCurveReadout(before)) return { ok: false, reason: 'No curve at ' + JSON.stringify(plan.picks[i]), before };
    }
    key('Escape');
    await activate(SEL.sketchTools.offset);
    await sleep(300);
    for (const [x, y] of px) {
      await hoverCanvas(vp, x, y);
      press(vp.el, { x: vp.cx + x, y: vp.cy + y, target: vp.el, hovered: true });
      await sleep(400);
    }
    // The side first, then a press on the preview curve away from its label: a press on empty canvas does
    // nothing, and the preview's label and flip arrow take presses for themselves.
    const hover = toPx(frame, plan.hover);
    await hoverCanvas(vp, hover[0], hover[1]);
    const at = toPx(frame, plan.preview);
    await hoverCanvas(vp, at[0], at[1]);
    press(vp.el, { x: vp.cx + at[0], y: vp.cy + at[1], target: vp.el, hovered: true });
    // The box can take seconds to open on a busy machine (seen live 2026-12-24: it showed after the check
    // had given up); Enter with the preview showing opens it too.
    let settled = await settledBox(6000);
    if (!settled.box && !settled.unsettled) {
      key('Enter');
      settled = await settledBox(6000);
    }
    if (!settled.box) {
      key('Escape');
      await sleep(300);
      return { ok: false, reason: settled.unsettled ? 'The distance box kept changing and never settled (undone)'
        : 'No distance box opened: the curves or the press on the preview missed' };
    }
    const text = typeof options.distance === 'number' ? options.distance + ' mm' : String(options.distance).trim();
    await setField(settled.box, text);
    await sleep(800);
    const closed = !visible(doc.querySelector(SEL.canvasValueBox));
    key('Escape');
    await sleep(300);
    let found = null;
    if (plan.check) {
      const q = toPx(frame, plan.check);
      found = (await readoutAt(vp, q[0], q[1])) || '';
    }
    const state = await sketchState();
    const ok = closed && !/^error/.test(state) && (found === null || isCurveReadout(found));
    return { ok, distance: text, found, state,
      reason: ok ? undefined : !closed ? 'The distance box stayed open' : /^error/.test(state) ? 'The sketch is in error: ' + state
        : 'No curve where the offset should be' };
  }

  const offset = (options) => iconsHidden(() => offsetSketch(options));

  // ---------- slot (0.40.0) ----------

  /**
   * Which plane a slot's ends mirror each other about: 0 for u = 0, 1 for v = 0, null for neither. Ends given by
   * variables count only if they mirror each other at every value, not just at the ones the variables have now.
   */
  async function slotTwin(from, to, typed = {}) {
    for (const i of [0, 1]) {
      if (from[i] !== -to[i] || from[1 - i] !== to[1 - i]) continue;
      const a = { mm: from[i], text: typed.from && typed.from[i] };
      const b = { mm: to[i], text: typed.to && typed.to[i] };
      if (!a.text && !b.text) return i;
      const always = await staysZero(sumText(b, a, 1));
      if (always) return i;
    }
    return null;
  }

  /**
   * The area { from, to } (mm) to zoom to so that a slot between these ends shows at the 20 mm that Onshape draws it wide,
   * with 50 px round it, or null when the view shows that already. Exported for tests.
   */
  function slotRoom(frame, from, to) {
    const r = SEL.slotWidth / 2;
    const [du, dv] = unit([to[0] - from[0], to[1] - from[1]]);
    const mid = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    const rim = [[mid[0] - r * dv, mid[1] + r * du], [mid[0] + r * dv, mid[1] - r * du],
      [from[0] - r * du, from[1] - r * dv], [to[0] + r * du, to[1] + r * dv]];
    if (rim.every((p) => toPx(frame, p).every((x, i) => Math.abs(x) < frame.size[i] / 2 - 50))) return null;
    const corner = (pick) => [0, 1].map((i) => pick(...rim.map((p) => p[i])));
    return { from: corner(Math.min), to: corner(Math.max) };
  }

  /**
   * A straight slot from `from` to `to` ([u, v] mm, the centres of its round ends) of `width` mm, fully
   * defined. The centre line is drawn and Onshape's Slot tool placed round it; Onshape draws it at its own
   * width (worked out from the line's length and the slot's area) with its own width dimension. The line
   * then gets its length, the from end its place from the planes and the line its direction (Horizontal,
   * Vertical, or the to end placed across), and last the width dimension is typed. Coordinates given as text
   * are typed as text; the length is then their difference, so both ends follow. Checked: both ends read
   * back exactly, the sketch is fully defined, and the slot's area where it can be read. Adds 4 dimensions
   * and a constraint (or 5 dimensions). Returns { ok, tries, placedWidth, length, placed, widthSet, area, ends, state }.
   * A failure after drawing returns sketchModified: true and leaves what was drawn (cancelSketch() to start over).
   * For shapes: span is the length to type, a number or text; related and around place it from an earlier rectangle (see
   * placedCircle), by the end nearer that edge.
   */
  async function slotSketch({ from, to, width, span, related = [], around, typed = {} } = {}) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    if (!(isUV(from) && isUV(to))) return { ok: false, reason: 'from and to need [u, v] in mm: the centres of the slot\'s ends' };
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    if (!(len > 1e-6)) return { ok: false, reason: 'from and to must differ' };
    if (!(finiteMm(width) && width > 0)) return { ok: false, reason: 'width must be a positive number of mm' };
    // The two ends' coordinates as text: a variable or an expression is typed as such, so the slot follows it.
    const textAt = (name, i) => typed[name] && typed[name][i];
    const varies = (i) => !!(textAt('from', i) || textAt('to', i));
    const end = (name, i) => ({ mm: name === 'to' ? to[i] : from[i], text: textAt(name, i) });
    const apart = (i) => (to[i] < from[i] ? sumText(end('from', i), end('to', i)) : sumText(end('to', i), end('from', i)));
    for (const i of [0, 1]) {
      // Level (or upright) only at today's values: Horizontal would then hold it so when they change.
      if (varies(i) && Math.abs(to[i] - from[i]) < 1e-9 && !(await staysZero(apart(i)))) {
        return { ok: false, reason: 'from and to have the same ' + 'uv'[i] + ' only at the variables\' values now: give both the same text' };
      }
    }
    let frame = await openSketchView();
    if (!frame.ok) return frame;
    // The view the caller had, to go back to when this leaves it.
    let asked = null;
    const dir = [(to[0] - from[0]) / len, (to[1] - from[1]) / len];
    const n = [-dir[1], dir[0]];
    const r = width / 2;
    const along = (t, out) => [from[0] + t * (to[0] - from[0]) + out * n[0], from[1] + t * (to[1] - from[1]) + out * n[1]];
    const ends = [[from[0] - dir[0] * r, from[1] - dir[1] * r], [to[0] + dir[0] * r, to[1] + dir[1] * r]];
    if (!onCanvas(frame, [...ends, along(0.5, r), along(0.5, -r)].map((p) => toPx(frame, p)))) {
      return { ok: false, reason: 'The slot would be off screen: zoom out (zoomTo)' };
    }
    if (r * frame.pxPerMm < 8) return tooSmall(2 * r * frame.pxPerMm, 16);
    // Onshape draws it 20 mm wide first, so that has to fit, with room for its labels: zoomed in on a slot of 6 x 2 mm
    // it did not (seen live 2026-12-26 at 46 px/mm), and no side of it could be read or placed.
    const drawnBox = slotRoom(frame, from, to);
    if (drawnBox) {
      const back = seenBox(frame);
      const out = await zoomTo(drawnBox);
      const seen = await openSketchView();
      if (!out.ok || !seen.ok) return { ok: false, reason: 'The view could not be zoomed out for the slot: ' + (out.reason || seen.reason) };
      asked = back;
      frame = seen;
    }
    await hidePartsForSketch();
    const vp = viewport();
    const a = toPx(frame, from);
    const b = toPx(frame, to);
    await drawLineBetween(vp, a, b);
    // From here the sketch holds what was drawn: a failure says so rather than undoing an unknown number
    // of steps, which could take back the caller's own geometry.
    const left = (result) => Object.assign(result, { ok: false, sketchModified: true,
      reason: result.reason + '. The centre line and slot drawn so far are left in the sketch: cancelSketch() to start again' });
    // Read at more spots than the middle: another shape's dimension text can lie there (seen live 2026-12-25).
    const drawnLen = await sideLength(frame, from, to, 4 / frame.pxPerMm);
    if (drawnLen === null) return left({ reason: 'The centre line does not read where it was drawn' });
    // Whether the slot is there: a side at Onshape's usual width, as long as the centre line. null: no side can be seen.
    const drawnSides = async () => {
      const spots = [0.35, 0.65].flatMap((t) => [1, -1].map((d) => toPx(frame, along(t, (d * SEL.slotWidth) / 2)))).filter((p) => onCanvas(frame, [p]));
      if (!spots.length) return null;
      for (const p of spots) {
        const m = SEL.lengthReadout.exec((await readoutAt(vp, p[0], p[1])) || '');
        if (m && Math.abs(Number(m[1]) - drawnLen) <= 0.01 * drawnLen) return true;
      }
      return false;
    };
    // A placing press on a dimension already in the sketch selects that dimension, and only the centre line is
    // there (seen live 2026-12-25, with the label of a rectangle above the line). So the slot is looked for, and
    // placed again from the other side of the line and further along it.
    let there = false;
    let tries = 0;
    for (const [t, d] of [[0.3, 1], [0.3, -1], [0.7, -1], [0.7, 1]]) {
      tries += 1;
      key('Escape');
      await activate(SEL.sketchTools.slot);
      await sleep(400);
      const pick = toPx(frame, along(t, 0));
      await hoverCanvas(vp, pick[0], pick[1]);
      press(vp.el, { x: vp.cx + pick[0], y: vp.cy + pick[1], target: vp.el, hovered: true });
      await sleep(500);
      // Wherever it is placed, the slot gets Onshape's own width: only clear of the line, for a narrow one seen from afar.
      const side = toPx(frame, along(t, d * Math.max(r, 12 / frame.pxPerMm)));
      // Unsnapped, as the line was, so the placing press takes no constraint to nearby geometry.
      await unsnapped(async () => {
        for (let i = 1; i <= 8; i++) {
          move(vp, vp.cx + pick[0] + ((side[0] - pick[0]) * i) / 8, vp.cy + pick[1] + ((side[1] - pick[1]) * i) / 8);
          await sleep(80);
        }
        await hoverCanvas(vp, side[0], side[1]);
        press(vp.el, { x: vp.cx + side[0], y: vp.cy + side[1], target: vp.el, hovered: true });
        await sleep(1000);
      });
      key('Escape');
      await sleep(300);
      there = await drawnSides();
      if (there !== false) break;
    }
    if (there === false) return left({ reason: 'The Slot tool did not draw the slot round its centre line' });
    // Onshape draws the slot at its own width (20 mm, read live 2026-12-24, whatever the pointer's
    // distance) and dimensions that width itself, so a radius dimension on an end over-defines the sketch.
    // The drawn width is worked out from the centre line's length and the slot's area; the centre line is
    // then held (length, and the from end's place) so that typing the width moves only the sides.
    // Halfway between the centre line and a side first: 8 px beside the line a press reads nothing (read live 2026-12-26).
    // Only with every part hidden: a part in view under the slot answers with its own face's area at every spot
    // (seen live 2026-12-25: a 20 mm slot worked out as 47.5).
    const alone = !!sketchParts() && sketchParts().sketch === openSketchName();
    const readArea = async (wide) => {
      if (!alone) return null;
      const side = (wide / 2) * frame.pxPerMm;
      const steps = [side / 2, -side / 2, 14, -14, 8, -8, 22].filter((px) => Math.abs(px) <= side);
      // The middle first, then nearer the ends: the length's label and line can sit over the middle.
      for (const t of [0.5, 0.3, 0.7]) {
        for (const px of steps) {
          const inside = toPx(frame, along(t, px / frame.pxPerMm));
          const m = /^Area:\s*([\d.]+)/.exec((await readoutAt(vp, inside[0], inside[1])) || '');
          if (m) return Number(m[1]);
        }
      }
      return null;
    };
    const A = await readArea(SEL.slotWidth);
    if (alone && A === null) return left({ reason: 'The slot was not found after placing it: no region reads inside it' });
    const L = drawnLen;
    // Else Onshape's usual width: the width label has to read it before anything is typed there. So too for less than
    // that: the outline of the face the sketch is on, or another shape, cuts the region (seen live 2026-12-26 on the
    // round top of a knob: 16.4 worked out for 20).
    const workedOut = A === null ? 0 : (-L + Math.sqrt(L * L + Math.PI * A)) / (Math.PI / 2);
    const placedWidth = workedOut < SEL.slotWidth ? SEL.slotWidth : workedOut;
    measuredView = { sketch: openSketchName(), frame };
    const kind = Math.abs(dir[1]) < 1e-9 ? 'horizontal' : Math.abs(dir[0]) < 1e-9 ? 'vertical' : 'aligned';
    // A sloping slot between ends that follow variables is held by its run along u instead of its length.
    const run = kind === 'aligned' && !varies(0) && !varies(1) ? 'aligned' : kind === 'vertical' ? 'vertical' : 'horizontal';
    const axis = run === 'vertical' ? 1 : 0;
    const length = await dimensionBetween({ kind: run, from, to,
      value: span !== undefined ? span : run === 'aligned' ? len : !varies(axis) ? Math.abs(to[axis] - from[axis]) : apart(axis) });
    if (!length.ok) return left({ placedWidth, length, reason: 'The slot\'s length was not set: ' + length.reason });
    // The from end placed from the planes as a circle's centre is, labels clear of the slot drawn now.
    const half = (placedWidth / 2) * frame.pxPerMm;
    const fromPx = toPx(frame, from);
    const xs = [a[0], b[0]];
    const ys = [a[1], b[1]];
    // Above, or below when that is off screen (seen live 2026-12-25 with an upright slot near the top); right, or left.
    const clear = (spots) => spots.find((p) => onCanvas(frame, [p])) || spots[0];
    const acrossAt = (p) => clear([Math.min(...ys, frame.origin[1]) - half - 45, Math.max(...ys, frame.origin[1]) + half + 45]
      .map((y) => [(p[0] + frame.origin[0]) / 2, y]));
    const upAt = (p) => clear([Math.max(...xs, frame.origin[0]) + half + 45, Math.min(...xs, frame.origin[0]) - half - 45]
      .map((x) => [x, (p[1] + frame.origin[1]) / 2]));
    const placed = [];
    // Ends in mirror image about a plane are held so (it stays centred when its length changes), which also
    // keeps the centre line square to that plane.
    const mirrored = await slotTwin(from, to, typed);
    const twin = mirrored !== null && related[mirrored] ? null : mirrored;
    const given = (i) => {
      const end = ['right', 'top'].includes(related[i].edge) ? to : from;
      const drawn = around.drawn.concat(shapeGeometry({ profile: slotOutline({ from, to, width: placedWidth }) }));
      return placeRelated(frame, { center: end, diameter: placedWidth, ref: edgeBeside(related[i], from, to, placedWidth / 2, 16 / frame.pxPerMm) },
        i, related[i], Object.assign({}, around, { drawn }), landedAt(frame, end, i));
    };
    placed.push(related[0] ? await given(0) : twin === 0 ? await centreAbout(frame, [fromPx, b], 0)
      : await placeFrom(frame, fromPx, acrossAt(fromPx), from[0], 0, landedAt(frame, from, 0), textAt('from', 0)));
    placed.push(related[1] ? await given(1) : twin === 1 ? await centreAbout(frame, [fromPx, b], 1)
      : await placeFrom(frame, fromPx, upAt(fromPx), from[1], 1, landedAt(frame, from, 1), textAt('from', 1)));
    // Otherwise the centre line's direction: Horizontal or Vertical when it lies along an axis, else the to
    // end placed across too (a length alone leaves the line free to turn).
    const pressLine = toPx(frame, along(0.7, 0));
    if (twin === null) {
      placed.push(kind === 'aligned'
        ? await placeFrom(frame, b, upAt(b), to[1], 1, landedAt(frame, to, 1), textAt('to', 1))
        : await constrain(kind === 'horizontal' ? 'Horizontal' : 'Vertical', [pressLine]));
    }
    const loose = placed.find((d) => !(d && d.ok));
    if (loose !== undefined) return left({ placedWidth, length, placed, reason: 'The slot\'s place was not set' + (loose && loose.reason ? ': ' + loose.reason : '') });
    // Onshape's width label stands straight up (+v) from the `to` end, about twice the width out (read live
    // 2026-12-24: 40 mm for 20 mm, level and sloping slots alike); spots around there are tried, then the
    // same along the slot's side, and the value read is checked before anything is typed.
    // Zoomed in, that is off the top of the canvas (seen live 2026-12-25 at 9.7 px/mm): the view goes out for it.
    const seen = await zoomOutFor(frame, [[to[0], to[1] + 2 * placedWidth + 14 / frame.pxPerMm]]);
    if (!seen.ok) return left({ placedWidth, length, placed, reason: 'The view could not be measured again: ' + seen.reason });
    if (seen !== frame && !asked) asked = seenBox(frame);
    frame = seen;
    const out = (px) => 2 * placedWidth + px / frame.pxPerMm;
    const spots = [[0, 1], n].flatMap((d) => [0, 4, 9, -4, 14].map((px) => toPx(frame, [to[0] + d[0] * out(px), to[1] + d[1] * out(px)])));
    const widthSet = await editLabelNear(vp, spots.filter((p) => onCanvas(frame, [p])), placedWidth, typed.width || width + ' mm');
    if (!widthSet.ok) return left({ placedWidth, length, placed, widthSet, reason: 'The slot\'s width was not set: ' + widthSet.reason });
    // The text stands off the `to` end in proportion to the width, so typing the width moved it (read live 2026-12-25:
    // from 40 mm out at 20 mm to 8 mm out at 4 mm).
    widthSet.label = toMm(frame, widthSet.spot).map((n, i) => to[i] + ((n - to[i]) * width) / placedWidth);
    // Back to the view the caller had, to read the ends and for the next shape: from far off, a narrow slot's side
    // is picked for its centre (seen live 2026-12-25: a 4 mm slot at 2.4 px/mm was exact, and refused).
    if (asked) {
      await zoomTo(asked);
      const near = await openSketchView();
      if (near.ok) frame = near;
    }
    // A slot that was there but not seen, and so placed twice, would still read fully defined: its sides are left
    // at Onshape's width.
    if (tries > 1 && Math.abs(width - SEL.slotWidth) > 0.5 && (await drawnSides())) {
      return left({ tries, placedWidth, length, placed, widthSet, reason: 'The slot was placed twice' });
    }
    // The region's area, where it can be read: only the right length and width give it. In a narrow slot
    // the length's label and line can cover every spot tried (seen live 2026-12-24 on an 8 mm sloping slot
    // that extruded exactly), so an unread area is reported as null and the ends and state decide.
    const wantArea = len * width + (Math.PI * width * width) / 4;
    const area = await readArea(width);
    const areaOk = area === null || Math.abs(area - wantArea) <= 0.01;
    const placedEnds = [await checkPoint(frame, from), await checkPoint(frame, to)];
    const state = await sketchState();
    const ok = areaOk && placedEnds.every((e) => e.ok) && state === 'defined';
    const labels = labelsOf(frame, [['length', length, length.expected], ['width', widthSet, width],
      ...[0, 1].map((i) => [related[i] ? related[i].name : 'uv'[i], placed[i]])]);
    return { ok, sketchModified: !ok || undefined, labels, tries, placedWidth, length, placed, widthSet, area, ends: placedEnds, state,
      reason: ok ? undefined : !areaOk ? 'The slot\'s area reads ' + area + ' mm², not ' + wantArea.toFixed(3)
        : !placedEnds.every((e) => e.ok) ? 'The slot\'s ends are not where they should be' : 'The sketch is ' + state };
  }

  // ---------- polygon (0.41.0) ----------

  /**
   * A regular polygon of `sides` (3 to 99) round a circle of `diameter` mm that touches the middle of every
   * edge (across flats for an even number of sides), centred at `center` ([u, v] mm) with one edge flat
   * along the bottom (-v), fully defined. Drawn with Onshape's Inscribed polygon, whose second press marks
   * the middle of an edge (read live 2026-12-24 with 5, 6 and 12 sides: the construction circle sits inside,
   * touching each edge's middle, where a point is), so it is pressed diameter / 2 straight below the centre.
   * Then the centre is placed as a circle's is (on the Origin, from the planes, or from earlier shapes in shapes(): ties,
   * related and around as in placedCircle, near what the size's label keeps off, equalTo where an equal polygon's circle is pressed), the bottom edge's two corners made Horizontal (pressed on the
   * corners: an edge's middle has the circle and a point on it) and the centre's height above the
   * bottom-right corner typed as diameter / 2. Checked: the centre and that corner read back exactly and the
   * sketch is fully defined. Adds 3 dimensions and a constraint. A failure after drawing returns
   * sketchModified: true and leaves what was drawn (cancelSketch() to start over).
   * Returns { ok, placed, horizontal, size, centre, corner, state }.
   */
  async function polygonSketch({ center, sides, diameter, equalTo, mirrorOf, ties = {}, related = [], around, drawn: near, typed = {} } = {}, measured = undefined) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const problem = polygonProblem({ center, sides, diameter });
    if (problem) return { ok: false, reason: problem };
    const frame = measured || (await openSketchView());
    if (!frame.ok) return frame;
    const a = diameter / 2;
    const halfEdge = a * Math.tan(Math.PI / sides);
    const reach = a / Math.cos(Math.PI / sides);
    const corner = [center[0] + halfEdge, center[1] - a];
    const otherCorner = [center[0] - halfEdge, center[1] - a];
    if (!onCanvas(frame, [toPx(frame, [center[0] - reach, center[1] - reach]), toPx(frame, [center[0] + reach, center[1] + reach]), frame.origin])) {
      return { ok: false, reason: 'The polygon or the Origin would be off screen: zoom out (zoomTo)' };
    }
    // Corners closer than this on screen would be pressed as one.
    if (2 * halfEdge * frame.pxPerMm < 12) return tooSmall(2 * halfEdge * frame.pxPerMm, 12);
    await hidePartsForSketch();
    const vp = viewport();
    const c = toPx(frame, center);
    const m = toPx(frame, [center[0], center[1] - a]);
    await activate(SEL.sketchTools.polygon);
    await sleep(300);
    // On the centre of an earlier shape, Onshape's snapping holds this one to it.
    const onPoint = !!ties.both;
    if (onPoint) {
      await hoverCanvas(vp, c[0], c[1]);
      await pressCanvas(vp, c[0], c[1]);
    }
    await unsnapped(async () => {
      if (!onPoint) await pressCanvas(vp, c[0], c[1]);
      for (let i = 1; i <= 5; i++) move(vp, vp.cx + c[0], vp.cy + c[1] + ((m[1] - c[1]) * i) / 5);
      await pressCanvas(vp, m[0], m[1]);
    });
    await sleep(300);
    for (const d of String(sides)) key(d);
    await sleep(300);
    key('Enter');
    await sleep(500);
    key('Escape');
    await sleep(300);
    const left = (result) => Object.assign(result, { ok: false, sketchModified: true,
      reason: result.reason + '. The polygon drawn so far is left in the sketch: cancelSketch() to start again' });
    const drawn = await checkPoint(frame, center);
    if (!drawn.read) return left({ reason: 'No polygon centre where it was drawn' });
    measuredView = { sketch: openSketchName(), frame };
    // Labels clear of the polygon: above it and beside it, as for a placed circle.
    const reachPx = reach * frame.pxPerMm;
    const above = Math.min(c[1] - reachPx, frame.origin[1]) - 45;
    const beside = Math.max(c[0] + reachPx, frame.origin[0]) + 45;
    const spots = [[(c[0] + frame.origin[0]) / 2, above], [beside, (c[1] + frame.origin[1]) / 2]];
    const landed = [landedAt(frame, center, 0), landedAt(frame, center, 1)];
    const placed = [];
    const own = polygonRim({ center, sides, diameter }, frame.pxPerMm);
    const place = async () => {
      if (mirrorOf) {
        placed.push(await centreAbout(frame, [toPx(frame, mirrorOf.center), c], mirrorOf.which));
        return;
      }
      if (center[0] === 0 && center[1] === 0 && !related.some(Boolean)) {
        placed.push(await constrain('Coincident', [c, SEL.origin]));
        return;
      }
      for (const [i, [tie, name]] of [[ties.u, 'Vertical'], [ties.v, 'Horizontal']].entries()) {
        placed.push((tie && (await tieCircle(name, [c, toPx(frame, tie.center)], landed[i]))) ||
          (related[i] ? await placeRelated(frame, { center, diameter: 2 * reach }, i, related[i], around, landed[i])
            : await placeFrom(frame, c, spots[i], center[i], i, landed[i], typed.center && typed.center[i])));
      }
    };
    if (!onPoint) await place();
    if (!placed.every((d) => d && d.ok)) return left({ placed, reason: 'The polygon\'s centre was not placed' });
    const horizontal = await constrain('Horizontal', [toPx(frame, otherCorner), toPx(frame, corner)]);
    if (!horizontal.ok) return left({ placed, horizontal, reason: 'The bottom edge was not made horizontal' });
    // The size a person would give is the circle inside (across flats). It is pressed towards the corners,
    // where it is furthest from the edges; when even there it is too close to one, the height of the centre
    // above the bottom edge is typed instead.
    // The same size as an earlier polygon in this sketch is held Equal to it, as holes are, when the corner then reads right.
    let size = own && equalTo ? await tieCircle('Equal', [own, equalTo].map((p) => toPx(frame, p)), async () => (await checkPoint(frame, corner)).ok) : null;
    const equal = !!size;
    if (!size && own) {
      const towards = Array.from({ length: Math.min(sides, 4) }, (_, k) => -90 + (180 + 360 * k) / sides);
      const free = near ? freeAngles(frame, center, reach, towards, near) : { angle: towards };
      size = await dimensionBetween({ kind: 'diameter', center, size: a, ...free, value: typed.diameter || diameter });
    }
    if (!size || (!size.ok && !size.left)) size = await dimensionBetween({ kind: 'vertical', from: center, to: corner, value: typed.diameter ? plainText('(' + typed.diameter + ') / 2') : a });
    if (!size.ok) return left({ placed, horizontal, size, reason: 'The polygon\'s size was not set: ' + size.reason });
    // Sized and level, only a centre that is held leaves the sketch defined.
    if (onPoint) {
      if ((await sketchState()) === 'defined') placed.push({ ok: true, constraint: 'Coincident', snapped: true });
      else await place();
      if (!placed.every((d) => d && d.ok)) return left({ placed, horizontal, size, reason: 'The polygon\'s centre was not placed' });
    }
    const centre = await checkPoint(frame, center);
    const cornerRead = await checkPoint(frame, corner);
    const state = await sketchState();
    const ok = centre.ok && cornerRead.ok && state === 'defined';
    const labels = labelsOf(frame, [[size.kind === 'diameter' ? 'diameter' : 'half the diameter', equal ? null : size, size.expected],
      ...[0, 1].map((i) => [related[i] ? related[i].name : 'uv'[i], placed[i]])]);
    return { ok, sketchModified: !ok || undefined, labels, placed, horizontal, size, equal: equalTo ? { ok: equal } : undefined, centre, corner: cornerRead, state,
      reason: ok ? undefined : !centre.ok || !cornerRead.ok ? 'The centre or the bottom-right corner is not where it should be' : 'The sketch is ' + state };
  }

  const polygon = (options) => withSizes(options, ['diameter', 'center'], (o) => iconsHidden(() => polygonSketch(o)));

  /**
   * Double-press each spot (px from the viewport centre) until a dimension's value box opens reading
   * `expect` mm (within 3%, at least 0.5), then type text. A box reading anything else is closed untouched.
   */
  async function editLabelNear(vp, spots, expect, text) {
    for (const [x, y] of spots) {
      key('Escape');
      await sleep(200);
      await pressCanvas(vp, x, y, null, true);
      const box = await waitFor(() => {
        const b = doc.querySelector(SEL.canvasValueBox);
        return visible(b) ? b : null;
      }, 1500);
      if (!box) continue;
      const old = box.value;
      if (!(Math.abs(amountOf(old, 'length') - expect) <= Math.max(0.5, 0.03 * expect))) {
        key('Escape');
        await sleep(300);
        continue;
      }
      await setField(box, text);
      await sleep(500);
      const state = await sketchState();
      if (/^error/.test(state)) {
        await activate(SEL.tools.undo);
        await sleep(900);
        return { ok: false, old, state, reason: 'The value left the sketch in error (' + state + '): undone' };
      }
      return { ok: true, old, value: text, spot: [x, y] };
    }
    return { ok: false, reason: 'No width label found near the slot' };
  }

  /** A line between two px points (from the viewport centre), drawn unsnapped. */
  async function drawLineBetween(vp, a, b) {
    await activate(SEL.sketchTools.line);
    await sleep(300);
    await unsnapped(async () => {
      await pressCanvas(vp, a[0], a[1]);
      for (let i = 1; i <= 5; i++) move(vp, vp.cx + a[0] + ((b[0] - a[0]) * i) / 5, vp.cy + a[1] + ((b[1] - a[1]) * i) / 5);
      await pressCanvas(vp, b[0], b[1]);
    });
    key('Escape');
    await sleep(300);
  }

  const slot = (options) => withSizes(options, ['width', 'from', 'to'], (o) => iconsHidden(() => slotSketch(o)));

  // ---------- dimensions between sketch entities (0.37.0) ----------

  const isUV = (p) => Array.isArray(p) && p.length === 2 && finiteMm(...p);
  const isSegment = (g) => Array.isArray(g) && g.length === 2 && isUV(g[0]) && isUV(g[1]) &&
    Math.hypot(g[1][0] - g[0][0], g[1][1] - g[0][1]) > 1e-9;
  const unit = ([x, y]) => {
    const n = Math.hypot(x, y);
    return [x / n, y / n];
  };

  /**
   * Where to press and what Onshape should measure for one dimension, all in the sketch plane's mm.
   * kind 'horizontal', 'vertical' or 'aligned': from and to are two points (line ends, centres) and the
   * label goes below, beside or square off the pair, which is what makes Onshape measure that way (read
   * live 2026-12-24; an aligned label stays inside the box the points span). kind 'parallel': lines are two parallel segments [[u, v], [u, v]], each pressed 30%
   * along, the label beyond their ends. kind 'angle': two segments that are not parallel, the label inside
   * the angle their pressed points make, on its bisector. off is the label's distance from the geometry.
   * kind 'diameter' or 'radius': center and size (the radius drawn now, mm) of a circle or arc, pressed
   * on the curve at angle degrees, or at each of a list of angles in turn (the diagonals, then the axes,
   * when no angle is given).
   * Returns { picks, place, others, tries, expected, unit } or { problem }: others are label places on
   * the far side and tries whole other ways to press, for when the first is off screen or misses.
   */
  function dimensionPlan({ kind, from, to, lines, center, size, angle, value } = {}, off = 8) {
    if (!SEL.dimensionKinds.includes(kind)) return { problem: 'kind must be one of ' + SEL.dimensionKinds.join(', ') };
    if (!(finiteMm(value) ? value > 0 : typeof value === 'string' && value.trim())) {
      return { problem: 'value must be a positive number (mm, or degrees for an angle) or text such as "#w"' };
    }
    if (kind === 'diameter' || kind === 'radius') {
      if (from !== undefined || to !== undefined || lines !== undefined) return { problem: kind + ' takes center and size, not from, to or lines' };
      if (!isUV(center)) return { problem: kind + ' needs center: [u, v] in mm' };
      if (!(finiteMm(size) && size > 0)) return { problem: kind + " needs size: the circle's or arc's radius now, in mm" };
      // Pressed on the curve at a diagonal, the label further out the same way; the other diagonals and
      // then the axes are kept for when one is covered (an arc only has some of them). A label that lands
      // on other geometry takes it as a second entity and no value box opens (seen live 2026-12-24: every
      // diagonal of a hole centred in a 20 mm high rectangle put its label on the rectangle's edges).
      const angles = Array.isArray(angle) && angle.length && angle.every(Number.isFinite) ? angle
        : Number.isFinite(angle) ? [angle] : [45, 135, 225, 315, 0, 90, 180, 270];
      const tries = angles.map((deg) => {
        const d = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
        return { picks: [[center[0] + size * d[0], center[1] + size * d[1]]], place: [center[0] + (size + off) * d[0], center[1] + (size + off) * d[1]] };
      });
      return { picks: tries[0].picks, place: tries[0].place, tries, expected: kind === 'diameter' ? 2 * size : size, unit: 'length' };
    }
    if (center !== undefined || size !== undefined) return { problem: kind + ' takes no center or size' };
    if (kind === 'parallel' || kind === 'angle') {
      if (from !== undefined || to !== undefined) return { problem: kind + ' takes lines, not from and to' };
      if (!(Array.isArray(lines) && lines.length === 2 && lines.every(isSegment))) {
        return { problem: kind + ' needs lines: two segments [[u, v], [u, v]] in mm' };
      }
      const [a, b] = lines;
      const da = unit([a[1][0] - a[0][0], a[1][1] - a[0][1]]);
      const db = unit([b[1][0] - b[0][0], b[1][1] - b[0][1]]);
      const cross = da[0] * db[1] - da[1] * db[0];
      const at = (g, t) => [g[0][0] + t * (g[1][0] - g[0][0]), g[0][1] + t * (g[1][1] - g[0][1])];
      if (kind === 'parallel') {
        if (Math.abs(cross) > 1e-6) return { problem: 'parallel needs two parallel lines' };
        const distance = Math.abs((b[0][0] - a[0][0]) * da[1] - (b[0][1] - a[0][1]) * da[0]);
        if (!(distance > 1e-6)) return { problem: 'The two lines lie on one another' };
        const picks = [at(a, 0.3), at(b, 0.3)];
        const mid = [(picks[0][0] + picks[1][0]) / 2, (picks[0][1] + picks[1][1]) / 2];
        const along = [a[0], a[1], b[0], b[1]].map((p) => (p[0] - mid[0]) * da[0] + (p[1] - mid[1]) * da[1]);
        const t = Math.min(...along) - off;
        const t2 = Math.max(...along) + off;
        return { picks, place: [mid[0] + t * da[0], mid[1] + t * da[1]], others: [[mid[0] + t2 * da[0], mid[1] + t2 * da[1]]],
          expected: distance, unit: 'length' };
      }
      if (Math.abs(cross) < 1e-6) return { problem: 'angle needs two lines that are not parallel' };
      // Where the lines (extended) cross, and a point on each line well away from it.
      const s = ((b[0][0] - a[0][0]) * db[1] - (b[0][1] - a[0][1]) * db[0]) / cross;
      const x = [a[0][0] + s * da[0], a[0][1] + s * da[1]];
      const away = (g) => {
        const near = Math.hypot(g[0][0] - x[0], g[0][1] - x[1]) <= Math.hypot(g[1][0] - x[0], g[1][1] - x[1]) ? 0 : 1;
        return at(g, near === 0 ? 0.65 : 0.35);
      };
      const picks = [away(a), away(b)];
      const ua = unit([picks[0][0] - x[0], picks[0][1] - x[1]]);
      const ub = unit([picks[1][0] - x[0], picks[1][1] - x[1]]);
      const expected = (Math.acos(Math.max(-1, Math.min(1, ua[0] * ub[0] + ua[1] * ub[1]))) * 180) / Math.PI;
      const bis = unit([ua[0] + ub[0], ua[1] + ub[1]]);
      const r = Math.max(off, Math.min(Math.hypot(picks[0][0] - x[0], picks[0][1] - x[1]), Math.hypot(picks[1][0] - x[0], picks[1][1] - x[1])));
      return { picks, place: [x[0] + r * bis[0], x[1] + r * bis[1]], expected, unit: 'angle' };
    }
    if (lines !== undefined) return { problem: kind + ' takes from and to, not lines' };
    if (!(isUV(from) && isUV(to))) return { problem: kind + ' needs from and to: two points [u, v] in mm' };
    const du = to[0] - from[0];
    const dv = to[1] - from[1];
    const mid = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    if (kind === 'horizontal') {
      if (!(Math.abs(du) > 1e-6)) return { problem: 'horizontal needs points apart across (u)' };
      return { picks: [from, to], place: [mid[0], Math.min(from[1], to[1]) - off], others: [[mid[0], Math.max(from[1], to[1]) + off]],
        expected: Math.abs(du), unit: 'length' };
    }
    if (kind === 'vertical') {
      if (!(Math.abs(dv) > 1e-6)) return { problem: 'vertical needs points apart up and down (v)' };
      return { picks: [from, to], place: [Math.max(from[0], to[0]) + off, mid[1]], others: [[Math.min(from[0], to[0]) - off, mid[1]]],
        expected: Math.abs(dv), unit: 'length' };
    }
    const len = Math.hypot(du, dv);
    if (!(len > 1e-6)) return { problem: 'aligned needs two different points' };
    if (Math.abs(du) < 1e-6 || Math.abs(dv) < 1e-6) return { problem: 'These points are level or upright: use horizontal or vertical' };
    // Square off the pair, but inside the box the two points span: a label outside it gives the
    // horizontal or vertical distance instead (read live 2026-12-24: 15.06 mm across for an 18.03 mm pair
    // with the label 9 mm off).
    const n = [-dv / len, du / len];
    const inBox = 0.6 * Math.min(Math.abs(du) / 2 / Math.abs(n[0]), Math.abs(dv) / 2 / Math.abs(n[1]));
    const k = Math.min(off, inBox);
    return { picks: [from, to], place: [mid[0] + n[0] * k, mid[1] + n[1] * k],
      others: [[mid[0] - n[0] * k, mid[1] - n[1] * k]], expected: len, unit: 'length' };
  }

  /** A typed dimension value: a number gets the unit of what it measures; text is typed as it is. */
  const dimensionText = (value, kind) => (typeof value === 'number' ? value + (kind === 'angle' ? ' deg' : ' mm') : String(value).trim());

  function amountOf(shown, kind) {
    try {
      const q = scalar(String(shown));
      return q && q.kind === kind ? q.amount : NaN;
    } catch {
      return NaN;
    }
  }

  /**
   * The presses for one dimension that are on the canvas, in the order to try them: [{ picks, place }], in mm. The label
   * goes 8 mm out, or 35 px where that is more. Zoomed in, 8 mm is a long way: 366 px at 46 px/mm put every label off the
   * canvas (seen live 2026-12-26 with a slot), so the same spots 35 px out follow. A place asked for goes first, with the
   * first picks. Exported for tests.
   */
  function dimensionTries(frame, options) {
    const px35 = 35 / frame.pxPerMm;
    const plans = [Math.max(8, px35), ...(px35 < 8 ? [px35] : [])].map((off) => dimensionPlan(options, off));
    const own = plans.flatMap((p) => p.tries || [p.place, ...(p.others || [])].map((place) => ({ picks: p.picks, place })));
    return [...(isUV(options.place) ? [{ picks: plans[0].picks, place: options.place }] : []), ...own]
      .filter((t) => onCanvas(frame, [...t.picks, t.place].map((p) => toPx(frame, p))));
  }

  /**
   * A dimension between sketch entities in the open sketch, at points given in the plane's mm (the view
   * is measured first): see dimensionPlan for the kinds. Before anything is typed, the value Onshape
   * measures must match what the picks describe (within 3 %, at least 0.5 mm or 0.5 degrees), so a press
   * that took other geometry is undone rather than typed. A value that leaves the sketch in error
   * (over-defined) is undone as well. Returns { ok, kind, value, measured, expected, label, state }: label
   * is where the dimension's text was put, in mm, for editDimension later (place: [u, v] asks for a place). Geometry that is not fully
   * defined moves when a value is typed: give later dimensions the new positions.
   */
  async function dimensionBetween(options = {}, view) {
    if (!openDialog()) return { ok: false, reason: 'Open a sketch first (newSketch)' };
    const first = dimensionPlan(options);
    if (first.problem) return { ok: false, reason: first.problem };
    const frame = view || (await openSketchView());
    if (!frame.ok) return frame;
    const plan = dimensionPlan(options);
    const tries = dimensionTries(frame, options);
    if (!tries.length) return { ok: false, reason: 'The picks or the label are off screen: zoom out (zoomTo)' };
    await hidePartsForSketch();
    const vp = viewport();
    const text = dimensionText(options.value, options.kind);
    const base = { kind: options.kind, value: text, expected: plan.expected };
    let box = null;
    let unsettled = false;
    for (const t of tries) {
      key('Escape');
      await activate(SEL.sketchTools.dimension);
      for (const p of [...t.picks, t.place]) {
        const [x, y] = toPx(frame, p);
        await pressCanvas(vp, x, y);
      }
      const settled = await settledBox();
      unsettled = unsettled || !!settled.unsettled;
      if (settled.box) {
        box = settled.box;
        base.label = t.place;
        break;
      }
      key('Escape');
      await sleep(300);
    }
    if (!box) {
      return Object.assign(base, { ok: false, reason: unsettled ? 'The value box kept changing and never settled (undone)'
        : 'No value box opened: a press missed the geometry' });
    }
    const measured = box.value;
    const got = amountOf(measured, plan.unit);
    const tol = Math.max(0.5, 0.03 * plan.expected);
    if (!(Math.abs(got - plan.expected) <= tol)) {
      // Escape would commit the wrong dimension at its measured value: undo it.
      key('Escape');
      await sleep(300);
      await activate(SEL.tools.undo);
      await sleep(900);
      return Object.assign(base, { ok: false, measured,
        reason: 'Onshape measured ' + measured + ' where ' + plan.expected.toFixed(3) + (plan.unit === 'angle' ? ' deg' : ' mm') +
          ' was expected: a press took other geometry (undone)' });
    }
    await setField(box, text);
    await sleep(300);
    const closed = !visible(doc.querySelector(SEL.canvasValueBox));
    const state = await sketchState();
    if (/^error/.test(state)) {
      // Placing the dimension and typing its value are two undo steps in Onshape (read live 2026-12-24: one
      // undo left an R4 at its measured value on a slot's end, a second took it away and left the slot
      // as it was), so both are undone.
      await activate(SEL.tools.undo);
      await sleep(900);
      await activate(SEL.tools.undo);
      await sleep(900);
      return Object.assign(base, { ok: false, measured, state, reason: 'The dimension over-defined the sketch (' + state + '): undone' });
    }
    // left: the one failure that leaves its dimension in the sketch, so a caller must not add another for the same size.
    return Object.assign(base, { ok: closed, measured, state, left: closed ? undefined : true, reason: closed ? undefined : 'The value box stayed open; the dimension is in the sketch' });
  }

  // Constraint icons on a small shape cover its corners and catch the presses meant for them (seen live
  // 2026-12-24 on a 24 x 14 rectangle), so they are hidden while dimensioning, as for shapes.
  const dimensionTool = (options) => iconsHidden(() => dimensionBetween(options));

  /**
   * Change one dimension of an existing sketch: open it for editing, look at it through its plane's named
   * view (the camera is the same each time, read live 2026-12-24), double press the dimension's text at
   * label ([u, v] mm, as dimension() returned it), type value, and close the sketch. from, when given, is
   * the value the dimension must show now ("40 deg", 12): anything else there is left alone and the edit
   * cancelled. A number takes the unit the dimension shows (deg or mm).
   */
  async function editDimension({ sketch, view, label, value, from } = {}) {
    if (typeof sketch !== 'string' || !sketch.trim()) return { ok: false, reason: 'sketch needs the sketch\'s name' };
    if (!SEL.namedViews[view]) return { ok: false, reason: "view must be the sketch plane's named view: Top, Front or Right" };
    if (!isUV(label)) return { ok: false, reason: 'label needs [u, v] in mm: where the dimension\'s text is' };
    if (!(finiteMm(value) ? value > 0 : typeof value === 'string' && value.trim())) {
      return { ok: false, reason: 'value must be a positive number or text such as "#w"' };
    }
    const count = reader.featureCount();
    const opened = await editFeature(sketch);
    if (!opened.ok) return { ok: false, reason: opened.reason || 'Could not open ' + sketch + ' for editing' };
    const giveUp = async (reason, extra = {}) => {
      key('Escape');
      await sleep(300);
      await cancelSketch(count);
      return Object.assign({ ok: false, sketch, reason, cancelled: !openDialog() }, extra);
    };
    viewFor(view);
    await sleep(1500);
    const frame = await sketchFrame();
    if (!frame.ok) return giveUp(frame.reason);
    const [x, y] = toPx(frame, label);
    if (!onCanvas(frame, [[x, y]])) return giveUp('The label is off screen: zoom out (zoomTo)');
    const typed = await iconsHidden(async () => {
      const vp = viewport();
      const open = async () => {
        key('Escape');
        await sleep(200);
        await pressCanvas(vp, x, y, null, true);
        const box = await waitFor(() => {
          const b = doc.querySelector(SEL.canvasValueBox);
          return visible(b) ? b : null;
        }, 1500);
        if (!box) return { problem: 'No dimension text at ' + JSON.stringify(label) + ' in ' + sketch };
        const old = box.value;
        const isAngle = /deg|degree|°|rad/.test(old);
        const kind = isAngle ? 'angle' : 'length';
        if (from !== undefined) {
          const want = typeof from === 'number' ? from : amountOf(from, kind);
          if (!(Math.abs(amountOf(old, kind) - want) <= 1e-6 * Math.max(1, Math.abs(want)))) {
            return { problem: 'The dimension there reads ' + old + ', not ' + from + ': nothing was changed', old };
          }
        }
        return { box, old, isAngle };
      };
      // Hiding the parts takes longer than all the rest where some were hidden by hand (30 s of 47, read live
      // 2026-12-25), and a dimension's text is mostly pressed without it: only where it is not.
      let found = await open();
      if (found.problem) {
        key('Escape');
        await sleep(300);
        await hidePartsForSketch();
        found = await open();
      }
      if (found.problem) return found;
      const { box, old, isAngle } = found;
      const text = typeof value === 'number' ? value + (isAngle ? ' deg' : ' mm') : String(value).trim();
      await setField(box, text);
      await sleep(500);
      return { old, text };
    });
    if (typed.problem) return giveUp(typed.problem, typed.old ? { old: typed.old } : {});
    const { old, text } = typed;
    const state = await sketchState();
    if (/^error/.test(state)) return giveUp('The new value leaves the sketch in error (' + state + '): edit cancelled', { old, state });
    const closed = await closeSketch();
    return { ok: !!closed.ok, sketch, old, value: text, state: closed.state, reason: closed.ok ? undefined : closed.reason };
  }

  // ---------- measuring ----------

  /**
   * Volume, surface area and mass of a part, read from Onshape's Mass and section properties panel through
   * its data-automation-tooltip-text attributes ("Volume: 7999.99929 mm³"). The panel is closed first and
   * after, and the part is only pressed when it is not already selected (pressing a selected part removes
   * it from the measured set).
   */
  /**
   * Whether a list row is a part's: below the "Parts (n)" heading, or, when a long list has scrolled that
   * heading out of the page, inside the parts pane's own scroll box; never a heading, a feature, a row
   * under a later group's heading ("Surfaces (n)") or a row with the surface icon (Loopy review: an open
   * Surfaces group's rows also follow the Parts heading).
   */
  function isPartRow(row) {
    if (!row || row.classList.contains(SEL.notSelectableClass) || row.classList.contains(SEL.userFeatureClass)) return false;
    if (hasSurfaceIcon(row)) return false;
    // The nearest heading above the row must be the Parts heading, if one is in the page.
    // Rows are siblings, so this needs no scan of the whole list.
    for (let el = row.previousElementSibling; el; el = el.previousElementSibling) {
      if (!el.matches(SEL.listItem)) continue;
      if (el.classList.contains(SEL.partsHeadingClass)) return true;
      if (el.classList.contains(SEL.notSelectableClass)) return false;
    }
    const pane = partsScroller();
    return !!pane && pane.contains(row);
  }

  async function massProperties(part) {
    // Only a missing reading after regeneration merits another attempt.
    const first = await readMassProperties(part);
    return first.retryable ? readMassProperties(part) : first;
  }

  async function readMassProperties(part) {
    const panels = () => Array.from(doc.querySelectorAll(SEL.massDialog)).filter(visible);
    const blocked = (reason) => ({ ok: false, part, reason, selectionBlocked: true });
    const close = async () => {
      const open = panels();
      if (!open.length) return true;
      if (open.length !== 1) return false;
      const button = open[0].querySelector(SEL.dialogCancel);
      if (!button) return false;
      press(button);
      return waitFor(() => panels().length === 0, 3000);
    };
    const panelError = () => ({ ok: false, part, reason: 'Could not close the mass properties panel' });
    if (!(await close())) return panelError();
    if (!(await clearSelection())) return { ...selectionFailure(), part };
    const result = await onPart(part, async (target) => {
      if (!isPartRow(target && target.closest(SEL.listItem))) return blocked('Requested row is not a rendered part');
      press(target);
      await sleep(300);
      // Never trust the requested name alone. Re-read the current row after a render.
      const selectedTarget = () => {
        const selected = doc.querySelectorAll(SEL.listItem + '.' + SEL.selectedClass);
        if (selected.length !== 1) return false;
        const row = selected[0];
        return isPartRow(row) && reader.text(row.querySelector(SEL.listItemName)) === part;
      };
      // A busy computer shows the selection later than that (seen live 2026-12-25, with other work running).
      if (!(await waitFor(selectedTarget, 3000))) return blocked('Requested part is not the sole selected row');
      press(byTooltip(SEL.massPropertiesTooltip));
      if (!(await waitFor(() => panels().length, 5000))) {
        return { ok: false, part, reason: 'Mass properties panel did not open' };
      }
      let blanks = 0;
      const read = await waitFor(() => {
        const open = panels();
        if (open.length !== 1) return blocked('Expected one mass properties panel');
        if (!selectedTarget()) return blocked('Selected part changed during measurement');
        // The panel adds up everything selected, also what the list does not show: it must name this part alone.
        const measured = entries(open[0]);
        if (measured.length > 1 || (measured.length && measured[0] !== part)) {
          return blocked('The panel measures ' + measured.join(', ') + ', not ' + part + ' alone');
        }
        if (!measured.length) return null;
        const out = {};
        const centre = {};
        for (const e of open[0].querySelectorAll('[' + SEL.automationText + ']')) {
          const text = e.getAttribute(SEL.automationText);
          const c = SEL.massCentrePattern.exec(text);
          if (c) centre[c[1]] = c[2];
          const m = SEL.massValuePattern.exec(text);
          if (!m) continue;
          const key = SEL.massKeys[m[1]];
          if (key === 'volume' && out.volume) return blocked('Multiple volumes shown');
          out[key] = m[2];
        }
        const at = ['x', 'y', 'z'].map((k) => centre[k]);
        if (!out.volume) return null;
        // A centre still blank is waited for a little longer than the volume. Without a material it stays blank
        // (read live 2026-12-25), and the reading then has no centre.
        if (at.some((v) => v === '') && blanks++ < 8) return null;
        const mm = at.map(lengthMm);
        if (mm.every((v) => v !== null)) out.centre = mm;
        return { ok: true, part, ...out };
      }, 10000);
      if (!(await close())) return panelError();
      return read || { ok: false, part, reason: 'No volume shown', retryable: true };
    });
    return result || blocked('Requested row is not a rendered part');
  }

  /**
   * Give a part a material from Onshape's library: assignMaterial({ part: 'Part 1', material: 'ABS' }). The name
   * must be one in the list, exactly (any case): a search for ABS also finds ABS M30 and PC/ABS, so a name that
   * is only part of others is refused with what was found. Checked by the mass Onshape then shows.
   */
  async function assignMaterial({ part, material } = {}) {
    if (typeof part !== 'string' || !part.trim()) return { ok: false, reason: "part needs the part's name" };
    if (typeof material !== 'string' || !material.trim()) return { ok: false, reason: 'material needs a name from the Onshape Material Library, such as "ABS" or "Aluminum - 6061"' };
    if (openDialog()) return { ok: false, reason: 'Close the open dialog or sketch first' };
    if (!(await clearSelection())) return selectionFailure();
    const chosen = await onPart(part, async (row) => {
      if (!isPartRow(row.closest(SEL.listItem))) return null;
      press(row, { button: 2 });
      const item = await waitFor(() => Array.from(doc.querySelectorAll(SEL.contextMenuItem))
        .find((e) => visible(e) && SEL.materialMenuPattern.test(reader.text(e))));
      if (!item) {
        key('Escape');
        return { ok: false, reason: 'The part menu had no material item' };
      }
      const has = SEL.materialEditPattern.test(reader.text(item));
      press(item.firstElementChild || item);
      return { ok: true, has };
    });
    if (!chosen) return { ok: false, reason: part + ' is not a part' };
    if (!chosen.ok) return chosen;
    const dialog = () => Array.from(doc.querySelectorAll(SEL.materialDialog)).find(visible);
    const giveUp = async (reason) => {
      const d = dialog();
      if (d) press(d.querySelector(SEL.dialogCancel));
      const closed = await waitFor(() => !dialog(), 3000);
      return { ok: false, part, reason: reason + (closed ? '' : '; the Material dialog is still open') };
    };
    const d = await waitFor(dialog, 5000);
    if (!d) return { ok: false, part, reason: 'The Material dialog did not open' };
    const toggle = await waitFor(() => d.querySelector(SEL.materialToggle), 3000);
    if (!toggle) return giveUp('The Material dialog has no list');
    const want = material.trim().toLowerCase();
    const readMass = async (name) => {
      const m = await massProperties(part);
      return { ok: !!(m.ok && m.mass), part, material: name, mass: m.mass, centre: m.centre,
        reason: m.ok && m.mass ? undefined : 'Onshape shows no mass for ' + part + ' after the material was set' };
    };
    // Nothing to change, and Onshape's OK stays off for the material that the part has, which shows a moment after the
    // dialog (read live 2026-12-26).
    // It holds the hint for an empty box too, in an element of its own.
    const has = () => Array.from(toggle.querySelectorAll('*'), (e) => reader.text(e)).find((t) => t.toLowerCase() === want);
    const now = chosen.has ? await waitFor(has, 1000) : null;
    if (now) {
      press(d.querySelector(SEL.dialogCancel));
      if (!(await waitFor(() => !dialog(), 3000))) return { ok: false, part, reason: 'The Material dialog is still open' };
      return readMass(now);
    }
    press(toggle);
    const search = await waitFor(() => Array.from(d.querySelectorAll(SEL.materialSearch)).find(visible), 3000);
    if (!search) return giveUp('The material list did not open');
    // The name is the row's text without the density under it.
    const nameOf = (r) => {
      const c = r.cloneNode(true);
      c.querySelectorAll('small').forEach((e) => e.remove());
      return c.textContent.replace(/\s+/g, ' ').trim();
    };
    const rows = () => Array.from(d.querySelectorAll(SEL.materialRow)).filter(visible);
    await setField(search, material.trim(), { enter: false, leave: false });
    const hit = await waitFor(() => rows().find((r) => nameOf(r).toLowerCase() === want), 3000);
    if (!hit) {
      const found = rows().map(nameOf).slice(0, 8);
      return giveUp('No material is named exactly "' + material.trim() + '"' + (found.length ? '. The library has: ' + found.join('; ') : ''));
    }
    const name = nameOf(hit);
    press(hit);
    await sleep(500);
    const ok = await waitFor(() => {
      const b = d.querySelector(SEL.dialogOk);
      return b && !b.classList.contains('disabled') ? b : null;
    }, 3000);
    if (!ok) return giveUp('The material was not taken');
    press(ok);
    if (!(await waitFor(() => !dialog(), 5000))) return giveUp('The Material dialog did not close');
    await sleep(500);
    return readMass(name);
  }

  /** A length as text ("13.1 mm") in mm, or null. */
  function lengthMm(text) {
    try {
      const q = scalar(String(text));
      return q && q.kind === 'length' ? q.amount : null;
    } catch {
      return null;
    }
  }

  /** Why a flex test cannot be run, or null. Exported for tests. */
  function flexProblem({ name, value, type = 'Length', parts, centred, volumes } = {}) {
    const problem = variableProblem({ name, value, type });
    if (problem) return problem;
    if (typeof value !== 'number') return 'value must be a number: the size to try';
    const names = rowNames(parts, 1);
    if (!names) return 'parts needs a part name or a list of different part names';
    const axes = [].concat(centred === undefined ? [] : centred);
    if (!axes.every((a) => ['x', 'y', 'z'].includes(a))) return "centred must be 'x', 'y', 'z' or a list of them";
    if (volumes !== undefined && !([].concat(volumes).length === names.length && [].concat(volumes).every((v) => Number.isFinite(v) && v > 0))) {
      return 'volumes needs one expected volume in mm³ for each part';
    }
    return null;
  }

  const noCentre = (part) => 'Cannot tell whether ' + part + ' stays centred: Onshape shows no centre of mass for a part without a material. Assign one, or leave out centred';

  /**
   * What a flex test's measurements say is wrong, or null. Each reading is { volume, centre } per part, in
   * mm³ and mm: before, flexed (at the new size) and after (put back). Exported for tests.
   */
  function flexFault({ before, flexed, after }, names, { centred, volumes } = {}) {
    const near = (a, b) => Math.abs(a - b) <= Math.max(1e-3, 1e-7 * Math.abs(b));
    const moved = (a, b) => !!a && !!b && a.some((v, i) => !near(v, b[i]));
    const same = (a, b) => near(a.volume, b.volume) && !moved(a.centre, b.centre);
    if (!after.every((r, i) => same(r, before[i]))) return 'The model did not come back to what it was: check the variable before going on';
    if (flexed.every((r, i) => same(r, before[i]))) return 'Nothing changed at the new size: the variable does not drive these parts';
    for (const [i, name] of names.entries()) {
      // Given by hand, to two decimals or so.
      if (volumes && Math.abs(flexed[i].volume - [].concat(volumes)[i]) > Math.max(0.01, 1e-6 * flexed[i].volume)) {
        return name + ' measures ' + flexed[i].volume + ' mm³ at the new size, not ' + [].concat(volumes)[i];
      }
      for (const axis of [].concat(centred === undefined ? [] : centred)) {
        const k = 'xyz'.indexOf(axis);
        if (!before[i].centre || !flexed[i].centre) {
          return noCentre(name);
        }
        if (!near(flexed[i].centre[k], before[i].centre[k])) {
          return name + ' did not stay centred: its centre of mass moved from ' + axis + ' = ' + before[i].centre[k] + ' to ' + flexed[i].centre[k] + ' mm';
        }
      }
    }
    return null;
  }

  /**
   * Try a design at another size and put it back: flexTest({ name: 'width', value: 60, parts: 'Part 1',
   * centred: 'y' }). "Defined" says a sketch cannot move, not that it is right: a shape placed by a distance to
   * one edge reads defined and slides off centre when its width changes, with the volume still correct. So the
   * variable is set to value, every part's volume and centre of mass read, and the variable always set back.
   * ok when nothing errors, something changed, each centre stayed put along the centred axes, the volumes are
   * those given (if any), and the model came back exactly. A variable worked out from others is refused:
   * setting it would lose its expression.
   */
  async function flexTest(opts = {}) {
    const problem = flexProblem(opts);
    if (problem) return { ok: false, reason: problem };
    const { name, value } = opts;
    const names = [].concat(opts.parts);
    const measure = async () => {
      const out = [];
      for (const part of names) {
        const m = await massProperties(part);
        if (!m.ok) throw new Error('Could not measure ' + part + ': ' + m.reason);
        out.push({ volume: quantity(m.volume), centre: m.centre });
      }
      return out;
    };
    // Measured before the variable is looked at: its row stays selected for a while after its dialog closes.
    let before;
    try {
      before = await measure();
    } catch (e) {
      return { ok: false, reason: e.message };
    }
    const bare = opts.centred === undefined ? -1 : before.findIndex((r) => !r.centre);
    if (bare >= 0) return { ok: false, before, reason: noCentre(names[bare]) };
    const opened = await editFeature(variableRow(name));
    if (!opened.ok) return opened;
    // Only looked at: a throw here is caught by guarded(), which cancels the dialog.
    const input = dialogParam(SEL.labels.variableValue).querySelector(SEL.numberField);
    if (!input) throw new Error('The dialog of #' + name + ' has no value box');
    const from = input.value.trim();
    await cancelDialog();
    if (!(await waitFor(() => !openDialog(), 3000))) throw new Error('The dialog of #' + name + ' did not close; nothing was changed');
    let literal = null;
    try {
      literal = scalar(from);
    } catch {
      literal = null;
    }
    if (!literal) return { ok: false, from, reason: '#' + name + ' is worked out ("' + from + '"): try the variables it is worked out from' };
    const result = { ok: false, name, from, to: value, parts: names, before };
    let fault = null;
    try {
      const up = await setVariable({ name, value, type: opts.type });
      if (up.ok) result.flexed = await measure();
      else fault = 'At ' + value + ': ' + (up.reason || 'the change did not take');
    } catch (e) {
      fault = e.message;
    } finally {
      // Not left to one try: a slow page can open the variable's dialog after the wait for it is over, and the size
      // then stayed at the one tried (seen live 2026-12-25). That late dialog is closed first.
      let back;
      for (let i = 0; i < 3 && !(back && back.ok); i++) {
        try {
          if (i) await sleep(2000);
          if (openDialog()) await cancelDialog();
          back = await setVariable({ name, value: from, type: opts.type });
        } catch (e) {
          back = { ok: false, reason: e.message };
        }
      }
      result.restored = back.ok;
      if (!back.ok) fault = '#' + name + ' was NOT set back to ' + from + ' (' + back.reason + '): set it before going on. ' + (fault || '');
    }
    if (!fault) {
      try {
        result.after = await measure();
        fault = flexFault(result, names, opts);
      } catch (e) {
        fault = e.message;
      }
    }
    return { ...result, ok: !fault, reason: fault ? fault.trim() : undefined };
  }

  /** Parse "7999.999 mm³" into a number in the unit shown. */
  function quantity(s) {
    const m = /(-?[\d.]+)/.exec(String(s).replace(/,/g, ''));
    return m ? Number(m[1]) : NaN;
  }

  // Starting a tool can clear an unfinished sketch or operate on the wrong dialog.
  // Reserve the UI before the first await. Never queue a stale request for later.
  let activeAction = null;
  function actionInProgress() {
    return activeAction;
  }

  /** Whether Onshape shows its session-timed-out banner: input is not taken until the user reconnects. */
  function sessionTimedOut() {
    const walker = doc.createTreeWalker(doc.body, 4 /* NodeFilter.SHOW_TEXT */);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (SEL.sessionTimedOutPattern.test(n.nodeValue) && visible(n.parentElement)) return true;
    }
    return false;
  }

  /**
   * A cap on how many features one build may add, so a simple part is not left with a tree of hundreds:
   * budget(30) allows 30 more features from now, counted on the Features (n) heading. Every action that
   * makes a feature (a sketch, a plane, a variable, any feature) is refused once the cap is reached, before
   * it touches the page. budget(null) removes the cap; budget() reads it. Features deleted by hand free
   * their place again.
   */
  let featureBudget = null;
  function budget(max) {
    if (max === null) {
      featureBudget = null;
      return { ok: true, max: null };
    }
    if (max !== undefined) {
      if (!(Number.isInteger(max) && max >= 1)) return { ok: false, reason: 'budget takes a whole number of features of at least 1, or null' };
      const start = reader.featureCount();
      if (!Number.isInteger(start)) return { ok: false, reason: 'The Features (n) heading could not be read' };
      featureBudget = { max, start };
    }
    if (!featureBudget) return { ok: true, max: null };
    const now = reader.featureCount();
    const used = Number.isInteger(now) ? now - featureBudget.start : null;
    return { ok: true, max: featureBudget.max, start: featureBudget.start, used, left: used === null ? null : featureBudget.max - used };
  }

  function overBudget() {
    if (!featureBudget) return null;
    const now = reader.featureCount();
    if (!Number.isInteger(now)) return 'The Features (n) heading could not be read, so the feature budget cannot be checked';
    const used = now - featureBudget.start;
    if (used >= featureBudget.max) {
      return 'Feature budget reached: ' + used + ' of ' + featureBudget.max + ' features added. Combine steps (one sketch with ' +
        'several shapes, one feature with several edges, patterns, variables) or raise it with budget(n)';
    }
    return null;
  }

  // The actions that add a feature to the tree, checked against the budget.
  function adding(action, guardDialog = false) {
    const run = standalone(action, guardDialog);
    return async (...args) => {
      const problem = overBudget();
      if (problem) return { ok: false, reason: problem, overBudget: true, cancelled: false };
      return run(...args);
    };
  }

  function standalone(action, guardDialog = false) {
    return reserve(action, guardDialog ? guarded(action) : action, false);
  }

  function inDialog(action) {
    return reserve(action, action, true);
  }

  /** What an action returns on Onshape's sign-in page, or null. */
  function signedOut() {
    return SEL.signInPath.test(win.location.pathname) ? { ok: false, signedOut: true, tabLost: true, cancelled: false,
      reason: 'Onshape has signed out and shows its sign-in page: ask the user to sign in, then open the document and inject again. ' +
        'Parts that were hidden for a sketch or by showOnly are still hidden' } : null;
  }

  // What can be done in a document one may only look at. Its page has another mass tool, which massProperties does not find
  // (seen live 2027-01-01).
  const LOOKING = [showOnly, showAgain];

  /** What an action returns in a document that is view only, or null. */
  function viewOnly(action) {
    if (!visible(doc.querySelector(SEL.viewOnlyBar))) return null;
    const out = Array.from(doc.querySelectorAll('button')).some((e) => visible(e) && reader.text(e) === SEL.signInButtonText);
    if (!out && LOOKING.includes(action)) return null;
    return { ok: false, viewOnly: true, signedOut: out, cancelled: false,
      reason: out ? 'Onshape is signed out here and shows this shared document as view only: ask the user to sign in, then open it and inject again'
        : 'This document is view only for this account: nothing can be changed or measured in it. Ask the user for a document they can edit, or for a copy of this one' };
  }

  function reserve(action, run, allowDialog) {
    return async (...args) => {
      if (activeAction) {
        return { ok: false, reason: 'Action already running: ' + activeAction, busy: true };
      }
      if (signedOut()) return signedOut();
      if (viewOnly(action)) return viewOnly(action);
      if (!allowDialog && openDialog()) {
        return { ok: false, reason: 'A feature dialog is already open', dialogBlocked: true, cancelled: false };
      }
      if (sessionTimedOut()) {
        return { ok: false, sessionTimedOut: true, cancelled: false,
          reason: 'The Onshape session has timed out: reconnect (sign in again if asked) and re-inject before going on' };
      }
      activeAction = action.name;
      try {
        if (action !== createPartStudio && action !== renameTab) {
          const name = reader.activeTab();
          const node = name && reader.findTab(name);
          pinned = { name, node, id: node && node.getAttribute(SEL.tabIdAttr) };
          checkTab(true);
        }
        const result = await run(...args);
        checkTab(true);
        return result;
      } catch (error) {
        if (pinned && pinned.lost) {
          return signedOut() || { ok: false, tabLost: true, cancelled: false, reason: tabFailure };
        }
        throw error;
      } finally {
        pinned = null;
        activeAction = null;
      }
    };
  }

  /**
   * Wrap an action that opens a feature dialog: if a step throws (a field is missing, a pick does not
   * land), or Onshape keeps the dialog open after OK, cancel the dialog the action opened so no
   * half-filled feature is left behind, and return { ok: false, reason } like feature() does. A dialog that was already open before the call (an open
   * sketch) is left alone.
   */
  function guarded(action) {
    return async (...args) => {
      const prior = openDialog();
      try {
        const result = await action(...args);
        // Onshape rejected the feature (for example a Remove with no merge scope): OK left the dialog open
        const left = openDialog();
        if (left && left !== prior) {
          return failedDialog('Onshape did not accept the feature (dialog still open)', result);
        }
        return result;
      } catch (e) {
        const d = openDialog();
        if (d && d !== prior) return failedDialog(e.message);
        return { ok: false, reason: e.message, cancelled: false };
      }
    };
  }

  return {
    // Building blocks for features without their own action (see skill/SKILL.md, "Any other feature")
    press, key, setField, waitFor, sleep, clearSelection,
    tool, activate, rowLabel, revealRow, openDialog, dialogParam, pickInto, setNumber, chooseOption, confirmDialog,
    actionInProgress, sessionTimedOut, budget, createPartStudio: standalone(createPartStudio), renameTab: standalone(renameTab), setUnits: standalone(setUnits), configInput: standalone(configInput),
    newSketch: adding(newSketch), sketchOnFace: adding(sketchOnFace), viewFor, constrain: inDialog(withMm(constrain, true)), sketchState, pointAt, locateOrigin,
    sketchFrame: inDialog(sketchFrame),
    rectangle: inDialog(rectangle), circle: inDialog(circle), line: inDialog(line),
    arc: inDialog(arc), arcBetween: inDialog(arcBetween), planArc, spline: inDialog(spline), profile: inDialog(profile), planProfile, shapes: inDialog(shapes), roundedRectangle, entityPicks, convertEntities, regionsProblem, profileFits, edgesProblem, edgeViewsProblem, circleTies, centredIn, slotEnds, slotOutline, shapeGeometry, patternAnchor, patternLabels, emptySpot, roundPattern, pressSpots, cramped, readCopies, pivotOf, copiesTouch, boxOf, edgeBeside, polygonCorners, polygonRim, freeAngles, diameterSpots, boltHoles, boltHold, boltProblem, boltRims, equalReads, clearance, mirrorProblem, revolveProblem, pickPast, setSketchShown, sameFace, patternProblem, draftProblem, holeProblem, lengthOf, lengthNow, plainText, sumText, placingEdge, slotTwin, slotRoom, seenBox, bentLine, relatedTo, relatedPick, relatedLabel, edgeLine, primeRadius, cornerPress, sharpCorners, againIfMissed, cornerRims, asConstruction, profileTies, smoothJoins, slopeEnd, slopeDimensions, freeEnd, waitTogether, whatFollows, largestFirst, unreadVertices, bendSpot, doubledText, readAll, labelSpot, labelsOf, lineSpot, bodyProblem, bodyCounts, surfaceProblem, variableProblem,
    closeSketch: inDialog(closeSketch),
    extrude: adding(extrude, true), revolve: adding(revolve, true), mirror: adding(mirror, true),
    split: adding(split, true), boolean: adding(boolean, true), fillet: adding(fillet, true), chamfer: adding(chamfer, true),
    linearPattern: adding(linearPattern, true), circularPattern: adding(circularPattern, true),
    draft: adding(draft, true), hole: adding(hole, true),
    loft: adding(loft, true), sweep: adding(sweep, true),
    surfaceExtrude: adding(surfaceExtrude, true), offsetSurface: adding(offsetSurface, true), thicken: adding(thicken, true), rib: adding(rib, true), ribProblem, ribMissed, revealGroup, isPartRow,
    variable: adding(variable, true), setVariable: standalone(setVariable, true),
    shell: adding(shell, true), renameFeature: standalone(renameFeature), mateConnector: adding(mateConnector),
    offsetPlane: adding(offsetPlane, true),
    massProperties: standalone(massProperties), assignMaterial: standalone(assignMaterial), showOnly: standalone(showOnly), showAgain: standalone(showAgain), flexTest: standalone(flexTest, true), flexProblem, flexFault, quantity, dialogText, cancelDialog, cancelSketch, notices, flipDirection, setDirection,
    // Any feature or sketch tool
    describeDialog, inspectDialog, fill, feature: adding(feature), editFeature: standalone(editFeature),
    finishEdit: inDialog(finishEdit), draw: inDialog(withMm(draw, false)), sketchText: inDialog(sketchText), dimensionAt: inDialog(dimensionAt),
    trim: inDialog(trim), offset: inDialog(offset), slot: inDialog(slot), polygon: inDialog(polygon), sketchFillet: inDialog(sketchFillet), zoomTo: inDialog(zoomTo), zoomWindow, windowShows, furtherOut, offsetPlan, dimension: inDialog(dimensionTool), editDimension: standalone(editDimension), dimensionPlan, dimensionTries,
    placingTries, pickRow, onRow, lastParts, byHand, setAllParts, hideParts: inDialog(hidePartsForSketch), restoreParts: inDialog(restoreParts),
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = createActions;
