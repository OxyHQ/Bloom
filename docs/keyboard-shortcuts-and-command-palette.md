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

The key is a character (`"k"`, `","`, `"/"`) or a named key: `"escape"`, `"enter"`, `"up"`, `"down"`, `"left"`, `"right"`, `"tab"`, `"space"`, `"home"`, `"end"`, `"pageup"`, `"pagedown"`, `"delete"`, `"backspace"`. At most five flags.

**It goes with the view.** A shortcut is registered when its view is built and let go when the view goes away (its screen, a branch, a list row); a `.disabled(…)` view takes none. Nothing is removed by hand.

### The web (`src/dom/shortcuts.ts`)

One `keydown` listener on the document, added with the first shortcut and removed with the last, in the **capture phase** (a Bloom `TextField` stops its keys from bubbling, so a bubble listener never saw a `.textFields` shortcut typed in one). A key no shortcut names costs one pass over the few shortcuts drawn; nothing is read from the layout. The handled key has its default prevented (Cmd+K and Cmd+, are the browser's otherwise); an IME composition and a held key's repeats never fire one. A global shortcut presses a view that is `inert` under a modal, so it dispatches a click event (`element.click()` does nothing on an inert element: measured). The code is `m$keyboardShortcut` in `modifiers.ts`, a function of its own: a page with no shortcut carries none of it.

### Android (`ui/Shortcuts.kt`)

The compiler emits `BloomShortcut(key, command =, control =, option =, shift =, global =, textFields =, enabled =) { press }` beside the view, which registers while the view is composed. The generated `MainActivity` hands every key to `BloomShortcuts.dispatch` before the views see it (`dispatchKeyEvent`). The key is the character the key types with no modifier held, so Ctrl+/ is `/` whatever the layout; one press per key down. In a text field is decided by the input method (`isAcceptingText`). `.global` is accepted and changes nothing: Android has no modal that shields the page from the keys.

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

Android: `Command` is **not drawn** (the backend says so: "the `Command` node is not supported by this backend yet"), as `Dialog` is not either; the palette's Kotlin twin needs the dialog host first. `.keyboardShortcut` is.

## What is left

The words the palette says ("Type a command or search…", "No results found.", "Command palette") are English literals in `command.ts`, like the runtime's other words, until the per-language catalog exists (`gaps-vs-codex-era-2026-12.md`, row 7). On the React renderer `.keyboardShortcut` draws nothing (the method exists so a file that uses it does not throw).

## Tests

- `crates/bloomc/scripts/command-palette-chrome.mjs` (Chromium, as a Mac and as a PC, over `crates/native/tests/command-palette`): every row above, the exact modifiers, text fields, a disabled view, global over the palette, the roles and ARIA, the keyboard, search, Escape, the backdrop, focus back, and that a page with neither carries none of the code or rules.
- `crates/native/scripts/command-palette-device.mjs` (an emulator, with `adb shell input keycombination`): the shortcut checks on Android.
- `crates/native/tests/golden/keyboard_shortcut.{bloom,kt}`: the Kotlin the compiler writes. `crates/lang/tests/dom_shortcut.rs`: what the DOM emits.
