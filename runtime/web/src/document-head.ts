// The document's head, set by the view that is drawn (ADR 0004): `.documentTitle`, `.documentMeta`, `.documentLink`, `.documentLanguage`
// and `.documentStructuredData`.
//
// ```swift
// ProfileScreen()
//   .documentTitle("\(name) (@\(handle)) · Mention")
//   .documentMeta("description", bio)
//   .documentMeta("og:title", name)
//   .documentLink("canonical", "https://mention.earth/@\(handle)")
//   .documentLanguage(profile.language)
//   .documentStructuredData(personJSON)
// ```
//
// - **What a view claims, it holds while it is drawn.** A claim is the view's value for one thing of the head (the title, the
//   `description` meta, the canonical link, the page's language). While the view is drawn the page shows it; when the view goes away (its
//   screen is replaced, its branch ends) the claim is let go and the page shows what it had before: the value of the claim under it, else
//   the head as it was when the first claim was made (the static head `bloom build web` writes from `App(...)`: its title, description,
//   canonical link and language). Nothing is removed by hand, and a page that never claims anything carries none of this.
// - **A covered screen claims nothing.** A stack keeps the screens under the one in front, and a tabs screen its tabs, alive and out of sight
//   (`keepAlive`); what a view in one claims is let go while it is covered and claimed again when it is in front, so the page's head is the
//   front screen's alone: a post pushed over a profile never shows the profile's canonical or description, nor a tab another tab's.
// - **A screen's claim is over the app's around it.** A view outside every screen (the app's layout around its `NavigationStack`) says what
//   every page says unless its screen says otherwise: its claims rank under every screen's, whichever was made first (a stack builds its
//   first screen before the layout's modifiers run). `.documentMeta("robots", "noindex")` on the stack makes every page `noindex` but those
//   whose screen claims its own robots.
// - **The newest claim wins.** Two views that claim the same thing (a screen over another, a panel beside a panel) show the one drawn
//   last; letting it go shows the one under it. A claim of `none` is no claim: the value under it shows.
// - **A value may read state.** A claim that reads something reactive follows it (a profile's name as it loads).
// - **The tags it makes are its own.** A meta or link the static head had is changed and put back; one the head had not is made with
//   `data-bloom-head` and removed when its last claim goes. Open Graph (`og:`, `article:`, `profile:`, `book:`, `music:`, `video:`,
//   `fb:`) is the `property` attribute and every other name the `name` attribute, as the formats say.
// - **Structured data is one script for each claim.** `application/ld+json`, its JSON a string the app made; it is in the page while its
//   view is, and a view may make several (a person and a breadcrumb).
// - **The server's head of the first address is the server's** (ADR 0013). A page served with a document origin (`bloom build web`'s Worker)
//   arrives with the head the server wrote for that address, its tags marked `data-bloom-head="server"`: the title, the description, robots,
//   the canonical, the structured data. The server knows what the app does not (whether the page may be indexed, its canonical), so while the
//   page is at that address a claim of something a server tag says is held, not shown; but a screen's title shows over the server's from
//   the start (the app and the server write it by the same rule, and the title follows the screen in front as the page changes), and the
//   server's shows while no screen says one. When the page goes to another address the server's tags go, the title becomes the newest
//   claim's (else the app's own, `__bloomApp.title`), and the held claims show.
// - **Where there is no document** (a server, a test with none) nothing happens.

import { claimBrowserChrome } from './browser-chrome';
import { bind } from './core';
import { $r, $v, context, onCleanup, type Value } from './reactive';
import { onServerHeadGone, STRUCTURED, serverSays } from './server-head';
import { currentLocale } from './locale';

/** One thing of the head that views claim: how to read it, and how to write it (null is none). */
interface Target {
  get(): string | null;
  set(value: string | null): void;
}

/** What a view says of one thing, as it reads now. */
interface Claim {
  value: string | null | undefined;
  /** Whether it is made in a screen (a stack's or a tab's): a claim of the app around the screens ranks under every screen's. */
  readonly inScreen: boolean;
}

/** A thing of the head with claims on it: what it was before the first claim, and the claims in the order they were made. */
interface Slot {
  readonly name: string;
  readonly target: Target;
  /** What it was before the first claim; the server's value of it is not, once the server's head has gone. */
  original: string | null;
  readonly claims: Claim[];
  /** Whether the server's head said it when it was claimed: what shows once that head has gone. */
  heldByServer: boolean;
}

/** What shows once the server's head has gone (a view's structured data). */
const afterServer = new Set<() => void>();

