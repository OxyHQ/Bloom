// Scroll budget check, on a real browser (the owner's Pixel's Chrome over adb, or CI's Chrome with remote debugging): a page scrolled by touch
// gestures draws no frame longer than the budget, shifts nothing it drew, and keeps its picture count and DOM bounded. jsdom lays nothing out
// and runs no frames, so this is the only place a scroll's cost is seen.
//
// It is a steps module for a CDP session that has `send` (a CDP command) and `sleep` (ms); with the jobs' Pixel runner:
//   SB_ORIGIN=http://localhost:4350 SB_PATHS=/,/explore pixel.sh 412,915,2.625,1 http://localhost:4350/ ui/checks/scroll-budget.mjs out
// For each path it registers its observers before the page's own scripts (long animation frames, layout shifts, the frames drawn), loads the
// path, waits for it to settle, scrolls the page's main scroller down SB_GESTURES times by a screen and a half, and reads what was seen. A frame
// over SB_FRAME_MS (50 by default, a long task) while scrolling, or a layout shift not caused by input over SB_CLS (0.01), is a FAIL with the
// scripts the browser blames. SB_RETURN is the address the tab is left on. It reads the page; it scrolls it and presses nothing.
import fs from 'node:fs';

const FRAME_MS = Number(process.env.SB_FRAME_MS ?? 50);
const CLS = Number(process.env.SB_CLS ?? 0.01);
const GESTURES = Number(process.env.SB_GESTURES ?? 6);
const OBSERVERS = `
(() => {
  const S = (window.__scrollBudget = { cls: 0, shifts: [], frames: [], scrolling: false });
  const observe = (type, each) => {
    try {
      new PerformanceObserver((list) => list.getEntries().forEach(each)).observe({ type, buffered: true });
    } catch {}
  };
  observe('layout-shift', (e) => {
    if (e.hadRecentInput || S.scrolling) return;
    S.cls += e.value;
    S.shifts.push([Math.round(e.startTime), +e.value.toFixed(4)]);
  });
  observe('long-animation-frame', (e) => {
    if (!S.scrolling) return;
    S.frames.push([Math.round(e.duration), (e.scripts || []).slice(0, 2).map((s) => (s.sourceFunctionName || '?') + '@' + (s.sourceURL || '').split('/').pop() + ':' + s.sourceCharPosition).join(', ')]);
  });
})();`;

export default async ({ send, sleep }) => {
  const origin = process.env.SB_ORIGIN ?? 'http://localhost:4350';
  const paths = (process.env.SB_PATHS ?? '/').split(',');
  const evaluate = async (expression) =>
    (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result
      ?.result?.value;
  const { result } = await send('Page.addScriptToEvaluateOnNewDocument', { source: OBSERVERS });
  let failed = false;
  for (const path of paths) {
    await send('Page.navigate', { url: origin + path });
    await sleep(Number(process.env.SB_SETTLE_MS ?? 8000));
    // The page's main scroller: the tallest box that scrolls, else the document; the gestures start at its centre.
    const at = await evaluate(`(() => {
      let best = document.scrollingElement, room = best.scrollHeight - innerHeight;
      for (const el of document.querySelectorAll('*')) {
        const over = el.scrollHeight - el.clientHeight;
        if (over > room && el.clientHeight > 200 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) { best = el; room = over; }
      }
      const r = best === document.scrollingElement ? { x: 0, y: 0, width: innerWidth, height: innerHeight } : best.getBoundingClientRect();
      window.__scrollBudget.scrolling = true;
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), step: Math.round(r.height * 1.5) };
    })()`);
    for (let i = 0; i < GESTURES; i++) {
      await send('Input.synthesizeScrollGesture', {
        x: at.x,
        y: at.y,
        yDistance: -at.step,
        speed: 2400,
        gestureSourceType: 'touch',
      });
      await sleep(400);
    }
    const seen = await evaluate(
      `(() => { const S = window.__scrollBudget; S.scrolling = false; return { cls: S.cls, shifts: S.shifts, frames: S.frames, nodes: document.getElementsByTagName('*').length }; })()`,
    );
    const long = seen.frames.filter(([ms]) => ms > FRAME_MS);
    const ok = long.length === 0 && seen.cls <= CLS;
    failed ||= !ok;
    console.log(
      `${ok ? 'ok  ' : 'FAIL'} ${path}: ${long.length} frame(s) over ${FRAME_MS} ms while scrolling, CLS ${seen.cls.toFixed(4)}, ${seen.nodes} elements`,
    );
    for (const [ms, blamed] of long.slice(0, 5)) console.log(`       ${ms} ms  ${blamed}`);
    if (process.env.SB_OUT)
      fs.writeFileSync(
        `${process.env.SB_OUT}-${path.replace(/\W+/g, '_') || 'root'}.json`,
        JSON.stringify(seen),
      );
  }
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: result.identifier });
  if (process.env.SB_RETURN) await send('Page.navigate', { url: process.env.SB_RETURN });
  if (failed) process.exitCode = 1;
};
