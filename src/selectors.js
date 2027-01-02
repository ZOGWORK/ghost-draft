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
  // A point's readout in a document that is not in mm: "Point:-2.462in-0.691in0.000in"
  otherUnitPoint: /^Point:.*\d\s*(?:in|ft|cm|m|yd)(?![a-z])/,
  // A tab's own id, the one after /e/ in the address (read live 2026-12-28)
  tabIdAttr: 'data-id',
  insertTabTooltip: 'Insert new tab',
  menuItem: 'a.dropdown-item',
  createPartStudioText: 'Create Part Studio',
  // The document menu left of the document's name (its button read live 2026-12-30) and its units dialog, whose sections
  // each hold a native list (read live 2026-12-28)
  documentMenuButton: '.nav-hamburger-menu',
  workspaceUnitsPattern: /^Workspace units/,
  unitOptions: 'osx-unit-options',
  lengthUnitSelect: '.os-unit-length .osx-default-unit select',
  millimeter: 'Millimeter',

  // Feature list and part list share one row type (seen 1.224.1000707)
  listItem: '.os-list-item',
  listItemName: '.os-list-item-name',
  listItemLabel: '.os-list-item-label',
  partsHeadingClass: 'os-parts-heading-item',
  // Below the parts, other bodies come in their own groups (read live 2026-12-21: "Surfaces (1)", a
  // row with notSelectableClass but not partsHeadingClass). Each starts a new group of the list.
  notSelectableClass: 'ns-list-item-not-selectable',
  groupHeadingPattern: /^(.+) \((\d+)\)$/,
  surfacesGroup: 'Surfaces',
  // A surface's row shows this icon where a part's shows #svg-icon-part (read live 2026-12-21).
  surfaceIcon: '#svg-icon-surface',
  // A group heading's arrow; its icon has expandedIconClass while the group is open (read live).
  groupExpander: '.node-expander',
  expandedIconClass: 'expanded',
  defaultFeatureClass: 'ns-default-feature', // Origin, Top, Front, Right
  userFeatureClass: 'ns-user-feature',
  hiddenClass: 'ns-list-item-hidden',
  nestedClass: 'ns-list-item-nested', // a row shown inside an open folder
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
  // The title over the feature list while the filter box hides rows: "Features (2 of 315)" (read live 2026-12-26).
  filteredTitle: /\(\d+ of \d+\)/,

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
  quantityPattern: /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*(mm|cm|m|in|ft|degrees|degree|deg|rad|\u00b0)?$/,
  unitFactors: {
    mm: ['length', 1], cm: ['length', 10], m: ['length', 1000], in: ['length', 25.4], ft: ['length', 304.8],
    // The Hole dialog shows an angle as "82 degree" (read live 2026-12-21).
    deg: ['angle', 1], degree: ['angle', 1], degrees: ['angle', 1], '\u00b0': ['angle', 1], rad: ['angle', 180 / Math.PI],
    '': ['unitless', 1],
  },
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
  massValuePattern: /^(Volume|Surface area|Mass):\s*(.*\S)\s*$/,
  massKeys: { Volume: 'volume', 'Surface area': 'area', Mass: 'mass' },
  // Read live 2026-12-25: "Center of mass x coordinate: 13.1 mm", filled in a moment after the panel opens.
  massCentrePattern: /^Center of mass ([xyz]) coordinate:\s*(.*?)\s*$/,
  // Feature dialog extras (seen 1.224.1000707): the direction arrow beside the end type, and the info
  // bubble Onshape shows while previewing, e.g. "Selected tools and targets do not intersect."
  flipDirectionIcon: '#svg-icon-flip-direction',
  // The Plane dialog's "Opposite direction" arrow beside Offset distance (read live)
  oppositeDirectionIcon: '#svg-icon-flip-direction-opposite',
  // The Draft dialog's Opposite direction (read live 2026-12-21, build 1.225.1002124): a boolean shown as
  // an inline icon that reads flip-rotation-opposite when off and flip-rotation once pressed.
  flipRotationIcons: ['#svg-icon-flip-rotation-opposite', '#svg-icon-flip-rotation'],
  noticeMessage: '.osx-bubble-message',
  // What the switched-on sketch tool asks for next: Mirror says "Select a mirror line.", then "Select entities to be
  // mirrored." once it has one (read live 2026-12-26)
  toolMessage: 'osx-command-toolbar-message .os-bubble-message',
  mirrorReadyPattern: /entities to be mirrored/i,
  noIntersectPattern: /do not intersect/i,
  // A rib that goes away from its part (read live 2026-12-25): only once the feature is in the tree, not in the dialog.
  ribMissedPattern: /None of the ribs intersected a part/i,
  // Both seen live when Onshape refuses constraint picks.
  unusableEntitiesPattern: /could not be used|must involve something from the sketch/i,
  // Bottom-right readout for the current selection: "Point:0.000mm19.060mm-24.919mm" for one point
  selectionReadout: '.primary-measurements',
  // A selected circle's readout (read live 2026-12-18): "Diameter:8.000mm"
  diameterReadout: /^Diameter:\s*(-?[\d.]+)\s*mm/,
  // A selected arc's readout (read live 2026-12-25): "Radius:10.000mm"
  radiusReadout: /^Radius:\s*(-?[\d.]+)\s*mm/,
  // A selected line's readout (read live 2026-12-19): "Length:46.000mm"
  lengthReadout: /^Length:\s*(-?[\d.]+)\s*mm/,
  // A press inside a closed sketch region reads its area ("Area:538.859mm2", read live 2026-12-24)
  regionReadout: /^Area:/,
  // The width in mm Onshape gives a slot before its own is typed, whatever the pointer does (read live, 5 times)
  slotWidth: 20,
  // Sketch Offset's preview, read live 2026-12-24: drawn 5 mm out on the pointer's side, its distance label
  // half way out and a flip arrow beyond it; a press on the preview curve opens the distance box.
  offsetPreview: { distance: 5 },
  // A selected sketch point's readout
  pointReadout: /^Point:/,

  // Sketch tool names exactly as their tooltips say, without the shortcut
  sketchTools: {
    line: 'Line',
    rectangle: 'Corner rectangle',
    circle: 'Center point circle',
    arc: '3 point arc',
    tangentArc: 'Tangent arc',
    spline: 'Spline',
    dimension: 'Dimension',
    // Read live 2026-12-19: Mirror takes the mirror line first, then each entity; Construction toggles the
    // selected entities to construction geometry. Read live 2026-12-21 (build 1.225.1001599): with
    // entities selected, Construction carries activeToolClass exactly when they are construction.
    mirror: 'Mirror',
    construction: 'Construction',
    // Read live 2026-12-20: Linear pattern previews as soon as an entity is pressed (3 instances along +u
    // 25 mm apart, 1 along +v); see patternPreview below.
    linearPattern: 'Linear pattern',
    circularPattern: 'Circular pattern',
    // Read live 2026-12-24 (build 1.225.1002124): the sketch toolbar's Trim (m), Offset (o), Sketch fillet
    // (shift+f) and Inscribed polygon.
    trim: 'Trim',
    // Offset, read live 2026-12-24: press the curves, rest the pointer on the side to offset to, then press
    // the preview curve; a canvas value box opens at "5 mm" (flip, OK, cancel) and the typed distance makes it.
    offset: 'Offset',
    // Slot, read live 2026-12-24 (opened through tool search): press a line, then press again to place the
    // slot round it. It comes out 20 mm wide whatever the pointer's distance, with its own width dimension
    // (a diameter label straight up from one end); no value box opens.
    slot: 'Slot',
    // Inscribed polygon, read live 2026-12-24: a press for the centre, a press for the middle of an edge (the
    // construction circle sits inside, touching each edge's middle); then "< 6 >" shows by the pointer, typed
    // digits set the sides and Enter makes it. It has a centre point, a sides count ("5x") and no dimension;
    // the tool stays on until Escape.
    polygon: 'Inscribed polygon',
    // The same tool with the construction circle outside, through the corners: the second press marks a corner.
    outerPolygon: 'Circumscribed polygon',
    // Sketch fillet, read live 2026-12-24: press a corner point and a preview shows at the last radius used
    // (with an "R…" label wherever it lands); Enter opens the canvas value box at that radius, and the typed
    // radius makes the fillet, with its own radius dimension. Typed digits do nothing.
    fillet: 'Sketch fillet',
    text: 'Text',
  },

  // The Configuration panel and its "Variable input" dialog, read live 2027-01-01. The inputs made there stand at the top of
  // the Part Studio's tree, and #name uses them in any value.
  configuration: {
    toggle: '[data-bs-original-title="Configuration panel"]',
    pane: '.configuration-tables-pane',
    add: '.configuration-tables-pane .dropdown-toggle-split',
    item: '.configuration-tables-pane .dropdown-item',
    variable: 'Configuration variable',
    dialog: '.configuration-setup-dialog',
    row: '.os-parameter-list-item',
    label: '.os-param-label',
    types: ['Length', 'Angle', 'Integer', 'Real', 'Text'],
    ok: '.button-ok',
    cancel: '.backbone-cancel',
  },

  // The sketch Text tool, read live 2027-01-01: two presses give the corners of the text box, then this dialog opens. OK
  // keeps the height of the box and stretches its width to the text; an upright construction line runs down its middle.
  sketchText: {
    dialog: '.sketch-text-dialog',
    font: 'select.sketch-text-font-value',
    text: 'textarea.sketch-textarea-value',
    // Right-click on the text, then this entry: the box then takes an expression, such as #Team_number.
    menuItem: '.context-menu-item',
    toExpression: 'Convert to expression',
    expression: 'input.os-param-number',
    ok: '.button-ok',
    cancel: '.backbone-cancel',
  },

  // Sketch Linear pattern's preview, read live 2026-12-20 (build 1.225.1001599, Top plane): instance
  // counts and spacings are labels drawn on the canvas, anchored at the leftmost, then the
  // lowest, of the circle centres and line ends pressed (see patternAnchor). The u count label sits labelOffset
  // right of and below the first copy's anchor, the u spacing label that far below the middle of the gap;
  // the v count label left of and above the first v copy's anchor, the v spacing label left of the middle.
  // labelOffset is in the canvas's own pixels: 50 on the page where a screen has two for one (macOS), 100 on an
  // ordinary one (read live 2026-12-26, Chrome on Windows). A double click on
  // a label opens the canvas value box with the count ("3") or spacing ("25 mm"); a negative spacing
  // reverses the direction. A press on empty canvas commits the pattern (Escape cancels it), and one Undo
  // removes a committed pattern whole.
  // round: sketch Circular pattern (read live 2026-12-26, Chrome on Windows), a full turn of 3 about the Origin at first,
  // whatever is selected. Its count label is label times as far from the Origin as the anchor is, on the same line out. The
  // centre has a handle: dragged onto a point it is held there, left where it came up it is held by nothing, even on the
  // Origin. The label stays where it is meanwhile.
  patternPreview: { spacing: 25, countU: 3, countV: 1, labelOffset: 100, round: { count: 3, label: 1.4 } },

  // A toolbar tool that is switched on (Dimension, a constraint tool) carries this class
  activeToolClass: 'is-active',
  // Onshape's "Search tools" box (Alt+C): opens any tool by name, including ones a narrow window hides
  toolSearchTrigger: '.command-search-trigger',
  toolSearchInput: 'input.os-search-box-input',
  toolSearchPlaceholder: 'Search tools',
  toolLabel: '.tool-label',
  // The search lists some tools under another name than their tooltip on the toolbar (read live 2026-12-25). The
  // toolbar shows only the last used tool of a group, so after a Slot the Sketch fillet has to come from the search.
  // The radius Sketch fillet tries first in a fresh page, in mm; later it is the last one typed (read live 2026-12-25).
  filletRadius: 20,
  // Taken as the last radius typed (mm) after no radius box opened: finite, so that the helper line still has a bend.
  unknownFilletRadius: 200,
  // Onshape's own keys for sketch tools that a narrow toolbar folds away (each pressed live 2026-12-26: the tool was
  // active 40 to 50 ms later, with the key in its tooltip). Symmetric, Concentric and the others have none.
  toolKeys: {
    Coincident: ['i'], Horizontal: ['h'], Vertical: ['v'], Parallel: ['b'], Tangent: ['t'], Equal: ['e'],
    Perpendicular: ['L', { shiftKey: true }], Midpoint: ['M', { shiftKey: true }],
  },
  toolSearchNames: { 'Sketch fillet': 'Fillet' },
  // Icon buttons inside dialogs (the direction arrow) are the nearest ancestor matching this
  iconButton: '[class*="button"]',
  // An open sketch's dialog text starts with its name: "Sketch 3 Sketch plane Top plane ×..."
  sketchDialogPattern: /^(.*?)\s*Sketch plane/,
  // The sketch dialog once a part's face is its plane
  sketchOnFacePattern: /Sketch plane\s*Face of /,

  // Onshape's banner once the session has lapsed (seen 2026-12-21, build 1.225.1001599): the page stops
  // taking edits until "Click here to reconnect", and may then send the tab to the sign-in page.
  sessionTimedOutPattern: /Your Onshape session has timed out/,
  // Where Onshape goes when the session ends, without the banner above and in the middle of an action (seen live 2026-12-26)
  signInPath: /^\/signin\b/,
  // The bar over a document that can only be looked at: "This document was shared via a link and is view only." Signed out,
  // a shared document opens like this, not on the sign-in page (read live 2026-12-30).
  viewOnlyBar: '.os-view-only-toolbar',
  signInButtonText: 'Sign in',

  // Toolbar tools by tooltip name
  tools: {
    newSketch: 'Create new sketch',
    undo: 'Undo',
    redo: 'Redo',
    extrude: 'Extrude',
    revolve: 'Revolve',
    mirror: 'Mirror',
    split: 'Split',
    boolean: 'Boolean',
    fillet: 'Fillet',
    chamfer: 'Chamfer',
    linearPattern: 'Linear pattern',
    circularPattern: 'Circular pattern',
    draft: 'Draft',
    hole: 'Hole',
    loft: 'Loft',
    sweep: 'Sweep',
    thicken: 'Thicken',
    offsetSurface: 'Offset surface',
    rib: 'Rib',
    variable: 'Variable',
    shell: 'Shell',
    mateConnector: 'Mate connector',
    plane: 'Plane',
  },

  // Candidate whole-sketch labels for solid extrusion. Synthetic fixtures only.
  extrudeProfiles: ['Faces and sketch regions to extrude', 'Faces to extrude'],
  sketchFacesPrefix: 'Faces of ',
  // One picked region of a sketch, one entry per region (read live 2026-12-21, build 1.225.1001599).
  sketchFacePrefix: 'Face of ',
  // A sketch row lands in a profile field as "Faces of Sketch 17" (Loft) and in a path field as
  // "Edges of Sketch 19" (Sweep), read live 2026-12-21.
  entryPrefixPattern: /^(Vertex|Faces|Edges) of /,
  edgeEntryPattern: /^Edge of ./,
  faceEntryPattern: /^Face of ./,
  vertexEntryPattern: /^Vertex of ./,
  // A Hole feature is named after its settings ("Ø 5 mm THRU", read live 2026-12-21), so it is found by type.
  holeFeatureType: 'hole',
  variableFeatureType: 'assign-variable',
  variableNamePattern: /^[A-Za-z_][A-Za-z0-9_]*$/,
  // dimension() kinds: between two points, two parallel lines, two lines at an angle, or a circle's or arc's size
  dimensionKinds: ['horizontal', 'vertical', 'aligned', 'parallel', 'angle', 'diameter', 'radius'],
  entryPlaneSuffixPattern: / plane$/,

  // Field labels in feature dialogs, exactly as shown (seen 1.224.1000707)
  labels: {
    depth: 'Depth',
    // Extrude end (read live 2026-12-18): End type is a drop-down; Symmetric a checkbox for Blind and
    // Through all; each "Up to" type adds its own selection field.
    endType: 'End type',
    symmetric: 'Symmetric',
    upToPart: 'Up to surface or part',
    upToFace: 'Up to face',
    mergeScope: 'Merge scope',
    revolveAxis: 'Revolve axis',
    // Mirror (read live 2026-12-25): the type is a drop-down. Part mirror has New / Add / Remove / Intersect, and
    // Merge with all and Merge scope unless New; Feature mirror has Features to mirror and Reapply features.
    mirrorType: 'Mirror type',
    mirrorTypes: { parts: 'Part mirror', features: 'Feature mirror' },
    featuresToMirror: 'Features to mirror',
    mergeWithAll: 'Merge with all',
    entitiesToMirror: 'Entities to mirror',
    mirrorPlane: 'Mirror plane',
    partsToSplit: [/^Parts.* to split$/],
    splitTool: 'Entity to split with',
    booleanTools: 'Tools',
    booleanTargets: 'Targets',
    radius: 'Radius',
    // Fillet and Chamfer dialogs (read live 2026-12-21, build 1.225.1001599): an edge picked in the
    // viewport is the entry "Edge of <feature that made it>"; Chamfer type defaults to the last one used.
    entitiesToFillet: 'Entities to fillet',
    entitiesToChamfer: 'Entities to chamfer',
    chamferType: 'Chamfer type',
    chamferEqual: 'Equal distance',
    distance: 'Distance',
    // Linear and Circular pattern dialogs (read live 2026-12-21, build 1.225.1001599). Circular pattern is
    // folded out of a narrow toolbar and opens through the tool search. A plane row does not land in
    // Direction; an edge does.
    patternType: 'Pattern type',
    patternTypes: { part: 'Part pattern', feature: 'Feature pattern' },
    entitiesToPattern: [/^(Entities|Features|Parts|Faces) to pattern$/],
    patternDirection: 'Direction',
    patternAxis: 'Axis of pattern',
    instanceCount: 'Instance count',
    angle: 'Angle',
    equalSpacing: 'Equal spacing',
    // Draft dialog (read live 2026-12-21, build 1.225.1002124): an unlabelled Neutral plane / Parting line
    // choice, then the Neutral plane and Entities to draft fields. A plane row lands in Neutral plane as
    // "Top plane". The angle opened at 30 deg, the last one used.
    draftNeutralMode: 'Neutral plane',
    draftPartingMode: 'Parting line',
    neutralPlane: 'Neutral plane',
    entitiesToDraft: 'Entities to draft',
    draftAngle: 'Draft angle',
    // Hole dialog (read live 2026-12-21, build 1.225.1002124): unlabelled Inch / Metric and Simple /
    // Counterbore / Countersink choices (Inch first time, with inch sizes), then the points field. A whole
    // sketch's row lands as "Missing Vertices of Sketch 15" for a sketch of one circle; a press on the
    // circle's centre lands as "Vertex of Sketch 15", and Merge scope then fills itself with the part.
    // Loft and Sweep dialogs (read live 2026-12-21, build 1.225.1002124): Solid / Surface / Thin and
    // New / Add / Remove / Intersect choices, then Profiles (Loft) or the regions and Sweep path (Sweep).
    bodySolid: 'Solid',
    // Extrude as Surface (read live 2026-12-21): the profile field becomes Sketch curves to extrude, a sketch
    // row lands as "Edges of Sketch 21", the operations are New / Add, and the next Extrude opens on Surface.
    bodySurface: 'Surface',
    extrudeCurves: 'Sketch curves to extrude',
    // Thicken: New / Add / Remove / Intersect, then these fields. A surface lands from its row in the
    // Surfaces group of the parts list ("Surface 1"); a feature row does not land.
    thickenFaces: 'Faces and surfaces to thicken',
    // Variable (read live 2026-12-21, opened through the tool search): Assigned / Measured / From import and
    // Length / Angle / Number / Other choices, then Name (a text box), Value and Description. The row reads
    // "#gd_t = 6 mm" and its type is assign-variable.
    variableAssigned: 'Assigned',
    variableMeasured: 'Measured',
    variableEntities: 'Entities',
    booleanOffset: 'Offset',
    booleanOffsetAll: 'Offset all',
    variableTypes: { Length: ' mm', Angle: ' deg', Number: '' },
    variableName: 'Name',
    variableValue: 'Value',
    midPlane: 'Mid plane',
    // Rib (read live 2026-12-25). Merge ribs was on, the other two boxes off.
    ribProfiles: 'Sketch profiles',
    ribParts: 'Parts',
    ribThickness: 'Thickness',
    ribDirection: 'Rib extrusion direction',
    ribDirections: { parallel: 'Parallel to sketch plane', normal: 'Normal to sketch plane' },
    ribDraft: 'Draft',
    ribExtend: 'Extend profiles to part',
    ribMerge: 'Merge ribs',
    thickness1: 'Thickness 1',
    thickness2: 'Thickness 2',
    operationNew: 'New',
    loftProfiles: 'Profiles',
    sweepProfiles: 'Faces and sketch regions to sweep',
    sweepPath: 'Sweep path',
    // Read live 2026-12-28: the Sweep dialog's Surface body, the Offset surface dialog, and Split's and Thicken's Keep tools
    sweepFullPath: 'Extend to full path',
    sweepCurves: 'Edges and sketch curves to sweep',
    offsetFaces: 'Faces, surfaces, and sketch regions to offset',
    surfaceOffset: 'Offset',
    keepTools: 'Keep tools',
    bodiesToDelete: 'Entities to delete',
    holeMetric: 'Metric',
    holeSimple: 'Simple',
    // Counterbore and Countersink add these fields (read live 2026-12-21); their defaults are left from
    // earlier holes or in inches, so every size is typed.
    counterboreDiameter: 'Counterbore diameter',
    counterboreDepth: 'Counterbore depth',
    countersinkDiameter: 'Countersink diameter',
    countersinkAngle: 'Countersink angle',
    holeStyles: ['Simple', 'Counterbore', 'Countersink'],
    holePoints: 'Sketch points to place holes',
    diameter: 'Diameter',
    termination: 'Termination',
    holeEnds: ['Blind', 'Through all'],
    hollow: 'Hollow',
    facesToRemove: 'Faces to remove',
    partsToHollow: 'Parts to hollow',
    shellThickness: 'Shell thickness',
    showConstraints: 'Show constraints',
    // Mate connector dialog (read live 2026-12-17)
    mateOrigin: 'Origin entity',
    mateMove: 'Move',
    mateOwner: 'Select owner entity',
    translationSuffix: ' translation',
    rotationAxis: 'Rotation axis',
    rotationAngle: 'Rotation angle',
    // Plane dialog (read live: Entities, Offset distance, Flip normal)
    planeEntities: 'Entities',
    offsetDistance: 'Offset distance',
  },

  // Field controls inside a dialog row (seen 1.224.1000707): a row of buttons (New / Add / Remove) is an
  // .os-param-tabs holding .option items; a dropdown (Blind / Up to face) is an osx-select with a toggle
  checkboxInput: 'input[type="checkbox"]',
  paramTabs: '.os-param-tabs',
  paramOption: '.option',
  activeOptionClass: 'os-active',
  selectToggle: '.os-select-toggle',
  selectValue: '.os-select-match-text',
  listLabelAttr: 'data-display-tooltip',
  // Not yet seen live: the items of an open osx-select dropdown
  selectOption: '.os-select-choices-row, .osx-select-choices-row, .dropdown-item, [role="option"]',

  // Context menu items on tabs and feature rows
  menu: {
    rename: 'Rename',
    edit: 'Edit…',
    // A sketch's row has Hide or Show, and Hide other sketches while it shows (read live 2026-12-27).
    hide: 'Hide',
    show: 'Show',
    hideOtherSketches: 'Hide other sketches',
    // The Parts heading's eye, read live 2026-12-22 (build 1.225.1002124): titled "Hide all parts" while
    // any part shows, "Show all parts" once all are hidden. Hidden inside an open sketch, the parts come
    // back by themselves when the sketch is cancelled, not when it is closed.
    hideAllParts: 'Hide all parts',
    showAllParts: 'Show all parts',
    // The same eye on the "Surfaces (n)" heading (read live 2026-12-26).
    hideAllSurfaces: 'Hide all surfaces',
  },
  partsHeadingEye: '.os-parts-heading-item .ns-visibility-icon',
  // Each part row has its own eye, titled "Hide Part 50" or "Show Part 50"; it selects nothing (read live 2026-12-25)
  rowEye: '.ns-visibility-icon',
  // A part's menu says "Assign material…", or "Edit material…" once it has one. The dialog's list is searched by
  // typing; each row holds the name, then its density in <small> (read live 2026-12-25).
  materialMenuPattern: /^(Assign|Edit) material/,
  materialEditPattern: /^Edit material/,
  materialDialog: '.material-dialog',
  materialToggle: '.ui-select-toggle',
  materialSearch: 'input.ui-select-search',
  materialRow: '.ui-select-choices-row',
  // The names Onshape gives parts and surfaces: looked for in the parts list before the feature list
  bodyNamePattern: /^(Part|Surface) \d+$/,
  // A hidden part's row in the parts list carries this class
  hiddenRowClass: 'ns-list-item-hidden',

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
  // The views from behind, each with the default plane it looks straight at: for picks on the far side of a part.
  backViews: {
    Back: { key: '@', code: 'Digit2', keyCode: 50, plane: 'Front' },
    Left: { key: '#', code: 'Digit3', keyCode: 51, plane: 'Right' },
    Bottom: { key: '^', code: 'Digit6', keyCode: 54, plane: 'Top' },
  },

  operations: { newSolid: 'New', remove: 'Remove' },
  endTypes: ['Blind', 'Up to next', 'Up to face', 'Up to part', 'Through all'],
  volumeMm3: /^\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*mm(?:\u00b3|3)\s*$/,

  // Default geometry names
  planes: ['Top', 'Front', 'Right'],
  origin: 'Origin',
};

if (typeof module !== 'undefined' && module.exports) module.exports = GD_SELECTORS;
