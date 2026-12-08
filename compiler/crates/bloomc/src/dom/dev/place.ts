// What the person is doing in a part of the page: where it is scrolled, what is typed in its
// fields and where the focus is. Kept before a part of the page is built again and put back after,
// by what each element is (where it is written, `data-bloom-src`, and which one of those it is),
// not by its position, so a view that gained a line above it keeps its scroll.

interface Spot {
  /** The element that stands for it: where it is written and which one of those, or `` for the root. */
  readonly key: string;
  /** The child indices from that element to this one. */
  readonly path: number[];
}

export interface Place {
  scrolls: (Spot & { top: number; left: number })[];
  fields: (Spot & { value: string })[];
  focus: (Spot & { start: number | null; end: number | null }) | null;
}

const ORIGIN = '[data-bloom-src]';

const sources = (root: Element, src: string): Element[] => {
  const all = [...root.querySelectorAll(ORIGIN)];
  if (root.matches(ORIGIN)) all.unshift(root);
  return all.filter((e) => e.getAttribute('data-bloom-src') === src);
};

function spotOf(root: Element, element: Element): Spot | null {
  let at: Element | null = element;
  while (at && at !== root && !at.matches(ORIGIN)) at = at.parentElement;
  if (!at) return null;
  const anchor = at.matches(ORIGIN) ? at : root;
  const src = anchor.getAttribute('data-bloom-src') ?? '';
  const key = anchor.matches(ORIGIN) ? `${src}#${sources(root, src).indexOf(anchor)}` : '';
  const path: number[] = [];
  let node: Node = element;
  while (node !== anchor) {
    const parent: ParentNode | null = node.parentNode;
    if (!parent) return null;
    path.unshift(Array.prototype.indexOf.call(parent.childNodes, node));
    node = parent;
  }
  return { key, path };
}

function elementOf(root: Element, spot: Spot): Element | null {
  let node: Node | undefined = root;
  if (spot.key) {
    const at = spot.key.lastIndexOf('#');
    node = sources(root, spot.key.slice(0, at))[Number(spot.key.slice(at + 1))];
  }
  for (const index of spot.path) node = node?.childNodes[index];
  return node instanceof Element ? node : null;
}

export function capture(root: Element, fields: boolean): Place {
  const place: Place = { scrolls: [], fields: [], focus: null };
  const active = document.activeElement;
  for (const e of [root, ...root.querySelectorAll('*')]) {
    if (e.scrollTop || e.scrollLeft) {
      const spot = spotOf(root, e);
      if (spot) place.scrolls.push({ ...spot, top: e.scrollTop, left: e.scrollLeft });
    }
    if (fields && (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement)) {
      const spot = spotOf(root, e);
      if (spot && e.type !== 'password' && e.value) place.fields.push({ ...spot, value: e.value });
    }
    if (e === active) {
      const spot = spotOf(root, e);
      const field = e as HTMLInputElement;
      if (spot) {
        place.focus = {
          ...spot,
          start: typeof field.selectionStart === 'number' ? field.selectionStart : null,
          end: typeof field.selectionEnd === 'number' ? field.selectionEnd : null,
        };
      }
    }
  }
  return place;
}

export function reinstate(root: Element, place: Place): void {
  const scrolls = () => {
    for (const s of place.scrolls) {
      const e = elementOf(root, s);
      if (e) {
        e.scrollTop = s.top;
        e.scrollLeft = s.left;
      }
    }
  };
  for (const f of place.fields) {
    const e = elementOf(root, f);
    if ((e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement) && !e.value) {
      e.value = f.value;
      e.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  scrolls();
  // Layout settles over the next frame (images, fonts, a list's rows): once more then.
  requestAnimationFrame(scrolls);
  if (place.focus) {
    const e = elementOf(root, place.focus) as HTMLInputElement | null;
    if (e && typeof e.focus === 'function') {
      e.focus({ preventScroll: true });
      if (place.focus.start !== null && place.focus.end !== null && 'setSelectionRange' in e) {
        try {
          e.setSelectionRange(place.focus.start, place.focus.end);
        } catch {
          // A field with no selection (a checkbox).
        }
      }
    }
  }
}
