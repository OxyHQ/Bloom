/**
 * ChatSplitLayout in a real browser: the pane widths and the compact switch.
 *
 * The panes are laid out by AppShellPanels from the MEASURED container, which
 * jsdom never has (every box is 0 wide, so every pane is "too narrow" and
 * collapses). `ChatScreen.test.tsx` pins what jsdom can see — which panes stay
 * mounted, hidden and inert — and this pins the geometry.
 *
 *   STORYBOOK_URL=http://localhost:6006 CHROME_PATH=… node scripts/verify-chat-split-layout.mjs
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
let puppeteer;
for (const name of ['puppeteer-core', '/home/nate/Oxy/Homiio/node_modules/puppeteer-core']) {
  try {
    puppeteer = require(name);
    break;
  } catch {}
}
if (!puppeteer) throw Error('Install puppeteer-core to run browser checks.');
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome',
  headless: true,
  args: ['--no-sandbox'],
});
const base = process.env.STORYBOOK_URL ?? 'http://localhost:6006';
try {
  for (const [width, compact] of [
    [1400, false],
    [600, true],
    [390, true],
  ]) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewport({ width, height: 900 });
    await page.goto(`${base}/iframe.html?id=blocks-chat-chat-screen--full-screen&viewMode=story`, {
      waitUntil: 'domcontentloaded',
    });
    await page.waitForSelector('[data-testid="split-conversation"]');
    const pane = async (id) => {
      await page.waitForFunction(() =>
        ['split-list', 'split-conversation', 'split-info'].every((name) => {
          const element = document.querySelector(`[data-testid="${name}"]`);
          return (
            element?.getAttribute('aria-hidden') !== 'true' ||
            Math.round(element.getBoundingClientRect().width) === 0
          );
        }),
      );
      return page.$eval(`[data-testid="${id}"]`, (element) => ({
        width: Math.round(element.getBoundingClientRect().width),
        hidden: element.getAttribute('aria-hidden') === 'true',
        inert: element.hasAttribute('inert'),
      }));
    };
    const waitForPane = (id, single = compact) =>
      page.waitForFunction(
        (name, single) => {
          const paneWidth = document
            .querySelector(`[data-testid="${name}"]`)
            ?.getBoundingClientRect().width;
          const host = document.querySelector('[data-testid="split"]').getBoundingClientRect();
          return single ? Math.round(paneWidth) === Math.round(host.width) : paneWidth > 500;
        },
        {},
        id,
        single,
      );
    await waitForPane('split-conversation');
    const host = await page.$eval('[data-testid="split"]', (element) => ({
      width: element.getBoundingClientRect().width,
      height: element.getBoundingClientRect().height,
    }));
    assert(
      host.width >= width - 32 && host.height >= 836,
      `The workspace follows the real shell viewport: ${JSON.stringify(host)}`,
    );
    const list = await pane('split-list');
    const conversation = await pane('split-conversation');
    if (compact) {
      assert.equal(conversation.width, Math.round(host.width));
      assert.deepEqual(list, { width: 0, hidden: true, inert: true });
    } else {
      assert.equal(list.width, 340);
      assert.equal(list.hidden || conversation.hidden, false);
    }

    // The real identity opens the info pane. Desktop keeps the three regions;
    // compact keeps the hidden list and conversation mounted but inert.
    const draft = await page.waitForSelector('[data-testid="split-conversation"] textarea');
    assert.ok(draft);
    await draft.type('Unsent draft');
    await page.click('[data-testid="split-conversation"] [aria-label="Ana Restrepo"]');
    // Sample content while the track edge moves. Endpoint geometry alone misses
    // text reflowing through a sliver and the resulting scroll anchoring jumps.
    await page.waitForFunction(
      (single) => {
        const measure = (name) => {
          const el = document.querySelector(`[data-testid="${name}"]`);
          return el && Math.round(el.getBoundingClientRect().width);
        };
        const track = measure('split-info');
        if (track === null) return false;
        const expected = single ? measure('split') : 380;
        if (measure('split-info-surface-bounds') !== expected)
          throw Error(`Info content must keep its ${expected}px width while opening`);
        if (single && measure('split-conversation-surface-bounds') !== expected)
          throw Error('The retained conversation must keep the full host width');
        return track === expected;
      },
      { polling: 'raf' },
      compact,
    );
    const info = await pane('split-info');
    if (compact) {
      assert.equal(info.width, Math.round(host.width));
      assert.deepEqual(await pane('split-list'), { width: 0, hidden: true, inert: true });
      assert.deepEqual(await pane('split-conversation'), { width: 0, hidden: true, inert: true });
    } else {
      assert.equal(info.width, 380);
      assert.ok((await pane('split-conversation')).width > 320);
      assert.equal(info.hidden, false);
      // Resize through compact with info still selected. The old full-bleed
      // inspector must not occupy an entire desktop row while it contracts.
      await page.setViewport({ width: 600, height: 900 });
      await waitForPane('split-info', true);
      await page.setViewport({ width, height: 900 });
      await page.waitForFunction(
        () => {
          const size = (name) =>
            document.querySelector(`[data-testid="${name}"]`).getBoundingClientRect().width;
          if (size('split') < 1000) return false;
          if (size('split-conversation') < 320 || size('split-info') > 380)
            throw Error('The split must use column widths immediately after a resize');
          return size('split-info') === 380;
        },
        { polling: 'raf' },
      );
      const grip = await page.waitForSelector(
        '[role="separator"][aria-label="Resize the conversation list"]',
      );
      assert.ok(grip, 'the list grip is named');
      await grip.focus();
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(
        () =>
          document.querySelector('[data-testid="split-list"]').getBoundingClientRect().width ===
          356,
      );
      assert.equal((await pane('split-info')).width, 380);
      const box = await grip.boundingBox();
      assert.ok(box);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, { steps: 8 });
      await page.mouse.up();
      await page.waitForFunction(
        () =>
          document.querySelector('[data-testid="split-list"]')?.getBoundingClientRect().width > 376,
      );
      assert.equal((await pane('split-info')).width, 380, 'resizing the list preserves info width');
    }
    await page.click('[data-testid="split-info"] [aria-label="Close"]');
    await waitForPane('split-conversation');
    assert.equal(await draft.evaluate((el) => el.isConnected && el.value), 'Unsent draft');
    if (compact) {
      await page.click('[data-testid="split-conversation"] [aria-label="Back"]');
      await waitForPane('split-list');
      assert.deepEqual(await pane('split-conversation'), { width: 0, hidden: true, inert: true });
      await page.click('[data-testid="split-list"] [aria-label="Teodor Ilić, last seen recently"]');
      await page.waitForSelector('[data-testid="split-conversation"] [aria-label="Teodor Ilić"]');
      await waitForPane('split-conversation');
      assert.deepEqual(await pane('split-list'), { width: 0, hidden: true, inert: true });
    }
    assert.deepEqual(errors, []);
    console.log(
      `ok ${width}px: list ${list.width}, conversation ${conversation.width}, info ${info.width}`,
    );
    await page.close();
  }
} finally {
  await browser.close();
}
