---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'import Ratings, import PlaceReviews'
---

- `RatingBar` and `RatingInput` (BloomUI's `Ratings` module, `import Ratings`) and `PlaceReviewSummary` and `WriteReviewPrompt`
  (BloomUI's `PlaceReviews` module, `import PlaceReviews`), ported from the kit's code. A rating bar is one row of a breakdown (its
  label, a 4 tall accent `Meter` of its scale and its value); the rating input is a review form's star picker (a radio group of 24,
  32 or 40 stars, a hover preview, no half stars and no clearing). The place summary is the top of a building's reviews (the score
  with its title and count, category bars in two columns where they fit, the deposit and recommendation lines); the prompt invites a
  past tenant to write one. One `.bloom` source draws them on the web and Android; their words are catalog keys (`rating.*`,
  `placeReviews.*`) with English defaults, and the numbers are plain functions with their tests.
