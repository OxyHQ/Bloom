---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: '`WebSearchSource(brand: webSearchBrand(of: domain))`'
---

- `WebSearchSource(brand:)` and `webSearchBrand(of: domain)`: a known site's source draws its own mark in its brand colour in place of
  its icon, as the kit's work log did (GitHub, GitLab, X, Reddit, Facebook, Instagram, LinkedIn, TikTok, Spotify, Twitch, Notion,
  Apple, Microsoft, Google, Discord, Slack, Dropbox, Telegram, WhatsApp, Amazon; a domain is the site or one under it). The marks are
  glyphs declared once with their colour (`Icon(.github)`, `.gitlab.brand`…, Remix's); the black ones take the text colour.
