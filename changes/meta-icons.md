---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- Bloom's icon set draws Meta's icons (from the Instagram app, used with Meta's permission: `runtime/icons/oxy-meta/NOTICE`)
  wherever they have the glyph, and Material Symbols where they do not: the home, search, heart, reply, repost, save, share
  arrows, chevrons, settings, lock, camera, Clips (Reels) and the rest of the 105 imported drawings, each reduced to one path
  on the 24-unit grid and scaled to the set's live area by `runtime/icons/import_svg.py`. Every name apps write draws as before
  by name; new names draw the family's glyphs Bloom had none for (`.direct`, `.directReels`, `.groupStory`, `.reelsSeries`,
  `.userTag`, `.repostCheck`, …, docs/icons.mdx). Instagram's logos are not in the set, at Meta's request.
- A name's outline and filled form may come from two sources (`reply oxy-meta:commentprism,material:chat_bubble`), and a
  drawing in one form only stands for both; the checker pairs each glyph with its filled form from the set's own table
  (`icons::FILLS`).
