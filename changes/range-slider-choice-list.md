---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'import RangeSlider, import ChoiceList'
---

- BloomUI's `RangeSlider` (`import RangeSlider`): two values on one track, `RangeSlider(value:min:max:step:keyboardStep:size:title:label:
  lowerLabel:upperLabel:formatValue:onCommit:disabled:)` over a `SliderRange(lower:upper:)`, ported from the kit's slider in `.bloom`:
  the 32 region, a 6 rail (4 small, 8 large) tinted between the thumbs, 20 thumbs (16, 24) whose centres are their values' places and
  never pass each other, placed by the track's flow from the first frame; a drag takes the nearer thumb, snapped to the step, and
  commits on letting go; each thumb is a stop its arrows move.
- BloomUI's `ChoiceList` (`import ChoiceList`): a few choices the app draws, one chosen, `ChoiceList(label:value:options:onValueChange:
  axis:spacing:wraps:disabled:content:)`: one stop (the chosen option), the arrows moving the focus without choosing, Return or Space
  choosing (the chosen one too), Home and End on the web; a listbox to a screen reader.
