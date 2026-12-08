---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- A `BottomSheet().glassTransition(.matchedGeometry)` unfolds from its control as Bloom's outlined presentation drew it:
  one progress over 280 ms opening and 220 ms closing (`cubic-bezier(0.2, 0, 0, 1)`) moves the panel from the control's
  centre, grows its material from the control's capsule to the panel's corners over the control's fill, scales and fades
  the content in late, and draws above it the control's own face (gone by 5.5 %) and Alia's light, held at the frame it
  showed, along the growing outline; the backdrop follows the progress and the control's light resumes from that frame.
