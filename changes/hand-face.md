---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `.font(.hand)`: Bloom's handwritten face, Caveat (SIL OFL 1.1, `runtime/assets/fonts/Caveat-Variable.ttf`, its
  `wght` axis 400 to 700), a new token of the spec's `fontFamily` that a view names as it names `.mono`, on a text
  (`Text("now on TV").font(.hand)`) and on a run of one (`Text(Text("Oxy, "), Text("now on TV").font(.hand))`), at
  the size and weight it is set in. B0510 still refuses the display face only. Android ships the face in every app's
  assets (`fonts/Caveat-Variable.ttf`, beside `Caveat-OFL.txt`) and draws `TextFace.hand` in it, a run too (`TextRun(face:)`);
  iOS bundles it (`Caveat-Regular`); a web build declares Caveat (`Caveat-Variable.woff2`) and copies its file only for a
  page whose bundle names `'hand'`, never preloaded.
