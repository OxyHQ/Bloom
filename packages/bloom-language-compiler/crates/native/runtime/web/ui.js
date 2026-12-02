// BloomUI on the DOM, without React (ADR 0004, prototype). Each node is a function that
// returns DOM nodes. A prop is a value, or a getter (`() => value`) where the view's body
// reads state: the node binds a getter with one computation, so a write updates that
// attribute or text alone. Layout and paint are CSS classes from Bloom's tokens
// (`bloom.css`), which the compiler picks when the modifier's value is static.

import { effect, root, signal, untrack } from './reactive.js';

const doc = () => globalThis.document;

function el(tag, cls) {
  const e = doc().createElement(tag);
  if (cls) e.className = cls;
  return e;
}

/** `value` now, or bound: `apply` runs again when a getter's reads change. */
function bind(value, apply) {
  if (typeof value === 'function') effect(() => apply(value()));
  else apply(value);
}

/** Appends a child: a node, a text, a list of children, or a getter of any of these. */
export function insert(parent, child) {
  if (child == null || child === false) return;
  if (Array.isArray(child)) {
    for (const c of child) insert(parent, c);
    return;
  }
  if (typeof child === 'function') {
    dynamic(parent, child);
    return;
  }
  parent.appendChild(child instanceof Node ? child : doc().createTextNode(String(child)));
}

/** A region between two markers whose children `build` makes again when its reads change. */
function dynamic(parent, build) {
  const start = doc().createTextNode('');
  const end = doc().createTextNode('');
  parent.appendChild(start);
  parent.appendChild(end);
  effect(() => {
    const children = build();
    const frag = doc().createDocumentFragment();
    insert(frag, children);
    const p = end.parentNode;
    let n = start.nextSibling;
    while (n && n !== end) {
      const next = n.nextSibling;
      p.removeChild(n);
      n = next;
    }
    p.insertBefore(frag, end);
  });
}

/**
 * A branch (`switch`, `if`): the getter `key` picks it, and `build` draws it. The branch is
 * drawn again only when the key changes, not on every read the key's expression makes.
 */
export function when(key, build) {
  // The key is a memo: its own computation writes a signal, which ignores an equal value,
  // so the region below re-runs (disposing the old branch's computations) only on a change.
  const [k, setK] = signal(untrack(key));
  effect(() => setK(key()));
  return () => {
    const v = k();
    return untrack(() => build(v));
  };
}

/** Universal modifiers: their classes (static) and their dynamic ones. */
export function mod(node, cls) {
  if (cls) node.classList.add(...cls.split(' '));
  return node;
}

export function Text(content, cls) {
  const e = el('span', cls ? `bl-text ${cls}` : 'bl-text');
  if (typeof content === 'function') {
    const t = doc().createTextNode('');
    e.appendChild(t);
    effect(() => {
      t.data = String(content());
    });
  } else {
    e.textContent = String(content);
  }
  return e;
}

export function VStack(opts, children) {
  const e = el('div', `bl-v gap-${opts.spacing ?? 'none'}`);
  insert(e, children);
  return e;
}

export function HStack(opts, children) {
  const e = el('div', `bl-h gap-${opts.spacing ?? 'sm'}`);
  insert(e, children);
  return e;
}

export function ScrollView(_opts, children) {
  const e = el('div', 'bl-scroll');
  insert(e, children);
  return e;
}

export function ProgressView(opts = {}) {
  const e = el('div', `bl-progress bl-progress-${opts.controlSize ?? 'md'}`);
  e.setAttribute('role', 'progressbar');
  e.setAttribute('aria-busy', 'true');
  return e;
}

export function GroupedSection(opts, children) {
  const e = el('section', 'bl-section');
  if (opts.title != null) {
    const h = el('h2', 'bl-section-title');
    bind(opts.title, (t) => {
      h.textContent = t;
    });
    e.appendChild(h);
  }
  const group = el('div', 'bl-group');
  insert(group, children);
  e.appendChild(group);
  return e;
}

export function GroupedSectionItem(title, opts = {}) {
  const e = el('div', 'bl-item');
  const text = el('div', 'bl-item-text');
  const t = el('div', 'bl-item-title');
  bind(title, (v) => {
    t.textContent = v;
  });
  text.appendChild(t);
  if (opts.description != null) {
    const d = el('div', 'bl-item-description');
    bind(opts.description, (v) => {
      d.textContent = v;
    });
    text.appendChild(d);
  }
  e.appendChild(text);
  if (opts.trailing != null) {
    const trailing = el('div', 'bl-item-trailing');
    insert(trailing, opts.trailing);
    e.appendChild(trailing);
    // `.wrapControl()`: a press anywhere on the row presses its control.
    if (opts.wrapControl) {
      e.classList.add('bl-item-wraps');
      e.addEventListener('click', (event) => {
        const control = trailing.querySelector('button');
        if (control && !control.contains(event.target)) control.click();
      });
    }
  }
  return e;
}

/** `Toggle(Binding(get:set:))`: a switch; `get` is read where it is drawn. */
export function Toggle(binding, opts = {}) {
  const e = el('button', 'bl-switch');
  e.type = 'button';
  e.setAttribute('role', 'switch');
  e.appendChild(el('span', 'bl-switch-thumb'));
  if (opts.label != null) bind(opts.label, (l) => e.setAttribute('aria-label', l));
  let on = false;
  bind(binding.get, (v) => {
    on = v;
    e.setAttribute('aria-checked', v ? 'true' : 'false');
  });
  e.addEventListener('click', () => binding.set(!on));
  return e;
}

export function Button(title, action, opts = {}) {
  const e = el(
    'button',
    `bl-button bl-button-${opts.size ?? 'md'} bl-button-${opts.style ?? 'solid'}`,
  );
  e.type = 'button';
  bind(title, (t) => {
    e.textContent = t;
  });
  if (action) e.addEventListener('click', () => action());
  return e;
}

/** Mounts a view into `parent`. */
export function mount(view, parent) {
  return root((dispose) => {
    insert(parent, untrack(view));
    return dispose;
  });
}
