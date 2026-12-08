// bun gtitle.mjs : a press on the conversation's title (the portrait and the name) opens the gemie's page; the menu's pinned tiles and rows open the chat
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const b = await chromium.launch({ executablePath: exe });
const fails = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : '  ' + detail}`);
  if (!ok) fails.push(name);
};
const DETAIL = /^\/@[^/]+\/details$/;
const CHAT = /^\/(@[^/]+|c\/[^/]+)$/;
const path = (p) => new URL(p.url()).pathname;
const open = async (w, route, touch = false) => {
  const ctx = await b.newContext({
    viewport: { width: w, height: w < 600 ? 844 : 800 },
    colorScheme: 'dark',
    hasTouch: touch,
    isMobile: touch,
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)));
  await p.addInitScript(() =>
    localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'),
  );
  await p.goto('http://localhost:4317' + route);
  await p.waitForTimeout(2500);
  return { p, ctx };
};
const titleBox = (p) =>
  p.evaluate(() => {
    const bar = [...document.querySelectorAll('.bl-chat-pane .bl-top-toolbar')].find(
      (t) => !t.hasAttribute('data-empty') && t.getBoundingClientRect().height > 0,
    );
    const t = bar?.querySelector('.bl-top-toolbar-title');
    if (!t) return null;
    const r = t.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + Math.min(30, r.height / 2));
    return {
      x: r.x + r.width / 2,
      y: r.y + Math.min(30, r.height / 2),
      action: t.classList.contains('bl-top-toolbar-title-action'),
      role: t.getAttribute('role'),
      tabindex: t.getAttribute('tabindex'),
      reaches: !!hit && t.contains(hit),
    };
  });
for (const [w, touch] of [
  [1280, false],
  [390, true],
]) {
  for (const route of ['/@pepe', '/@mira']) {
    const { p, ctx } = await open(w, route, touch);
    const tag = `${w}${touch ? ' touch' : ''} ${route}`;
    const t = await titleBox(p);
    if (!t) {
      check(`${tag}: a title is drawn`, false, 'none');
      await ctx.close();
      continue;
    }
    check(
      `${tag}: the title is a button and the press reaches it`,
      t.action && t.role === 'button' && t.tabindex === '0' && t.reaches,
      JSON.stringify(t),
    );
    const before = path(p);
    if (touch) await p.touchscreen.tap(t.x, t.y);
    else await p.mouse.click(t.x, t.y);
    await p.waitForTimeout(1500);
    const after = path(p);
    check(`${tag}: it opens the gemie's page (${before} -> ${after})`, DETAIL.test(after), after);
    const text = await p.evaluate(() => document.body.innerText.slice(0, 600));
    check(
      `${tag}: the page shows the gemie`,
      /Pepe|Mira|Muse|Luna|Alia/.test(text),
      text.slice(0, 120).replace(/\n/g, ' | '),
    );
    await p.screenshot({ path: `/tmp/gshots/wa4/title-${route.replace(/\W/g, '')}-${w}.png` });
    // reload on the detail: the same page
    await p.reload();
    await p.waitForTimeout(4500);
    // back and forward walk the two addresses
    await p.goBack();
    await p.waitForTimeout(900);
    const back = path(p);
    await p.goForward();
    await p.waitForTimeout(900);
    check(
      `${tag}: back returns to the chat and forward to the page (${back} / ${path(p)})`,
      CHAT.test(back) && DETAIL.test(path(p)),
      `${back} / ${path(p)}`,
    );
    const pane = await p.evaluate(
      () => (document.querySelector('.bl-chat-pane') ?? document.body).innerText,
    );
    check(
      `${tag}: a cold load of the page draws the gemie, not an error`,
      DETAIL.test(path(p)) && !/could not be loaded|not here/i.test(pane) && /@[a-z]+/.test(pane),
      `${path(p)} ${pane.slice(0, 80).replace(/\n/g, ' ')}`,
    );
    if (/could not be loaded/i.test(pane))
      console.log(
        `note ${tag}: a cold load of the page shows "${pane.slice(0, 40).replace(/\n/g, ' ')}..." (the app's catalogue is not loaded by a link in the preview)`,
      );
    await ctx.close();
  }
}
{
  // the menu's tiles and rows open the chat
  const { p, ctx } = await open(1280, '/@pepe');
  await p.getByText('Mira', { exact: true }).first().click();
  await p.waitForTimeout(1200);
  check(
    `1280: a pinned tile opens that gemie's chat (${path(p)})`,
    CHAT.test(path(p)) && !DETAIL.test(path(p)),
    path(p),
  );
  await p.getByText('Luna', { exact: true }).nth(1).click();
  await p.waitForTimeout(1200);
  check(
    `1280: a row of Your Gemies opens that gemie's chat (${path(p)})`,
    CHAT.test(path(p)) && !DETAIL.test(path(p)),
    path(p),
  );
  await ctx.close();
}
await b.close();
if (fails.length) {
  console.log(`${fails.length} failed`);
  process.exit(1);
}
console.log('title action: all good');