/** The things with claims on them now, by the head's name for them. */
const slots = new Map<string, Slot>();

/** The newest claim with a value made in a screen (`inScreen`) or by the app around the screens, or none. */
function newest(slot: Slot, inScreen: boolean): string | undefined {
  for (let at = slot.claims.length - 1; at >= 0; at -= 1) {
    const claim = slot.claims[at];
    if (claim?.inScreen === inScreen && claim.value != null) return claim.value;
  }
  return undefined;
}

/** The page shows the newest claim that has a value, else what it had before the first claim. */
function settle(slot: Slot): void {
  if (serverSays(slot.name)) {
    slot.heldByServer = true;
    // The server's head is the page's, but a screen's title is over it: the screen in front says its page's title by the server's own rule,
    // and the title follows it from the first frame. With none, the server's title (what the head had: `original`, read at this address).
    if (slot.name === 'title') slot.target.set(newest(slot, true) ?? slot.original);
    return;
  }
  // The newest screen's claim with a value, else the newest of the app's around the screens, else the head as it was.
  slot.target.set(newest(slot, true) ?? newest(slot, false) ?? slot.original);
}

/**
 * `value` while the screen the view is drawn in is in sight (`screenActive`, which a stack's and a tab's `keepAlive` provide), none while it
 * is covered: a covered screen claims nothing. Outside any screen, `value` as it is.
 */
function whileInSight<T>(value: Value<T | null | undefined>): Value<T | null | undefined> {
  const active = screenActive();
  if (active === undefined) return value;
  return $r(() => ($v(active) === false ? undefined : $v(value)));
}

/** Whether the screen around the view is in sight (a getter), or none outside every screen. */
function screenActive(): Value<boolean | undefined> | undefined {
  return context()?.env?.get('screenActive') as Value<boolean | undefined> | undefined;
}

/** `value` is claimed for `name` until the view around goes away. */
function claim(name: string, target: () => Target, wanted: Value<string | null | undefined>): void {
  if (typeof document === 'undefined') return;
  const value = whileInSight(wanted);
  let slot = slots.get(name);
  if (!slot) {
    const made = target();
    slot = { name, target: made, original: made.get(), claims: [], heldByServer: false };
    slots.set(name, slot);
  }
  const mine = slot;
  const held: Claim = { value: undefined, inScreen: screenActive() !== undefined };
  mine.claims.push(held);
  bind(value, (next) => {
    held.value = next;
    settle(mine);
  });
  onCleanup(() => {
    mine.claims.splice(mine.claims.indexOf(held), 1);
    if (mine.claims.length === 0) slots.delete(name);
    settle(mine);
  });
}

/** `document.title`. */
const title: Target = {
  get: () => document.title,
  set: (value) => {
    document.title = value ?? '';
  },
};

/** The page's language, on the root element. */
const language: Target = {
  get: () => document.documentElement.getAttribute('lang'),
  set: (value) => {
    if (value === null) document.documentElement.removeAttribute('lang');
    else document.documentElement.setAttribute('lang', value);
  },
};

/** An attribute of a tag of the head, found by `selector`; the tag is made when it is not there, and goes when the claims on it do. */
function tag(selector: string, make: () => Element, attribute: string): Target {
  /** The tag this made, if the head had none. */
  let created: Element | null = null;
  const find = () => document.head.querySelector(selector);
  return {
    get: () => find()?.getAttribute(attribute) ?? null,
    set: (value) => {
      if (value === null) {
        // The head as it was: the tag it did not have goes, the one it had loses an attribute it did not have.
        if (created) {
          created.remove();
          created = null;
        } else {
          find()?.removeAttribute(attribute);
        }
        return;
      }
      let element = find();
      if (!element) {
        element = make();
        element.setAttribute('data-bloom-head', '');
        document.head.appendChild(element);
        created = element;
      }
      element.setAttribute(attribute, value);
    },
  };
}

