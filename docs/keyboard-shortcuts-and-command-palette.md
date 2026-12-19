# Keyboard shortcuts and the command palette (`.keyboardShortcut`, `Command`)

In the Codex-era Gemies app four keys opened dialogs: Cmd/Ctrl+K the command palette, Cmd+/ and Cmd+, the shortcuts and settings. The new Bloom had no modifier for a key and no `Command` on the DOM (the language spec lists `Command`, `CommandItem` and `CommandGroup` for the React path only), so none of them did anything.

## `.keyboardShortcut(key, flags…)`

```swift
Button("Commands") { open = true }.keyboardShortcut("k", .command, .textFields)
Button("Shortcuts") { help = true }.keyboardShortcut("/", .command)
Button("Settings") { settings = true }.keyboardShortcut(",", .command)
```

A key of a physical keyboard that presses the view. It is a universal modifier (interaction): the press is the view's own (`.onPress`, or a button's action).

| Flag | Meaning |
| --- | --- |
| `.command` | Cmd on a Mac, iPhone and iPad; Ctrl everywhere else. On Android, Ctrl or Meta (a keyboard attached to a phone has no Cmd) |
| `.control`, `.option`, `.shift` | Ctrl, Alt, Shift. Modifiers are **held exactly**: `.command` does not fire with Cmd+Shift. A character that needs Shift to type (`?`) carries it |
| `.textFields` | live while a text field has the keys. Without it a key typed in an input, a textarea, an editable region or a select is the field's |
| `.global` | live over a modal too. Without it a shortcut waits while a dialog, a sheet or the palette is open (the page under a modal is `inert`) |
| `.scoped` | live only while the keyboard focus is inside the view that declares it: a panel's own keys (a deck column's `j` and `k` while the focus is in that column). DOM only |

The key is a character (`"k"`, `","`, `"/"`) or a named key: `"escape"`, `"enter"`, `"up"`, `"down"`, `"left"`, `"right"`, `"tab"`, `"space"`, `"home"`, `"end"`, `"pageup"`, `"pagedown"`, `"delete"`, `"backspace"`. At most five flags.

### A chord in the key's text, a sequence, a closure

The key is one chord in the kit's grammar (`src/kbd/chord.ts`, converted to `src/dom/chord.ts`): modifiers joined with `+`, then one key. `"Mod+K"` is `("k", .command)`, `"Shift+?"` is `("?", .shift)`; both spellings may be mixed, and a chord written once as a constant serves the shortcut and its hint. A key is matched by what it types and, where that is not what the key is called (Option on a Mac types `˜` for N, a Cyrillic layout types `т` on the N key), by the physical key.

A **sequence** is chords separated by a space: `.keyboardShortcut("g h")` is the g key, then the h key within a second; the flags go with every step. The keys of a sequence that is not complete are the shortcut's (nothing else hears them); a key that does not continue it starts over as a first key. A shortcut for `g` and another for `g h` is no sequence: the one-key shortcut answers.

A **closure** runs in place of the press, on any view: `.keyboardShortcut("j", .scoped) { focusNext() }`. That is the window-level key hook: the key is heard wherever the focus is (or inside the view, `.scoped`), the view it is declared on is only where it lives and dies (its screen, its panel).

```swift
Button("New post") { compose() }.keyboardShortcut("n")
Text("").keyboardShortcut("g h") { go("/") }
Text("").keyboardShortcut("j", .scoped) { focusNext() }
```

### `Kbd`: the hint

`Kbd("Mod+K")` draws a shortcut's hint on a pill, as the platform writes it (`⌘K` on a Mac, `Ctrl+K` elsewhere); `Kbd("g h")` is a pill for each step with `then` between; a text that is no chord (`Ctrl`, `Page Up`) is drawn as it is; `.size(.sm)` steps the ramp down for a dense row. It reads the same text as `.keyboardShortcut`, so a help dialog lists the shortcuts of the app from the same constants as the shortcuts. DOM only: `Kbd` is not drawn on Android or SwiftUI yet.

**It goes with the view.** A shortcut is registered when its view is built and let go when the view goes away (its screen, a branch, a list row); a `.disabled(…)` view takes none. Nothing is removed by hand.

### The web (`src/dom/shortcuts.ts`, `src/dom/chord.ts`, `src/dom/kbd.ts`)

