// node --test test/: what the live preview shows for a file (src/preview-model.js) and its page
// (src/preview-html.js).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { mountableViews, previewTarget } = require('../src/preview-model.js');
const { previewHtml } = require('../src/preview-html.js');

const CARD = `/// A card.
public struct Card: View {
  let title: String

  public var body: some View { Text(title) }
}

struct CardPreview: View {
  @State private var count = 0
  @Environment(\\.openURL) private var openURL
  private let prefs = Preferences.shared

  var body: some View {
    let inner: String = "x"
    Card(title: "Preview \\(count)")
  }
}

struct Toggle2: View {
  @Binding var on: Bool
  var body: some View { Text("a") }
}
`;

test('a view with no value to be given can be drawn by itself', () => {
  assert.deepEqual(mountableViews(CARD), ['CardPreview']);
});

test('a route that takes no value shows its screen; another file one of its views', () => {
  const routes = [
    { file: '/p/app/settings.bloom', pattern: '/settings', params: [] },
    { file: '/p/app/p/[id].bloom', pattern: '/p/:id', params: [{ label: 'id', type: 'String' }] },
    {
      file: '/p/app/search.bloom',
      pattern: '/search/:query?',
      params: [{ label: 'query', type: 'String?' }],
    },
  ];
  assert.deepEqual(previewTarget('/p/app/settings.bloom', '', '/p', routes), {
    route: '/settings',
  });
  assert.deepEqual(previewTarget('/p/app/search.bloom', '', '/p', routes), { route: '/search' });
  assert.equal(
    previewTarget(
      '/p/app/p/[id].bloom',
      'struct PScreen: View {\n  let id: String\n}',
      '/p',
      routes,
    ),
    undefined,
  );
  assert.deepEqual(previewTarget('/p/components/cards/Card.bloom', CARD, '/p', routes), {
    module: 'components/cards/Card.bloom',
    view: 'CardPreview',
  });
  assert.equal(previewTarget('/elsewhere/Card.bloom', CARD, '/p', routes), undefined);
});

test('the preview frames only the dev server, and runs only its own script', () => {
  const html = previewHtml({
    origin: 'http://localhost:8081',
    nonce: 'abc',
    cspSource: 'vscode-resource:',
    url: 'http://localhost:8081/',
  });
  assert.match(html, /frame-src http:\/\/localhost:8081 /);
  assert.match(html, /script-src 'nonce-abc'/);
  assert.match(
    html,
    /<iframe class="screen" id="screen" title="The app" src="http:\/\/localhost:8081\/">/,
  );
  assert.equal((html.match(/<script/g) ?? []).length, 1);
});
