/*
 * Ghost Draft page reader: reads the Onshape page and never changes it.
 *
 * createReader(document, selectors) returns functions that list tabs, features, parts and toolbar tools,
 * and a snapshot() used before and after every action to prove what happened.
 */
/* exported createReader */
function createReader(doc, SEL) {
  'use strict';

  function text(el) {
    return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  function tooltip(el) {
    if (!el) return '';
    for (const attr of SEL.tooltipAttrs) {
      const v = el.getAttribute(attr);
      if (v) return v.trim();
    }
    return '';
  }

  function classes(el) {
    const value = el.getAttribute('class');
    // DOM class tokens are separated by ASCII whitespace only.
    return value ? value.match(/[^\t\n\f\r ]+/g) || [] : [];
  }

  function hasClassMatching(el, pattern) {
    // Walk just this subtree, stopping at the first matching class.
    const walker = doc.createTreeWalker(el, 1); // NodeFilter.SHOW_ELEMENT
    do {
      if (classes(walker.currentNode).some((c) => pattern.test(c))) return true;
    } while (walker.nextNode());
    return false;
  }

  /** Tool label without its shortcut: "Extrude (shift+e)" -> "Extrude". */
  function toolName(label) {
    return label.replace(/\s*\([^)]*\)\s*$/, '').trim();
  }

  function tabs() {
    return Array.from(doc.querySelectorAll(SEL.tab)).map((el) => ({
      name: text(el.querySelector(SEL.tabName)),
      active: el.classList.contains(SEL.tabActiveClass),
    }));
  }

  function activeTab() {
    const t = tabs().find((x) => x.active);
    return t ? t.name : null;
  }

  function findTab(name) {
    return (
      Array.from(doc.querySelectorAll(SEL.tab)).find((el) => text(el.querySelector(SEL.tabName)) === name) ||
      null
    );
  }

  /**
   * Feature rows and part rows, split at the "Parts (n)" heading. Later groups of the same list, such as
   * "Surfaces (n)", are kept apart by name: their rows are not parts.
   */
  function rows(countOnly = false) {
    const all = doc.querySelectorAll(SEL.listItem);
    const features = [];
    const parts = [];
    const groups = {};
    let heading = null;
    let group = null;
    let seen = 0;
    for (let i = 0, n = all.length; i < n; i++) {
      const el = all[i];
      const tokens = classes(el);
      if (tokens.includes(SEL.rollbackBarClass)) continue;
      const isDefault = tokens.includes(SEL.defaultFeatureClass);
      // A user feature or part may also be called "Default geometry".
      if (isDefault && text(el.querySelector(SEL.listItemName)) === SEL.defaultFolderName) continue;
      if (heading) {
        const m = tokens.includes(SEL.notSelectableClass) && SEL.groupHeadingPattern.exec(text(el.querySelector(SEL.listItemName)));
        if (m) {
          group = { heading: el, rows: [] };
          groups[m[1]] = group;
        } else if (group) group.rows.push(el);
        else parts.push(el);
      } else if (tokens.includes(SEL.partsHeadingClass)) {
        heading = el;
        if (countOnly) break;
      } else {
        if (!countOnly) features.push(el);
        // "Features (n)" counts a folder once and never the rows inside it, so an open folder's
        // nested rows are listed but not counted. Seen live: one folder, Features (12), 13 rows.
        if ((isDefault || tokens.includes(SEL.userFeatureClass)) && !tokens.includes(SEL.nestedClass)) seen++;
      }
    }
    return { features, heading, parts, groups, seen };
  }

  function iconRefs(el) {
    return Array.from(el.querySelectorAll(SEL.rowIconUse)).map(
      (u) => u.getAttribute('href') || u.getAttribute('xlink:href') || '',
    );
  }

  function rowInfo(el) {
    const label = el.querySelector(SEL.listItemLabel);
    const tip = tooltip(label);
    const refs = iconRefs(el);
    const typeMatch = refs.map((h) => SEL.featureTypePattern.exec(h)).find(Boolean);
    const states = refs.map((h) => SEL.overlayPattern.exec(h)).filter(Boolean).map((m) => m[1]);
    return {
      name: text(el.querySelector(SEL.listItemName)),
      // 'other' covers rows that are neither (feature-list folders): they are not modelling features.
      kind: el.classList.contains(SEL.defaultFeatureClass)
        ? 'default'
        : el.classList.contains(SEL.userFeatureClass) ? 'user' : 'other',
      type: typeMatch ? typeMatch[1] : null,
      states,
      hidden: el.classList.contains(SEL.hiddenClass) || SEL.hiddenTooltipPattern.test(tip),
      suppressed: SEL.suppressedTooltipPattern.test(tip) || hasClassMatching(el, SEL.suppressedClassPattern),
      error: el.classList.contains(SEL.errorRowClass) || states.some((st) => SEL.errorStatePattern.test(st)),
      warning: el.classList.contains(SEL.warningRowClass) || states.some((st) => SEL.warningStatePattern.test(st)),
      message: el.classList.contains(SEL.errorRowClass) || el.classList.contains(SEL.warningRowClass)
        ? tip.replace(/^.*?(did not regenerate properly:\s*)/, '') : null,
      selected: classes(el).some((c) => SEL.selectedClassPattern.test(c)),
      tooltip: tip,
    };
  }

  function features() {
    return rows().features.map(rowInfo);
  }

  function userFeatures() {
    return features().filter((f) => f.kind === 'user');
  }

  /**
   * The row of a feature by name, or null. The list is virtualized: null only means "not rendered now"
   * unless featuresComplete() is true, so do not conclude from null that a feature does not exist.
   */
  function findFeature(name) {
    return rows().features.find((el) => text(el.querySelector(SEL.listItemName)) === name) || null;
  }

  /** True when every feature row is in the page (Onshape renders only those near the visible part). */
  function featuresComplete() {
    const count = featureCount();
    if (count === null) return false;
    // Even including folders, rollback and unrelated elements, there are too few
    // candidate rows. This upper bound can prove absence only, never completeness.
    const upper = doc.getElementsByClassName(SEL.defaultFeatureClass).length +
      doc.getElementsByClassName(SEL.userFeatureClass).length;
    return upper >= count && rows(true).seen === count;
  }

  function parts() {
    return partNames(rows().parts);
  }

  function partNames(elements) {
    return elements.map((el) => text(el.querySelector(SEL.listItemName)));
  }

  function countFrom(label) {
    const m = /\((\d+)\)/.exec(label);
    return m ? Number(m[1]) : null;
  }

  /**
   * The count in the "Surfaces (n)" heading, or null when that heading is not in the page (no surfaces, or
   * not rendered: actions read it with the end of the parts list in view).
   */
  function surfaceCount() {
    return surfacesIn(rows());
  }

  // The list is virtualized: a Surfaces heading that is not in the page may still exist further down
  // (seen live: all 17 part rows rendered, the heading after them not), so its absence proves nothing.
  function surfacesIn(list) {
    const g = list.heading && list.groups[SEL.surfacesGroup];
    return g ? headingCount(g.heading) : null;
  }

  /** The count Onshape prints in "Parts (n)", or null when the heading is not shown. */
  function partCount() {
    return headingCount(rows().heading);
  }

  function headingCount(h) {
    return h ? countFrom(text(h.querySelector(SEL.listItemName))) : null;
  }

  /** The count Onshape prints in "Features (n)": default geometry (Origin, Top, Front, Right) plus user features. */
  function featureCount() {
    return countFrom(text(doc.querySelector(SEL.featuresTitle)));
  }

  function tools() {
    return Array.from(doc.querySelectorAll(SEL.toolbarTool)).map((el) => {
      const label = tooltip(el);
      const m = /\(([^)]*)\)\s*$/.exec(label);
      return {
        name: toolName(label),
        shortcut: m ? m[1] : null,
        enabled: !el.classList.contains(SEL.disabledToolClass),
      };
    });
  }

  function findTool(name) {
    return (
      Array.from(doc.querySelectorAll(SEL.toolbarTool)).find((el) => toolName(tooltip(el)) === name) || null
    );
  }

  /** One synchronous pass. No row objects or DOM references are cached across UI work. */
  function readTree() {
    const list = rows();
    const count = featureCount();
    return {
      features: list.features.map(rowInfo),
      featureCount: count,
      complete: list.seen === count,
      partCount: headingCount(list.heading),
      parts: partNames(list.parts),
      surfaceCount: surfacesIn(list),
    };
  }

  /**
   * Everything an agent needs to compare before and after an action.
   *
   * Onshape only renders the feature rows that are on screen, so in a long Part Studio `features` holds
   * fewer rows than `featureCount`. `complete` says whether every feature was read; it is false when
   * rows are missing or the count cannot be read at all. When it is false, look a feature up by name
   * through the feature list's filter box instead.
   */
  function snapshot() {
    const tree = readTree();
    const user = tree.features.filter((x) => x.kind === 'user');
    return {
      tab: activeTab(),
      featureCount: tree.featureCount,
      complete: tree.complete,
      features: user.map((x) => {
        const flags = x.states
          .concat(x.error && !x.states.some((st) => SEL.errorStatePattern.test(st)) ? ['error: ' + x.message] : [])
          .concat(x.warning && !x.states.some((st) => SEL.warningStatePattern.test(st)) ? ['warning: ' + x.message] : [])
          .concat(x.suppressed ? ['suppressed'] : []);
        return flags.length ? x.name + ' [' + flags.join(', ') + ']' : x.name;
      }),
      partCount: tree.partCount,
      parts: tree.parts,
      surfaceCount: tree.surfaceCount,
    };
  }

  return {
    text,
    tooltip,
    toolName,
    tabs,
    activeTab,
    findTab,
    features,
    userFeatures,
    findFeature,
    featuresComplete,
    parts,
    partCount,
    surfaceCount,
    featureCount,
    tools,
    findTool,
    readTree,
    snapshot,
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = createReader;