One `keydown` listener on the document, added with the first shortcut and removed with the last, in the **capture phase** (a Bloom `TextField` stops its keys from bubbling, so a bubble listener never saw a `.textFields` shortcut typed in one). A key no shortcut names costs one pass over the few shortcuts drawn; nothing is read from the layout. The handled key has its default prevented (Cmd+K and Cmd+, are the browser's otherwise); an IME composition and a held key's repeats never fire one. A global shortcut presses a view that is `inert` under a modal, so it dispatches a click event (`element.click()` does nothing on an inert element: measured). The code is `m$keyboardShortcut` in `modifiers.ts`, a function of its own: a page with no shortcut carries none of it.

### Android (`ui/Shortcuts.kt`)

The compiler emits `BloomShortcut(key, command =, control =, option =, shift =, global =, textFields =, enabled =) { press }` beside the view, which registers while the view is composed. A closure is the action in place of the press. A chord written in the key's text (`"Shift+Enter"`, `"Mod+K"`) is split by the compiler into its key and its flags (`Mod`, `Cmd` and `Meta` are `.command`, Ctrl or Meta on Android). `.scoped` is the view's own `Modifier.bloomScopedShortcut(…)`: registered while the view is composed and live only while the focus is inside it (`onFocusChanged`'s `hasFocus`), so a find bar's Enter and Shift+Enter run while its field has the keyboard (with `.textFields`). A key sequence (`"g h"`) is not drawn: it is a problem naming it (`kotlin-compose: … is not supported by this backend yet`), not a shortcut that never fires. (Not run on a device in this change: the Kotlin the compiler writes for a closure has the shape of the one it wrote for a press, held by the golden `keyboard_shortcut.kt`.) The generated `MainActivity` hands every key to `BloomShortcuts.dispatch` before the views see it (`dispatchKeyEvent`). The key is the character the key types with no modifier held, so Ctrl+/ is `/` whatever the layout; one press per key down. In a text field is decided by the input method (`isAcceptingText`). `.global` is accepted and changes nothing: Android has no modal that shields the page from the keys.

## `Command`: the palette

```swift
Command(
  CommandGroup("Go to",
    CommandItem("Settings").icon(.settings).shortcut("⌘,").onPress { goToSettings() },
    CommandItem("New gemie").subtitle("Create one").keywords("add", "new").onPress { create() }),
  CommandItem("Sign out").onPress { signOut() }
).presented($open)
```

The spec already had the three nodes and their modifiers for the React path; the DOM now draws them (`src/dom/command.ts`, rules `/*needs:bl-command*/`).

- **A Dialog with the palette inside** (`dialogSurface`): a layer over the page (the page `inert`), Escape closes it and writes `presented` false, a press on the backdrop closes it, focus goes into the search field and comes back to what had it.
- **A combobox over a listbox.** The field is `role="combobox"` with `aria-controls` and `aria-activedescendant`; the commands are `role="option"` in `role="group"`s. ArrowDown and ArrowUp move (both wrap), Home and End jump, Enter runs the active command, a press runs the one pressed, the pointer moves the active one. A disabled command is shown and skipped.
- **Search.** Each keystroke hides the commands that do not match and the groups left empty (nothing is built again). The default filter is a case-insensitive substring of the label, the subtitle and the keywords; `.filter { item, query in … }` replaces it (the kit's `CommandItem` shape: `id`, `label`, `description`, `keywords`, `shortcut`, `group`), `.query($q)` hands the text to the app, `.placeholder` and `.emptyLabel` change the words. The query and the active command start over each time the palette opens.
- **Running a command closes the palette first** and runs the action in a microtask after, once the page is live again.
- **Assistive technology.** A named modal dialog; a polite status says how many commands match, or that none does.
- `.shortcut("⌘,")` on a command is only the hint drawn at its end (a `kbd`); the key itself is `.keyboardShortcut` on a view.

SwiftUI: `.keyboardShortcut` is B0960 (SwiftUI's own is for a menu's button only); `Command` and `Kbd` are not drawn.

Android: `Command` is **not drawn** (the backend says so: "the `Command` node is not supported by this backend yet"), as `Dialog` is not either; the palette's Kotlin twin needs the dialog host first. `.keyboardShortcut` is.

## What is left

The words the palette says ("Type a command or search…", "No results found.", "Command palette") are English literals in `command.ts`, like the runtime's other words, until the per-language catalog exists (`gaps-vs-codex-era-2026-12.md`, row 7). On the React renderer `.keyboardShortcut` draws nothing (the method exists so a file that uses it does not throw).

## Tests

- `crates/bloomc/scripts/command-palette-chrome.mjs` (Chromium, as a Mac and as a PC, over `crates/native/tests/command-palette`): every row above, the exact modifiers, text fields, a disabled view, global over the palette, the roles and ARIA, the keyboard, search, Escape, the backdrop, focus back, and that a page with neither carries none of the code or rules.
- `crates/native/scripts/command-palette-device.mjs` (an emulator, with `adb shell input keycombination`): the shortcut checks on Android.
- `src/dom/__tests__/{chord,shortcuts,kbd}.test.ts` (jsdom): the chord grammar, matching, formatting, sequences with their timeout, closures, `.scoped`, the hint.
- `crates/native/tests/kotlin_keyboard_shortcut.rs` and `golden-swift/keyboard_shortcut`: what Kotlin and SwiftUI do not draw.
- `crates/native/tests/golden/keyboard_shortcut.{bloom,kt}`: the Kotlin the compiler writes. `crates/lang/tests/dom_shortcut.rs`: what the DOM emits.
