---
package: '@oxy.so/bloom-language-codemod'
bump: minor
section: Added
---

- Maps `textAlign` (`center`, `left`, `right`) in a Bloom or React Native Text's style to `.textAlign()`, and a Text's `selectable` to `.selectable()`.
- Maps a Bloom Button's `icon` component to its leading glyph, `Button(Icon(X), Text(label))`; with no label it is `.shape('circle')`, the square button Bloom draws. A label set at runtime stays a reason (`button:icon`): Bloom draws the button square when it is nothing.
- Maps NativeWind's safe-area classes: `p-safe`, `pt-safe`, `pb-safe`, `px-safe`, `py-safe`, `pl-safe`, `pr-safe` to `.safeAreaPadding(edge)`, and `pt-safe-offset-N`/`pb-safe-offset-N` to `.safeAreaPadding(edge).padding(edge, token)`. A safe-area padding beside another padding of its side (`p-6 pt-safe`), or one a variant pads (`pt-safe md:pt-0`), is a reason (`padding-overlap`): NativeWind replaces the side, the language adds the two.
- Two paddings of one side from a class and a style (`className="p-4" style={{ padding: 16 }}`) stay a reason, as before.
- The sample app's `TextAndGlyphs.tsx` joins the parity corpus. The safe-area classes are proven by unit tests only: NativeWind's web form writes `env(safe-area-inset-*)` where the language writes the measured insets, and the corpus's native NativeWind draws no `pt-safe` padding under Bloom's Jest mock of the insets.
- A Bloom glyph's side is read from its `width` alone (`<RiGroupFill width={18} />`), as Bloom sizes it (`size ?? width`, drawn square): a `height` beside it never changes it, and a height alone stays a reason (Mention's WhoToFollowTab, BannerSection, MediaGrid).
- A Bloom Loading's `style` that only unsets keys Loading never writes (`style={{ flex: undefined }}`) is no style (Mention's lanes, DraftsList, ScheduledPostsList, LocationDisplay).
- A ScreenScrollView's `contentView` with a static `contentContainerStyle` is the language's `.contentView((v) => …)`, the style's declarations as that view's layout (`ScreenScrollViewBase` styles its content view with it; Mention's 14 screens that write it).
