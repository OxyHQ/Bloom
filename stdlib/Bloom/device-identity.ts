// `Device.bloom` on the web (`extern module "./device-identity"`), and in Bun or Node for `bloom test`: what the page runs on, read
// once from the browser's User-Agent Client Hints (`navigator.userAgentData`) where it has them, else from its user agent string.
// The only place Bloom reads either: an app asks `Device.current`.

/** What `navigator.userAgentData` says without asking for more (its low-entropy values). */
export interface AgentHints {
  brands?: ReadonlyArray<{ brand: string; version: string }>;
  platform?: string;
  mobile?: boolean;
}

/** What the page runs on: `OperatingSystem` and `BrowserFamily` raw values. */
export interface DeviceReading {
  os: string;
  osVersion?: string;
  browser: string;
  browserVersion?: string;
}

/** The browser brands Client Hints name, by family: the first one a browser names wins (Edge also names Chromium). */
const BRANDS: ReadonlyArray<[RegExp, string]> = [
  [/^Microsoft Edge$/i, 'edge'],
  [/^Opera( GX)?$/i, 'opera'],
  [/^Samsung Internet$/i, 'samsungInternet'],
  [/^Google Chrome$/i, 'chrome'],
];

/** A user agent's browser, the most specific first (Edge, Opera and Samsung Internet also say Chrome and Safari). */
const AGENTS: ReadonlyArray<[RegExp, string]> = [
  [/\bEdg(?:e|A|iOS)?\/(\d+)/, 'edge'],
  [/\b(?:OPR|OPT|OPiOS)\/(\d+)/, 'opera'],
  [/\bSamsungBrowser\/(\d+)/, 'samsungInternet'],
  [/\b(?:Firefox|FxiOS)\/(\d+)/, 'firefox'],
  [/\bCriOS\/(\d+)/, 'chrome'],
  [/\bChrome\/(\d+)/, 'chrome'],
  [/\bVersion\/(\d+)(?:\.\d+)*(?: Mobile\/\w+)? Safari\//, 'safari'],
];

/** The page's device, read from `agent` (a user agent string), `hints` (Client Hints, when the browser has them) and whether it takes touches. */
export function readDevice(agent: string, hints?: AgentHints, touches = 0): DeviceReading {
  const reading: DeviceReading = { os: osOf(agent, hints, touches), browser: 'other' };
  const version = osVersionOf(agent, reading.os);
  if (version) reading.osVersion = version;
  const brands = (hints?.brands ?? []).filter((b) => !/not.?a.?brand/i.test(b.brand));
  const named = brands
    .map((b) => {
      const family = BRANDS.find(([pattern]) => pattern.test(b.brand))?.[1];
      return family ? { family, version: b.version } : null;
    })
    .find((b) => b !== null);
  if (named) {
    reading.browser = named.family;
    if (/^\d+/.test(named.version)) reading.browserVersion = /^\d+/.exec(named.version)?.[0];
    return reading;
  }
  // Brands that name only Chromium are Chromium's own build: Chrome's family. Any other brand beside it (Brave) is a fork.
  if (brands.length > 0 && brands.every((b) => /^Chromium$/i.test(b.brand))) {
    reading.browser = 'chrome';
    const major = /^\d+/.exec(brands[0]?.version ?? '')?.[0];
    if (major) reading.browserVersion = major;
    return reading;
  }
  if (brands.length > 0) return reading;
  for (const [pattern, family] of AGENTS) {
    const found = pattern.exec(agent);
    if (found) {
      reading.browser = family;
      if (found[1]) reading.browserVersion = found[1];
      break;
    }
  }
  return reading;
}

function osOf(agent: string, hints: AgentHints | undefined, touches: number): string {
  const platform = (hints?.platform ?? '').toLowerCase();
  if (platform === 'android' || /Android/.test(agent)) return 'android';
  if (/iPad/.test(agent)) return 'ipados';
  if (/iPhone|iPod/.test(agent) || platform === 'ios') return 'ios';
  if (platform === 'chrome os' || platform === 'chromeos' || /\bCrOS\b/.test(agent))
    return 'chromeos';
  if (platform === 'macos' || /Macintosh|Mac OS X/.test(agent)) {
    // An iPad that asks for desktop pages says it is a Mac; a Mac takes no touches.
    return touches > 1 ? 'ipados' : 'macos';
  }
  if (platform === 'windows' || /Windows/.test(agent)) return 'windows';
  if (platform === 'linux' || /Linux|X11/.test(agent)) return 'linux';
  return 'other';
}

/** The version the agent still says: Android's and iOS's. macOS and Windows freeze theirs in every browser, so none. */
function osVersionOf(agent: string, os: string): string | undefined {
  if (os === 'android') {
    const found = /Android (\d+(?:\.\d+)?)/.exec(agent)?.[1];
    // A reduced agent says "Android 10; K" whatever the device runs: no version then.
    return found && !/Android 10; K\)/.test(agent) ? found : undefined;
  }
  if (os === 'ios' || os === 'ipados') {
    const found = /(?:iPhone|CPU) OS (\d+)(?:_(\d+))?/.exec(agent);
    if (found) return found[2] ? `${found[1]}.${found[2]}` : found[1];
  }
  return undefined;
}

let known: DeviceReading | undefined;

/** This page's reading, made once. */
function current(): DeviceReading {
  if (known) return known;
  const nav = globalThis.navigator as
    | (Navigator & { userAgentData?: AgentHints; maxTouchPoints?: number })
    | undefined;
  known = readDevice(nav?.userAgent ?? '', nav?.userAgentData, nav?.maxTouchPoints ?? 0);
  return known;
}

export function devicePlatform(): string {
  return 'web';
}

export function deviceOS(): string {
  return current().os;
}

export function deviceOSVersion(): string | undefined {
  return current().osVersion;
}

export function deviceModel(): string | undefined {
  return undefined;
}

/** The web has no name the person gave the device: a browser never says it. */
export function deviceName(): string | undefined {
  return undefined;
}

export function deviceBrowser(): string | undefined {
  return current().browser;
}

export function deviceBrowserVersion(): string | undefined {
  return current().browserVersion;
}
