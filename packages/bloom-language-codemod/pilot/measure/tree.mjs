// print the element tree of a region (debug): node tree.mjs ob1280.json x0,y0,x1,y1
import { readFileSync } from 'node:fs';
const d = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const reg = process.argv[3].split(',').map(Number);
const els = d.els;
const inside = (e) =>
  e.x >= reg[0] - 1 && e.y >= reg[1] - 1 && e.x + e.w <= reg[2] + 1 && e.y + e.h <= reg[3] + 1;
const kids = new Map();
for (const e of els) {
  (kids.get(e.p) ?? kids.set(e.p, []).get(e.p)).push(e);
}
const roots = els.filter((e) => inside(e) && !(e.p >= 0 && inside(els[e.p])));
const pr = (e, ind) => {
  const s = e.s;
  console.log(
    `${'  '.repeat(ind)}${e.tag} [${e.x.toFixed(1)},${e.y.toFixed(1)} ${e.w.toFixed(1)}x${e.h.toFixed(1)}] ${s.flexDirection === 'row' ? 'ROW' : ''} ai=${s.alignItems} jc=${s.justifyContent} fg=${s.flexGrow} pad=${s.paddingTop}/${s.paddingRight}/${s.paddingBottom}/${s.paddingLeft} mar=${s.marginTop}/${s.marginRight}/${s.marginBottom}/${s.marginLeft} bg=${s.backgroundColor} ${e.text ? 'T:"' + e.text.slice(0, 30) + '" fs=' + s.fontSize + ' fw=' + s.fontWeight + ' c=' + s.color + ' lh=' + s.lineHeight : ''}`,
  );
  for (const c of kids.get(e.i) ?? []) pr(c, ind + 1);
};
for (const r of roots) pr(r, 0);
