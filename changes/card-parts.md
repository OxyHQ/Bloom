---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The web and Android draw a card's parts (they were B0960 and unsupported): `CardHeader { … }`, `CardBody { … }` and `CardFooter { … }` are columns 16 in from the card's sides (the header 16 from its top and 8 above what follows, the body 8 above and below, the footer 8 under what precedes and 16 from the bottom, its actions a row at the trailing end, 8 apart), `CardTitle(text)` is 17 on 22 semibold in the card's ink and `CardDescription(text)` 14 on 20 in the muted ink, each capped by `.lines(n)`: the kit's card, so a page's titled card is `Card { CardHeader { CardTitle(…); CardDescription(…) }; CardBody { … }; CardFooter { … } }`. iOS does not draw them yet.