/** `text` as the value of an attribute selector (`[name="…"]`). */
function quoted(text: string): string {
  return text.replace(/["\\]/g, '\\$&');
}

/** Open Graph and its kin are `property`; every other meta is `name`. */
const PROPERTY = /^(og|article|profile|book|music|video|fb):/;

/** `.documentTitle(title)`. */
export function documentTitle(value: Value<string | null | undefined>): void {
  claim('title', () => title, value);
}

/** `.documentLanguage(code)`. */
export function documentLanguage(value: Value<string | null | undefined>): void {
  claim('lang', () => language, value);
}

/** `.documentMeta(name, content)`: `<meta name="name" content>`, or `property` for Open Graph's. */
export function documentMeta(name: string, value: Value<string | null | undefined>): void {
  if (typeof document === 'undefined') return;
  // `theme-color` is the browser's chrome, which Bloom keeps for both schemes (`browser-chrome.ts`): the view's colour is a claim there, over the page's.
  if (name === 'theme-color') {
    const chrome = claimBrowserChrome();
    bind(value, (next) => chrome.set(next ?? null));
    onCleanup(() => chrome.release());
    return;
  }
  const attribute = PROPERTY.test(name) ? 'property' : 'name';
  const selector = `meta[${attribute}="${quoted(name)}"]`;
  claim(
    `meta:${attribute}:${name}`,
    () =>
      tag(
        selector,
        () => {
          const meta = document.createElement('meta');
          meta.setAttribute(attribute, name);
          return meta;
        },
        'content',
      ),
    value,
  );
}

/** `.documentLink(rel, href)`: `<link rel="rel" href>` (`canonical`, `manifest`, `alternate`…). */
export function documentLink(rel: string, value: Value<string | null | undefined>): void {
  if (typeof document === 'undefined') return;
  claim(
    `link:${rel}`,
    () =>
      tag(
        `link[rel="${quoted(rel)}"]`,
        () => {
          const link = document.createElement('link');
          link.setAttribute('rel', rel);
          return link;
        },
        'href',
      ),
    value,
  );
}

/** What `trustedTypes.createPolicy` gives: here only `createScript`. */
type ScriptPolicy = { createScript(text: string): unknown };
let structuredPolicy: ScriptPolicy | null | undefined;

/**
 * `json` as a structured-data script's text. A page that requires Trusted Types (`require-trusted-types-for 'script'`) refuses a plain
 * string as any script's text, data blocks included, so the text goes through the runtime's own policy, `bloom-structured-data`, which
 * passes only what parses as JSON (data, never code). Without Trusted Types, or where the page's policy names no such policy, the string.
 */
function structuredText(json: string): string {
  if (structuredPolicy === undefined) {
    const types = (
      globalThis as {
        trustedTypes?: { createPolicy(name: string, rules: ScriptPolicy): ScriptPolicy };
      }
    ).trustedTypes;
    try {
      structuredPolicy = types
        ? types.createPolicy('bloom-structured-data', {
            createScript: (text: string) => {
              JSON.parse(text);
              return text;
            },
          })
        : null;
    } catch {
      structuredPolicy = null;
    }
  }
  return (structuredPolicy ? structuredPolicy.createScript(json) : json) as string;
}

/** `.documentStructuredData(json)`: a `<script type="application/ld+json">` that is in the head while the view is. */
export function documentStructuredData(json: Value<string | null | undefined>): void {
  if (typeof document === 'undefined') return;
  const value = whileInSight(json);
  const script = document.createElement('script');
  script.type = 'application/ld+json';
  script.setAttribute('data-bloom-head', '');
  let wanted = false;
  let drawn = false;
  // The server's structured data of this address is the page's while it is there; this view's goes in when it has gone.
  const show = () => {
    if (!wanted || drawn || serverSays(STRUCTURED)) return;
    document.head.appendChild(script);
    drawn = true;
  };
  bind(value, (json) => {
    if (json == null) {
      script.remove();
      wanted = false;
      drawn = false;
      return;
    }
    try {
      script.textContent = structuredText(json);
    } catch {
      // Not JSON, or a page whose Trusted Types allow no policy of the runtime's: no structured data rather than a broken page.
      script.remove();
      wanted = false;
      drawn = false;
      return;
    }
    wanted = true;
    show();
  });
  afterServer.add(show);
  onCleanup(() => {
    afterServer.delete(show);
    script.remove();
  });
}

// The server's head of the first address (`server-head.ts`): what it held shows once it has gone.
onServerHeadGone((own) => {
  for (const slot of slots.values()) {
    if (!slot.heldByServer) continue;
    slot.heldByServer = false;
    // The language under the server's is the app's own, never none.
    slot.original =
      slot.name === 'title' ? own : slot.name === 'lang' ? currentLocale() || null : null;
    settle(slot);
  }
  // No view claims the language: the app's is the page's again.
  if (!slots.has('lang') && currentLocale()) language.set(currentLocale());
  for (const show of [...afterServer]) show();
});

/** How many things of the head have claims on them now (a test's view of the registry). */
export function headClaims(): number {
  return slots.size;
}
