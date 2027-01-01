// The web runtime's modules that listen to the scroll or to sizes, or read the layout, and why CSS cannot do it there (`layout-js.test.ts`
// counts them). A count is a ceiling: lower it when a module drops one; raise it only with a reason CSS cannot meet (data the program reads,
// a gesture, a real virtual window, a browser without the CSS). Candidates still to move to CSS say so in their reason.

export type LayoutJsKind = 'scroll' | 'resize' | 'read';

export interface LayoutJsEntry {
  readonly scroll?: number;
  readonly resize?: number;
  readonly read?: number;
  readonly why: string;
}

export const LAYOUT_JS_ALLOWED: Record<string, LayoutJsEntry> = {
  'actions.ts': {
    read: 1,
    why: 'one offsetWidth read restarts the bar animation a press brought (a reflow is the only restart of a CSS animation)',
  },
  'alia-light.ts': {
    resize: 1,
    read: 4,
    why: "the light is drawn on a canvas round its host: the host's size and corner are the canvas's, re-read when it resizes",
  },
  'alia-voice.ts': {
    resize: 1,
    read: 1,
    why: 'the voice orb is a canvas sized to its host and drawn in its ink',
  },
  'app-nodes.ts': {
    scroll: 3,
    resize: 2,
    read: 15,
    why: 'a strip offers a grab only while it overflows, including after media loads or a panel changes width (CSS cannot query scrollability on every host); the tabs indicator glides between measured tabs (its stretch keyframes need both boxes); the suggestion deck snaps on its scroller and reports the card in front (data); a context menu opens where the press was',
  },
  'bottom-bar.ts': {
    scroll: 2,
    resize: 3,
    read: 4,
    why: "the bar folds on the scroll's direction (no CSS reads a direction in every browser: scroll-state(scrolled) is Chrome's alone); its room is published once per resize (`--bl-bottom-bar-inset`) for pages measured against the window; a focused field mode rides the keyboard, whose height only the visual viewport says (as the sheet's); arrow keys read the direction",
  },
  'breadcrumb.ts': {
    resize: 1,
    read: 3,
    why: 'the trail folds its middle steps into a menu when they do not fit: which steps fit is a count CSS cannot give',
  },
  'browser-chrome.ts': {
    read: 2,
    why: "the browser's own chrome colour (theme-color) is the colour of the bar under it: read when the bar changes, never per frame",
  },
  'chart-plot.ts': {
    resize: 1,
    read: 5,
    why: "a plot's paths are computed in its pixel box (SVG scales strokes otherwise) and a scrub maps the pointer to a value (data)",
  },
  'chrome-stack.ts': {
    resize: 1,
    read: 15,
    why: "the top chrome stack (ADR 0020) knows what CSS cannot: which pinned member is live (shown, not folded, its height, one ResizeObserver, answered in the frame), where a tab's strip is held, and the stack's state read back for tests and the few script readers; the fill itself runs on the compositor",
  },
  'composer-states.ts': {
    resize: 1,
    read: 3,
    why: 'the recording waveform is a canvas sized to its box',
  },
  'composer.ts': {
    resize: 2,
    why: 'candidate for CSS: the field pads by the measured width of its start and send controls (it should be their grid cell); left until the chat UI unification lands',
  },
  'deck.ts': {
    read: 16,
    why: 'panels are resized and reordered by dragging (gesture): the drag reads the panel and rows it moves',
  },
  'dialog-size.ts': {
    resize: 1,
    read: 2,
    why: 'CSS cannot interpolate two intrinsic heights when both computed heights stay auto. Observe the content and sample the panel before interrupting a transition and after applying the viewport limit.',
  },
  'display.ts': {
    resize: 1,
    read: 7,
    why: 'a progress ring traces its path in its box; a meter maps a scrub to a value (data); a row of pills folds the ones that do not fit into "+N" (a count CSS cannot give)',
  },
  'floating.ts': {
    scroll: 1,
    resize: 1,
    read: 22,
    why: "menus grow out of their trigger (a morph between two measured boxes) and are placed against the viewport with the kit's rules (gutter, side with more room); candidate for CSS anchor positioning once it is in every browser",
  },
  'forms.ts': { read: 1, why: 'arrow keys read the text direction once per key' },
  'gallery.ts': {
    scroll: 1,
    resize: 1,
    read: 19,
    why: "the viewer pages, pinches, pans and drags to dismiss (gestures) and opens from the picture's measured box",
  },
  'geometry.ts': {
    resize: 2,
    read: 12,
    why: "onGeometryChange and the toolbar's room are data the program reads",
  },
  'focus-target.ts': {
    read: 1,
    why: 'focus traps and navigation handoffs must skip controls hidden by a responsive display rule',
  },
  'gestures.ts': {
    scroll: 1,
    read: 1,
    why: "gesture recognisers: a wheel and a pointer's position in the view are data",
  },
  'glass-presentation.ts': {
    read: 11,
    why: 'a glass panel morphs out of its control: from one measured box to the other',
  },
  'help.ts': {
    read: 7,
    why: 'candidate for CSS anchor positioning: a tip is placed beside its anchor inside the window, once as it opens',
  },
  'insets.ts': {
    resize: 1,
    read: 1,
    why: 'the safe area is data the program reads (@Environment(\\.safeAreaInsets)); CSS keeps env() for its own use',
  },
  'keyboard-overlay.ts': {
    scroll: 1,
    resize: 1,
    read: 2,
    why: "the on-screen keyboard's height is only in the visual viewport (no CSS unit for it in every browser)",
  },
  'list-keys.ts': {
    read: 9,
    why: "j/k move between rows and bring the row under the chrome; a row's tab stop is the control that is most of it (focus data, read as rows are drawn)",
  },
  'list.ts': {
    scroll: 5,
    resize: 1,
    read: 8,
    why: "a real virtual window: rows drawn as they come into sight, held at their measured height, the end reached for the next page, a row kept in place as rows above it load; a row the app asks for (`\\.scrollTo`) is checked where the smooth scroll's end left it (`scrollend`: the rows on the way were only estimated, which no CSS can know)",
  },
  'menu.ts': {
    read: 6,
    why: "a submenu is placed beside its row and the pointer's aim toward it keeps it open (a moving triangle)",
  },
  'follow-hold.ts': {
    scroll: 2,
    resize: 2,
    read: 5,
    why: 'Open hold menus live outside the virtual list. Measure the trigger and visible viewport once per frame to follow list movement, keyboard and zoom, and reuse the bounds to decide whether a lift stays on the trigger.',
  },
  'hold-picker.ts': {
    read: 2,
    why: 'The mounted tray can change from skeletons to one or more options. Its intrinsic width and height decide which edge of the held control fits and where its first touch target lands.',
  },
  'message-context-menu.ts': {
    read: 7,
    why: 'Only an open selection measures the speaker and preview. The lift and return need both boxes. The shared hold presentation follows the viewport and virtual list.',
  },
  'modifiers.ts': {
    resize: 1,
    read: 17,
    why: "a sticky view taller than its scroller is lifted by what it overflows (CSS has no own-height in top); a double tap and a tap report where (once, as the tap lands: a point is data CSS cannot give); the keyboard reveals the caret's line",
  },
  'navigator.ts': { read: 1, why: 'finds the scroller a screen restores its place in' },
  'grid-columns.ts': {
    resize: 1,
    read: 2,
    why: "a Grid's `.flow(.columns)` sends every k-th cell to one column: CSS chooses k (auto-fit) but cannot place a cell by its index modulo it, so the count of tracks and each cell's height are read (once per size change, before the frame is painted) to write its column and row span",
  },
  'nodes.ts': {
    read: 4,
    why: 'a slider maps the pointer to a value (data); the sheet reads the window once as it opens',
  },
  'overlay.ts': {
    read: 6,
    why: "a modal's first focus is a control wholly in view, and the scroll lock keeps the scrollbar's room",
  },
  'pager.ts': {
    scroll: 2,
    read: 5,
    why: 'the page in front is data the program reads: read when the scroll ends (scrollend), on every scroll only without it',
  },
  'popover.ts': {
    resize: 1,
    why: "a popover is placed again when its content changes size (floating.ts's placement)",
  },
  'refresh.ts': { scroll: 1, why: "pull to refresh is a finger's gesture at the scroller's top" },
  'reorder.ts': {
    resize: 1,
    read: 5,
    why: "drag to reorder (gesture): the rows' boxes as they move, cancelled on a resize",
  },
  'resize-handle.ts': { read: 2, why: "a split's handle is dragged (gesture)" },
  'route-views.ts': {
    read: 2,
    why: "a picture that opens a route is measured for the route's shared transition",
  },
  'scroll-buttons.ts': {
    scroll: 1,
    read: 3,
    why: 'CSS cannot update aria-disabled and tab order at either end. Only a button press reads direction, item edges and page width to step variable-width cards in browsers without scroll buttons.',
  },
  'scroll-restoration.ts': {
    scroll: 3,
    resize: 1,
    read: 9,
    why: "a screen's scroll place is data kept per history entry and per moved stack, written back with retries as content arrives; a restoration gives way to the person's wheel, touch or key. A list that starts from its end (a conversation) is placed at its end the same way where CSS cannot (`scroll-initial-target` is the page's first scroll only, and the browser keeps no anchor at the very top): whether the end is in sight is read",
  },
  'segmented.ts': { read: 1, why: 'arrow keys read the text direction once per key' },
  'selection-drag.ts': {
    read: 7,
    why: 'once per recognized hold, locate the scroll owner and its visible edges between floating toolbars for pointer-driven range selection and auto-scroll, including virtualized rows',
  },
  'shared-element.ts': {
    read: 8,
    why: 'a shared element flies between two measured boxes, its picture from one fit to the other, read once per move (View Transitions cannot carry a playing video between screens)',
  },
  'sheet-detents.ts': {
    scroll: 1,
    resize: 2,
    read: 4,
    why: "a sheet's detents use the visual viewport less the keyboard, which resizes or pans the viewport in sheets and bottom dialogs (no CSS unit for it in every browser)",
  },
  'sheet-drag.ts': {
    read: 6,
    why: 'a sheet is dragged to dismiss (gesture), its inner scroller first',
  },
  'sheet.ts': {
    read: 1,
    why: 'a press through a clear sheet is forwarded only when the views on its path have no painted background',
  },
  'slider.ts': { read: 3, why: 'a slider maps the pointer to a value (data)' },
  'sortable-chip-row.ts': { read: 2, why: 'drag to reorder chips (gesture)' },
  'spinner.ts': {
    why: 'listed for its per-frame loop, not counted: the shape morph blends 126 frames into the path; CSS d is not in Safari and SMIL would build every frame before the first paint',
  },
  'sweep.ts': {
    scroll: 1,
    read: 11,
    why: "the sweep is a WebGL effect drawn from a control's box to the window; the input that stops it is heard",
  },
  'tab-transition.ts': {
    read: 1,
    why: 'a tab change keeps the reading position: read once as the tab changes',
  },
  'timing.ts': {
    resize: 1,
    read: 9,
    why: "an .animation of a size the content changed (auto to auto) has no CSS transition in every browser (interpolate-size is Chrome's alone): it plays from the measured size",
  },
  'toast.ts': { read: 1, why: 'a toast is swiped away (gesture)' },
  'top-toolbar.ts': {
    scroll: 1,
    resize: 3,
    read: 6,
    why: "the large title's fade is CSS (a view timeline); the listener is only the fallback of a browser without view timelines (Firefox). A toolbar as tall as its content (an accessory, a stacked title) publishes its height for the sticky rows under it; a video under the bar is found by an observer",
  },
  'video-controls.ts': {
    resize: 1,
    read: 2,
    why: 'the seek bar maps the pointer to a time (data); the controls fit their size class',
  },
  'video.ts': {
    read: 3,
    why: "a video's picture flies to and from the dock between measured boxes",
  },
};
