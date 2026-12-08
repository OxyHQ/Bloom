// The live preview's webview: a toolbar (device, scheme, locale, address, inspect, reload, open
// in the browser) over the dev page framed as the device, and the relay between the extension
// and the page's preview bridge (`bloom dev web`'s `dom/dev/preview.ts`, `{ bloomPreview }`
// messages).
const { DEVICES } = require('./preview-model');

const escapeHtml = (text) =>
  String(text).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

/**
 * The page. `origin` is the dev server's (`http://localhost:8081`), the only frame it may show;
 * `nonce` its script's.
 */
function previewHtml({ origin, nonce, cspSource, url }) {
  const devices = Object.entries(DEVICES)
    .map(
      ([id, d]) => `<option value="${id}">${escapeHtml(d.label)} ${d.width}×${d.height}</option>`,
    )
    .join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src ${escapeHtml(origin)} http://localhost:* http://127.0.0.1:*; style-src ${cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body { margin: 0; height: 100vh; display: flex; flex-direction: column; background: var(--vscode-editor-background); color: var(--vscode-foreground); font: 12px var(--vscode-font-family); }
  .bar { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 6px 8px; border-bottom: 1px solid var(--vscode-panel-border); }
  .bar select, .bar input, .bar button { font: inherit; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, transparent); border-radius: 4px; padding: 3px 6px; }
  .bar button { cursor: pointer; background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  .bar button[aria-pressed="true"] { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  .bar input { flex: 1; min-width: 120px; }
  .status { padding: 2px 8px; min-height: 18px; color: var(--vscode-descriptionForeground); }
  .stage { flex: 1; overflow: auto; display: flex; justify-content: center; align-items: flex-start; padding: 16px; }
  .device { flex: none; transform-origin: top center; background: #111; }
  .device.phone { border-radius: 44px; padding: 14px; box-shadow: 0 0 0 2px #333, 0 12px 40px rgba(0,0,0,.35); }
  .device.tablet { border-radius: 28px; padding: 18px; box-shadow: 0 0 0 2px #333, 0 12px 40px rgba(0,0,0,.35); }
  .device.window { border-radius: 10px; padding: 28px 0 0; box-shadow: 0 0 0 1px #444, 0 12px 40px rgba(0,0,0,.35); position: relative; }
  .device.window::before { content: '● ● ●'; position: absolute; top: 6px; left: 12px; color: #777; letter-spacing: 2px; font-size: 10px; }
  .screen { display: block; border: 0; background: #fff; }
  .device.phone .screen { border-radius: 32px; }
  .device.tablet .screen { border-radius: 12px; }
  .device.window .screen { border-radius: 0 0 10px 10px; }
</style>
</head>
<body>
<div class="bar" role="toolbar" aria-label="Preview">
  <select id="device" title="Device">${devices}</select>
  <select id="scheme" title="Colour scheme"><option value="auto">Auto</option><option value="light">Light</option><option value="dark">Dark</option></select>
  <select id="locale" title="Locale"><option value="">Locale</option></select>
  <input id="address" title="Address (Enter to go)" spellcheck="false">
  <button id="follow" aria-pressed="true" title="Show the active file’s screen or view">Follow</button>
  <button id="inspect" aria-pressed="false" title="Inspect (Alt+click a node to open its line)">Inspect</button>
  <button id="reload" title="Reload">Reload</button>
  <button id="browser" title="Open in the browser">Browser</button>
</div>
<div class="status" id="status" aria-live="polite"></div>
<div class="stage" id="stage"><div class="device phone" id="frame"><iframe class="screen" id="screen" title="The app" src="${escapeHtml(url)}"></iframe></div></div>
<script nonce="${nonce}">
(() => {
  const vscode = acquireVsCodeApi();
  const DEVICES = ${JSON.stringify(DEVICES)};
  const origin = ${JSON.stringify(origin)};
  const $ = (id) => document.getElementById(id);
  const screen = $('screen');
  const saved = vscode.getState() || {};
  const settings = { device: saved.device || 'phone', scheme: saved.scheme || 'auto', locale: saved.locale || '', follow: saved.follow !== false };
  const save = () => vscode.setState(settings);
  const toPage = (message) => screen.contentWindow && screen.contentWindow.postMessage({ bloomPreview: message }, origin);
  const status = (text) => { $('status').textContent = text || ''; };

  function layout() {
    const device = DEVICES[settings.device];
    const frame = $('frame');
    frame.className = 'device ' + device.frame;
    screen.style.width = device.width + 'px';
    screen.style.height = device.height + 'px';
    const stage = $('stage');
    const pad = device.frame === 'window' ? 0 : device.frame === 'phone' ? 28 : 36;
    const scale = Math.min(1, (stage.clientWidth - 32) / (device.width + pad), (stage.clientHeight - 32) / (device.height + pad + (device.frame === 'window' ? 28 : 0)));
    frame.style.transform = 'scale(' + Math.max(0.2, scale) + ')';
    frame.style.marginBottom = -((1 - scale) * frame.offsetHeight) + 'px';
  }
  addEventListener('resize', layout);

  const applyAll = () => {
    toPage({ type: 'scheme', scheme: settings.scheme });
    if (settings.locale) toPage({ type: 'locale', locale: settings.locale });
  };
  screen.addEventListener('load', () => toPage({ type: 'hello' }));

  $('device').value = settings.device;
  $('scheme').value = settings.scheme;
  $('follow').setAttribute('aria-pressed', String(settings.follow));
  $('device').onchange = (e) => { settings.device = e.target.value; save(); layout(); };
  $('scheme').onchange = (e) => { settings.scheme = e.target.value; save(); toPage({ type: 'scheme', scheme: settings.scheme }); };
  $('locale').onchange = (e) => { settings.locale = e.target.value; save(); if (settings.locale) toPage({ type: 'locale', locale: settings.locale }); };
  $('follow').onclick = () => { settings.follow = !settings.follow; save(); $('follow').setAttribute('aria-pressed', String(settings.follow)); vscode.postMessage({ type: 'follow', follow: settings.follow }); };
  $('inspect').onclick = () => { const on = $('inspect').getAttribute('aria-pressed') !== 'true'; $('inspect').setAttribute('aria-pressed', String(on)); toPage({ type: 'inspect' }); };
  $('reload').onclick = () => { screen.src = screen.src; };
  $('browser').onclick = () => vscode.postMessage({ type: 'browser', route: $('address').value });
  $('address').onkeydown = (e) => { if (e.key === 'Enter') { toPage({ type: 'unmount' }); screen.src = new URL($('address').value || '/', origin).href; } };

  addEventListener('message', (event) => {
    // From the page (its bridge), relayed to the extension.
    if (event.source === screen.contentWindow) {
      const message = event.data && event.data.bloomPreview;
      if (!message) return;
      if (message.type === 'ready') applyAll();
      if (message.type === 'route') $('address').value = message.route;
      if (message.type === 'mounted') status(message.error ? message.view + ': ' + message.error : 'Showing ' + message.view + ' by itself');
      if (message.type === 'highlighted' && message.count === 0) status('');
      vscode.postMessage(message);
      return;
    }
    // From the extension.
    const message = event.data;
    if (!message || typeof message !== 'object') return;
    switch (message.type) {
      case 'load':
        status('');
        if (screen.src !== message.url) screen.src = message.url;
        else toPage({ type: 'unmount' });
        break;
      case 'locales': {
        const select = $('locale');
        select.innerHTML = '<option value="">Locale</option>' + message.locales.map((l) => '<option>' + l.replace(/[<&>]/g, '') + '</option>').join('');
        select.value = settings.locale;
        break;
      }
      case 'status':
        status(message.text);
        break;
      default:
        // highlight, mount, unmount: the page's.
        toPage(message);
    }
  });
  layout();
  vscode.postMessage({ type: 'follow', follow: settings.follow });
})();
</script>
</body>
</html>`;
}

module.exports = { previewHtml };
