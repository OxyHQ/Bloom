---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer draws `Dialog` (`.presented($open)`) as Bloom's web Dialog draws its centred
  card. This was B0960, the last one in Mention batch 1's DeckAddPanel.
  - **The layer:** it is added to the end of the body, or, in a React app, to Bloom's portal root.
    It takes a rank in Bloom's overlay registry, so it paints above every surface opened before
    it, a React one included, and under every one opened after; a React surface above it holds
    Escape and Tab. The page under it is frosted and dimmed; the panel is Bloom's floating
    material, with its edge and shadow.
  - **The header:** the close button in its glass group, and a large title in Bloom's display
    face that collapses into the bar as the body scrolls, over the bar's scroll-edge scrim.
  - **The overlay stack** (`overlay.ts`, after Bloom's `modal-keyboard.ts`):
    - the page is inert and `aria-hidden`, then restored exactly;
    - the body's overflow is hidden, with the scrollbar's width kept, and the page's scroll
      offset is never written;
    - Escape is claimed by the top layer, and never taken during an IME composition;
    - Tab wraps inside the panel, and focus goes back to the opener.
  - **Dismissal:** Escape, the close button and a press on the backdrop (a button named "Dismiss
    <name>"; `.dismissOnBackdrop(false)` disables it) write the binding false. `.onDismissed`
    runs after the exit. A view that goes away with its dialog open closes the layer without it.
  - **Drawn modifiers:** `.header`, `.label`, `.frame`, `.padding`, `.dismissOnBackdrop` and
    `.onDismissed`. Its other modifiers stay B0960; `.title` on a dialog throws, naming
    `.header`.
  - **Its stylesheet** goes only to a page that draws a dialog (`needs:bl-dialog`).
    `bloom build web --renderer dom` declares and ships Bloom's display face only where the
    page's stylesheet names it.
- `bench/noreact`: a bench screen for the dialog, `AddPanel`, and `verify-dialog.mjs`, its Chrome
  gate. `parity.mjs` no longer counts a control that is hidden or has no box, nor a text that is
  `visibility: hidden`. It does count the text of a page that is inert behind a modal.
