---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
existing: changed
opt-in: 'import Ratings, import PlaceReviews (their views replace the removed nodes and modifiers)'
---

- The language's `RatingBar`, `RatingInput`, `PlaceReviewSummary` and `WriteReviewPrompt` nodes, the `ratingInputSize` token set and
  the `starLabel`, `valueLabel` and `labelWidth` modifiers, which the web never drew (B0960), are gone from the spec: the names are
  BloomUI's `Ratings` and `PlaceReviews` modules' views (`import Ratings`, `import PlaceReviews`), whose arguments replace those
  modifiers.
