/*
 * Every Onshape class name, tag and UI string Ghost Draft depends on, in one place (AGENTS.md rule 17).
 * When Onshape changes its page, fix it here, refresh test/fixtures/, and re-verify the affected actions.
 *
 * "seen" notes record the Onshape build each entry was read from on a live page.
 */
/* exported GD_SELECTORS */
var GD_SELECTORS = {
  // Document tabs (seen 1.224.1000707)
  tab: 'tab-list-item',
  tabName: '.os-tab-name',
  tabActiveClass: 'active',
  insertTabTooltip: 'Insert new tab',
  menuItem: 'a.dropdown-item',
  createPartStudioText: 'Create Part Studio',

  // Feature list and part list share one row type (seen 1.224.1000707)
  listItem: '.os-list-item',
  listItemName: '.os-list-item-name',
  listItemLabel: '.os-list-item-label',
  partsHeadingClass: 'os-parts-heading-item',
  defaultFeatureClass: 'ns-default-feature', // Origin, Top, Front, Right
  userFeatureClass: 'ns-user-feature',
  hiddenClass: 'ns-list-item-hidden',
  hiddenTooltipPattern: /\(Hidden\)/i,
  suppressedTooltipPattern: /\(Suppressed\)/i,
  suppressedClassPattern: /suppress/i,
  // Rows that are not features: the "Default geometry" folder and the rollback bar (seen 1.224.1000707)
  defaultFolderName: 'Default geometry',
  rollbackBarClass: 'ns-rollbackbar-holder',
  selectedClassPattern: /(^|-)selected$/,
  // Not yet seen live: any class containing "error" or "warning" on a row counts as a problem state.
  errorClassPattern: /error|fail/i,
  warningClassPattern: /warning/i,
  featuresTitle: '.features-title',
  filterBox: 'input.os-search-box-input',

  // Element toolbar: each tool carries its name and shortcut in a tooltip, e.g. "Extrude (shift+e)"
  toolbarTool: '.os-element-toolbar .tool',
  disabledToolClass: 'disabled',

  // Attributes Onshape uses for tooltips, newest first
  tooltipAttrs: ['data-bs-original-title', 'data-original-title', 'aria-label', 'title'],

  // Default geometry names
  planes: ['Top', 'Front', 'Right'],
  origin: 'Origin',
};

if (typeof module !== 'undefined' && module.exports) module.exports = GD_SELECTORS;
