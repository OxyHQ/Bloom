// First-paint width check, on a real browser (the owner's Pixel's Chrome over adb, or any Chrome with remote debugging): a page's main column, its tab
// strip and its list are as wide from the first frame they are drawn as they end up, never centred and narrower while the content loads.
//
// It is a steps module for a CDP session that has `send` (a CDP command) and `sleep` (ms); with the jobs' Pixel runner:
//   FP_ORIGIN=http://localhost:4350 FP_PATHS=/,/explore,/watch pixel.sh 412,915,2.625,1 http://localhost:4350/ ui/checks/first-paint-width.mjs out
// For each path it registers a sampler that runs before the page's own scripts, loads the path, and reads the sampled widths: every frame from the
// first one the runtime draws until 2.5 s after the first part is drawn, the width of every list (`.bl-vlist`, `.bl-scroll`), tab strip (`[role=tablist]`) and screen (`.bl-top-toolbar-screen`)
// drawn, each by its identity. A width that differs from the one the element ends with is a frame drawn the wrong size: FAIL.
// FP_OUT (a folder) keeps each path's frames as JSON; FP_RETURN is the address the tab is left on. It reads the page; it presses nothing and changes nothing.
import fs from 'node:fs';
import path from 'node:path';

/** How long the parts are watched after the first one is drawn, and how long a page may take to draw one. */
const WATCH = 2500;
const PATIENCE = 12000;
const SAMPLER = `
(() => {
  const S = (window.__firstPaint = { frames: [] });
  const t0 = performance.now();
  const ids = new WeakMap();
  let next = 0;
  const id = (e) => {
    if (!ids.has(e)) ids.set(e, next++);
    return ids.get(e);
  };
  // Every element of a kind that is drawn, by its identity: a part that appears later (a profile's strip over the tab bar) is another part, not a resize.
  const widths = (selector) =>
    Array.from(document.querySelectorAll(selector), (e) => [id(e), Math.round(e.getBoundingClientRect().width * 10) / 10]).filter(([, w]) => w > 0);
  let drawn = 0;
  const tick = () => {
    const now = performance.now();
    const frame = {
      t: Math.round(now),
      list: widths('.bl-vlist, .bl-scroll'),
      tabs: widths('[role="tablist"]'),
      screen: widths('.bl-top-toolbar-screen'),
    };
    S.frames.push(frame);
    if (!drawn && frame.list.length + frame.tabs.length + frame.screen.length > 0) drawn = now;
    if ((drawn && now - drawn > ${WATCH}) || now - t0 > ${PATIENCE}) S.done = true;
    else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();
`;

/** Each element of a kind drawn at a width other than the one it ends with: its id, its last width and the frames that were not it. */
export function wrongFrames(frames, part) {
  const seen = new Map();
  for (const f of frames)
    for (const [id, w] of f[part]) {
      if (!seen.has(id)) seen.set(id, []);
      seen.get(id).push({ t: f.t, w });
    }
  const out = [];
  for (const [id, drawn] of seen) {
    const last = drawn.at(-1).w;
    out.push({ id, last, wrong: drawn.filter((d) => Math.abs(d.w - last) > 1) });
  }
  return out;
}

export default async ({ send, sleep }) => {
  const origin = process.env.FP_ORIGIN ?? 'http://localhost:4350';
  const paths = (process.env.FP_PATHS ?? '/').split(',');
  const out = process.env.FP_OUT;
  let failed = 0;
  const { result } = await send('Page.addScriptToEvaluateOnNewDocument', { source: SAMPLER });
  const read = (expression) =>
    send('Runtime.evaluate', { expression, returnByValue: true }).then(
      (r) => r.result?.result?.value,
    );
  for (const p of paths) {
    await send('Page.navigate', { url: origin + p });
    await sleep(1000);
    for (
      let waited = 1000;
      waited < PATIENCE + 2000 && !(await read('window.__firstPaint?.done'));
      waited += 500
    )
      await sleep(500);
    const frames = JSON.parse(
      (await read('JSON.stringify(window.__firstPaint?.frames ?? [])')) ?? '[]',
    );
    if (out)
      fs.writeFileSync(
        path.join(out, `${p.replace(/\W+/g, '_') || 'root'}.json`),
        JSON.stringify(frames),
      );
    for (const part of ['screen', 'tabs', 'list'])
      for (const { id, last, wrong } of wrongFrames(frames, part)) {
        if (wrong.length) {
          failed++;
          const first = wrong[0];
          console.log(
            `FAIL ${p} ${part} #${id}: ${wrong.length} frames not ${last} px (first at ${first.t} ms: ${first.w} px)`,
          );
        } else console.log(`ok   ${p} ${part} #${id}: ${last} px from its first frame`);
      }
  }
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: result.identifier });
  // FP_RETURN: the page the tab is left on (a shared phone's tab goes back where the next session looks for it).
  if (process.env.FP_RETURN) await send('Page.navigate', { url: process.env.FP_RETURN });
  if (failed) process.exitCode = 1;
};
