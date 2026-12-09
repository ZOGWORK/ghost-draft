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
  selectedClass: 'selected',
  // Each row's icon is an SVG <use>; its href names the feature type ("#svg-icon-extrude-button") and any
  // state overlay ("#svg-icon-list-underdefined-overlay"). Seen 1.224.1000707.
  rowIconUse: '.os-list-item-icon use',
  featureTypePattern: /svg-icon-(.+?)-button$/,
  overlayPattern: /^#?svg-icon-(?:list-)?(.+?)-overlay$/,
  // A feature that failed to regenerate gets this row class, and its tooltip carries Onshape's message:
  // "Mirror 1 did not regenerate properly: Select a mirror plane." (seen 1.224.1000707)
  errorRowClass: 'ns-list-item-error',
  // Not yet seen live; assumed by analogy with the error class.
  warningRowClass: 'ns-list-item-warning',
  // Overlay names that mean the feature failed or needs attention. "underdefined" (a sketch not fully
  // constrained) is reported as a state but is not a problem.
  errorStatePattern: /error|fail/i,
  warningStatePattern: /warn|info/i,
  featuresTitle: '.features-title',
  filterBox: 'input.os-search-box-input',

  // Element toolbar: each tool carries its name and shortcut in a tooltip, e.g. "Extrude (shift+e)"
  toolbarTool: '.os-element-toolbar .tool',
  disabledToolClass: 'disabled',

  // Attributes Onshape uses for tooltips, newest first
  tooltipAttrs: ['data-bs-original-title', 'data-original-title', 'aria-label', 'title'],

  // Feature dialogs (seen 1.224.1000707): Sketch, Extrude, Mass properties all use these
  featureDialog: '.feature-dialog',
  dialogOk: '.ns-dialog-button-ok',
  dialogCancel: '.ns-dialog-button-cancel',
  // Number fields use .os-param-label; selection fields use label.os-param-query-list-label
  dialogLabel: '.os-param-label, label.os-param-query-list-label, .os-param-checkbox-label',
  dialogParamItem: '.os-parameter-list-item',
  // Onshape's own automation hook: "Volume: 7999.99929 mm³" etc. on the mass properties fields
  automationText: 'data-automation-tooltip-text',
  numberField: 'input.os-param-number',
  selectionList: '.os-param-selection-list',
  selectionEntry: '.os-param-selection-list-entry',
  selectionEntryDelete: '.os-param-selection-list-entry-delete',
  // The selection field that will receive the next pick carries this class
  selectionFocusClass: 'os-param-query-list-focus',
  // The value box that opens over the canvas after placing a sketch dimension
  canvasValueBox: 'input.os-canvas-text-edit',
  viewport: 'canvas',

  // Context menus (tab and feature rows): open with a right-button press, items need a full press
  contextMenuItem: 'li.context-menu-item',
  renameTabInput: 'input.rename-tab-input',
  addTabButton: '.btn-add-element',

  // Right-side panels
  massPropertiesTooltip: 'Display mass and section properties',
  massDialog: '.mass-property-dialog',
  // Feature dialog extras (seen 1.224.1000707): the direction arrow beside the end type, and the info
  // bubble Onshape shows while previewing, e.g. "Selected tools and targets do not intersect."
  flipDirectionIcon: '#svg-icon-flip-direction',
  noticeMessage: '.osx-bubble-message',
  noIntersectPattern: /do not intersect/i,
  // Bottom-right readout for the current selection: "Point:0.000mm19.060mm-24.919mm" for one point
  selectionReadout: '.primary-measurements',

  // Sketch tool names exactly as their tooltips say, without the shortcut
  sketchTools: {
    line: 'Line',
    rectangle: 'Corner rectangle',
    circle: 'Center point circle',
    arc: '3 point arc',
    spline: 'Spline',
    dimension: 'Dimension',
  },

  // Sketch constraint tools, by their tooltip names (seen 1.224.1000707)
  constraints: [
    'Coincident', 'Concentric', 'Parallel', 'Tangent', 'Horizontal', 'Vertical', 'Perpendicular', 'Equal',
    'Midpoint', 'Normal', 'Pierce', 'Symmetric', 'Fix', 'Curvature',
  ],

  // Named views: Shift+digit. Unlike "n" (normal to sketch), which flips to the far side when pressed while
  // already looking straight at the plane, these give the same camera every time.
  namedViews: {
    Front: { key: '!', code: 'Digit1', keyCode: 49 },
    Right: { key: '$', code: 'Digit4', keyCode: 52 },
    Top: { key: '%', code: 'Digit5', keyCode: 53 },
  },

  // Default geometry names
  planes: ['Top', 'Front', 'Right'],
  origin: 'Origin',
};

if (typeof module !== 'undefined' && module.exports) module.exports = GD_SELECTORS;
