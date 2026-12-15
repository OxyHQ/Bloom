---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- The document origin's `interfaceLang` (`{ document, head, body, noscript, lang, interfaceLang }`): the language the reader asked the
  page's interface for, an explicit choice such as `?hl=es`, which is not the content's `lang`. The Worker marks it on the root
  (`data-bloom-ui-lang`); the page's head asks for that language's strings first (before the last choice and the device's), and the
  runtime starts with it as `Locale.current`, so the first frame is drawn in it, dates and numbers included. `Browser.interfaceLanguage`
  reads it. A page whose origin names none starts as before.
