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
    return el && el.classList ? Array.from(el.classList) : [];
  }

  function hasClassMatching(el, pattern) {
    const all = [el].concat(Array.from(el.querySelectorAll('*')));
    return all.some((node) => classes(node).some((c) => pattern.test(c)));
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

  /** Feature rows and part rows, split at the "Parts (n)" heading. */
  function rows() {
    const all = Array.from(doc.querySelectorAll(SEL.listItem)).filter(
      (el) =>
        !el.classList.contains(SEL.rollbackBarClass) &&
        // Only Onshape's own folder: a user feature or part may also be called "Default geometry".
        !(el.classList.contains(SEL.defaultFeatureClass) && text(el.querySelector(SEL.listItemName)) === SEL.defaultFolderName),
    );
    const h = all.findIndex((el) => el.classList.contains(SEL.partsHeadingClass));
    return {
      features: h === -1 ? all : all.slice(0, h),
      heading: h === -1 ? null : all[h],
      parts: h === -1 ? [] : all.slice(h + 1),
    };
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
  function isComplete(list, count) {
    if (count === null) return false;
    // A folder must never stand in for a missing (virtualized) feature.
    let seen = 0;
    for (const el of list.features) {
      if (el.classList.contains(SEL.userFeatureClass) || el.classList.contains(SEL.defaultFeatureClass)) seen++;
    }
    return seen === count;
  }

  function featuresComplete() {
    const count = featureCount();
    if (count === null) return false;
    // Even including folders, rollback and unrelated elements, there are too few
    // candidate rows. This upper bound can prove absence only, never completeness.
    const upper = doc.getElementsByClassName(SEL.defaultFeatureClass).length +
      doc.getElementsByClassName(SEL.userFeatureClass).length;
    return upper >= count && isComplete(rows(), count);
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
      complete: isComplete(list, count),
      partCount: headingCount(list.heading),
      parts: partNames(list.parts),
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
    featureCount,
    tools,
    findTool,
    readTree,
    snapshot,
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = createReader;
