# The legacy React runtime (`@oxy.so/bloom`)

> **Status: legacy runtime.** This page is the README the repository used to have. The React Native
> UI kit published as `@oxy.so/bloom` (`src/`, `android/`, `ios/`) and the compiler's `react` target
> are still here, they are still published, and they are the **parity oracle** of the new Bloom (the
> compiled output is compared with these components) and the compatibility path for apps that still
> have a React host (Mention, Gemies RN). They are not Bloom's future: the language, `bloom` and
> BloomUI are. The kit is planned to go when those apps leave the `react` target; the conditions and
> what would be removed are in [the removal plan](./react-library-removal-plan-2026-12.md). The
> repository README is [here](../README.md).

# Bloom

Bloom is Oxy's UI language and toolchain. An app has a `Package.bloom` manifest and declares its screens in `.bloom` files. The web compiler renders those screens to the DOM. The native backends generate Jetpack Compose for Android and SwiftUI for Apple platforms.

## Start an app

From this checkout, install the command once with a Rust toolchain that supports the workspace. Bun bundles and serves the web output.

```sh
cargo install --locked --path packages/bloom-language-compiler/crates/bloomc --bin bloom
bloom new MyApp
cd MyApp
bloom run web
```

Edit `Sources/MyApp/App.bloom`. Run `bloom build web` for static files in `.bloom/dist/web/`. See the [toolchain guide](./bloom-toolchain.mdx) for native builds, package targets and existing app integration.

## Existing React Native applications

The published `@oxy.so/bloom` UI kit supplies the components used by apps that still have a React host. Its install instructions, peer dependencies and provider setup follow.


<table>
<tr>
<td valign="top" width="50%">

### The React Native kit

Components, hooks and design tokens published as `@oxy.so/bloom` through component subpath exports, shipped as `src` for Metro and as compiled CommonJS and ESM for everyone else. Web builds resolve platform forks automatically through export conditions, so a `.web.tsx` fork never reaches a native bundle.

Styling is React Native styles and Bloom's tokens; Bloom needs no NativeWind, react-native-css or Tailwind ([Bloom without NativeWind](./no-nativewind.mdx)). Dynamic geometry and resolved surface fills use the corresponding component APIs. AppShell and Screen own panel layout, scroll viewports and chrome; applications supply content and controlled state rather than a second layout engine.

</td>
<td valign="top" width="50%">

### How it fits the Oxy platform

Bloom is the presentation layer of [**oxy**](https://github.com/OxyHQ/oxy). It knows nothing about identity or the network, so it has no dependency on the Oxy SDK and can be used on its own.

Where an app does use the SDK, the two meet at one seam: register `imageResolver` once at the root, usually `oxyServices.getFileDownloadUrl` from `@oxyhq/core`, and every `Avatar` and image in the tree resolves bare file ids for free.

</td>
</tr>
</table>

## Install the React Native kit

```bash
bun add @oxy.so/bloom
```

<details>
<summary><b>Peer dependencies</b></summary>

<br>

Always required:

| Package | Range |
|---|---|
| `react` | `>=19.0.0` |
| `react-dom` | `>=19.0.0` |
| `react-native` | `>=0.73.0` |
| `react-native-safe-area-context` | `>=5.0.0` |
| `react-native-screens` | `>=3.16.0` |

Required by specific surfaces, and by more of them than you would guess:

| Package | Range | Needed by |
|---|---|---|
| `react-native-reanimated` | `>=3.13.0` | `Dialog`, `BottomSheet`, `toast`, `Loading`, on the web too |
| `react-native-gesture-handler` | `>=2.16.1` | `Dialog`, `BottomSheet`, swipe to dismiss on toasts |
| `react-native-svg` | `>=13.0.0` | icons, `Avatar` in any non-circular shape |
| `react-native-keyboard-controller` | `>=1.11.4` | keyboard aware surfaces |
| `expo`, `expo-blur`, `expo-font`, `expo-haptics`, `expo-image` | see `package.json` | native effects, fonts, haptics and images |
| `expo-clipboard`, `expo-web-browser` | see `package.json` | the native clipboard (`writeClipboardText`) and in-app browser (`openExternal`) |
| `expo-sharing` | see `package.json` | the native file share sheet (`shareFile`) |
| `expo-router` | `>=3.0.0` | the `expo-router` variants of `tabs`, `scroll` and `tab-bar` |
| `@react-native-community/netinfo` | `>=11.1.0` | `connection-status` |

On native, wrap the app root in `GestureHandlerRootView` from `react-native-gesture-handler`, or the bottom sheet pan gestures will not fire.

</details>

## Upgrading to 2.0

Bloom follows the clean cut rule, so there are no `@deprecated` aliases and no old name shims. If a symbol you import was removed, nothing re-exports it and the build fails. **[`docs/migrating-to-2.0.mdx`](./migrating-to-2.0.mdx) is the bridge**: the five removed families and what replaces them, the Remix icon set and its codemod, Inter as the UI face, every changed default, and the Breathe License.

The icon codemod ships with the package:

```bash
node node_modules/@oxy.so/bloom/scripts/migrate-icons-to-remix.mjs <app-root> --dry-run --diff
```

Coming from 18.x, read [`docs/migrating-to-19.mdx`](./migrating-to-19.mdx) for the toast API and layout changes. Coming from 0.x, read [`docs/migrating-to-1.0.mdx`](./migrating-to-1.0.mdx) first. These guides ship inside the package, so the copy under `node_modules/@oxy.so/bloom/docs/` describes the version you installed.

## Set up an existing React host

Mount `BloomProvider` once, at the very top of the app. It composes every piece of app wide Bloom state, theme, haptics, image resolution, scroll restoration and tab bar minimise progress, so none of them can end up at the wrong depth.

```tsx
import { BloomProvider } from '@oxy.so/bloom/provider';

<BloomProvider
  defaultMode="system"
  defaultColorPreset="blue"
  persistKey="app.theme"
  storage={storage}
  imageResolver={(id, variant) => oxyServices.getFileDownloadUrl(id, variant)}
>
  <App />
</BloomProvider>
```

Everything scrollable must sit under it. `useScrollRestoration()` throws outside its provider, so a list rendered beside the root, a right rail or an overlay, crashes that screen.

Outlets are deliberately not included, because where they sit in the tree is a real application decision and a second mount duplicates every surface they render. Mount these yourself, under `BloomProvider`: `ToastOutlet`, the `PortalProvider` and `PortalOutlet` pair from `@oxy.so/bloom/portal`, and `SurfaceHost` (which renders `alert()`, `confirm()`, `prompt()` and everything else on the surface stack).

```tsx
import { Button } from '@oxy.so/bloom/button';
import { toast } from '@oxy.so/bloom/toast';

<Button onPress={() => toast.success('Saved')}>Save</Button>
```

## Theming

<table>
<tr>
<td valign="top" width="50%">

**Four modes**

`light`, `dark`, `system`, and `adaptive`, which follows the iOS and Android dynamic colours when the platform offers them.

```tsx
import { useTheme } from '@oxy.so/bloom/theme';

const theme = useTheme();
// theme.colors.primary, theme.colors.text, theme.isDark
```

`useTheme()` throws outside a provider, so hoist `BloomProvider` above the splash and loading branches, not just above the main tree.

</td>
<td valign="top" width="50%">

**Named colour presets**

`blue`, `orange`, `teal`, `green`, `yellow` and the other names in the public
`APP_COLOR_NAMES` registry. `COLOR_PRESET_REGISTRY` supplies picker metadata and
access gates; `FREE_COLOR_NAMES`, `HANDLE_COLOR_NAMES` and `PREMIUM_COLOR_NAMES`
expose availability groups. See [Theme](./theme.mdx) for defaults,
controlled app identity, persistence and canonical CSS tokens.

Presets use the shared colour engine, with authored accent pairings and token
values where specified, for light and dark. Dynamic seed colours use the same
role-generation and colour-policy pipeline.

</td>
</tr>
</table>

## Compose an application

Use `AppShell.panelLayout` for application regions and `AppShellPanels layout` for an embedded workspace (`scope="local"` inside a page panel). Stable panel IDs preserve screen identity through mode changes, resizing and reordering. Each route declares one `Screen` with its `TopToolbar`, body and optional `bottomBar`; `ScreenScrollView` follows that host’s scroll owner. Native and web share these contracts, with document scrolling and CSS framing specific to web.

Start with [Compose application layouts](./compose-layouts.mdx), then [panel routing](./panel-routing.mdx), [Screen](./screen.mdx) and [scroll restoration](./scroll.mdx). The guide covers fixed main columns, ordered transitions, accessible reordering, viewport access and platform boundaries.

## Components

Bloom publishes each component family through a subpath export. Importing from the subpath rather than the root keeps a bundle to what it actually renders.

Icons go one step further: every glyph is its own subpath, `@oxy.so/bloom/icons/<RiName>`. Metro does not tree-shake, so the flat `@oxy.so/bloom/icons` barrel ships all 551 glyphs to any app that names one — see [icons](./icons.mdx) for the measurement and when to reach for which import. The barrel keeps working unchanged — it stays an exact `exports` key, and an exact key beats a pattern everywhere.

| Group | Exports |
|---|---|
| Providers and theme | `provider`, `theme`, `theme-toggle`, `color-presets`, `preset-vars`, `design-tokens`, `tailwind-preset` (apps still using `className`), `styles`, `appearance`, `hooks` |
| App shell and navigation | `app-shell`, `panel-routing`, `screen`, `top-toolbar`, `bottom-toolbar`, `sidebar`, `rail`, `breadcrumb`, `pagination`, `tabs`, `tab-bar`, `layout`, `content-panel` |
| Overlays | `dialog`, `alert-dialog`, `bottom-sheet`, `popover`, `context-menu`, `dropdown-menu`, `menubar`, `tooltip`, `overlay`, `portal`, `surfaces`, `settings-modal` |
| Actions | `button`, `button-group`, `social-button`, `fab`, `frosted-icon-button`, `pressable-scale`, `subtle-hover`, `engagement-bar` |
| Forms | `text-field`, `textarea`, `phone-input`, `input-otp`, `field`, `input-group`, `label`, `select`, `command`, `checkbox`, `radio`, `switch`, `slider`, `segmented-control`, `search`, `date-picker`, `file-upload`, `auth-card`, `stepper`, `rating`, `wizard` |
| Layout and lists | `grid`, `list`, `scroll`, `settings-list`, `card`, `cover-header`, `accordion`, `aspect-ratio`, `divider`, `item`, `carousel` |
| Data and charts | `table`, `data-table`, `project-board`, `chart-cards`, `stat-cards`, `calendar`, `composition-bar`, `stat-bar`, `activity-heatmap`, `patient-info-card`, `important-alerts-card`, `agent-limits-card`, `ai-profile-card` |
| Music and media | `media-controls`, `media-header`, `media-shelf`, `sortable-media` |
| Housing | `home-search`, `listing-actions`, `listing-editor`, `offering-badge`, `place-reviews`, `property-insights`, `tenancy`, `eviction` |
| Stays and booking | `listing-card`, `listing-details`, `stay-search`, `stay-filters`, `booking`, `category-bar`, `map-marker` |
| AI and agents | `agent-chat`, `ai-chat`, `composer-panel`, `composer-loader`, `voice`, `agent-thinking`, `agent-reply`, `agent-log`, `agent-progress`, `markdown`, `task-list`, `web-search`, `questionnaire` |
| Identity and media | `shapes`, `avatar`, `avatar-group`, `hover-card`, `user-hover-card`, `image-resolver`, `image-aspect-ratio-cache`, `zoomable-image-gallery`, `zoomable-media-gallery`, `media-flight`, `media-inset-border`, `progressive-blur`, `fill` |
| Chat | `chat-list`, `chat-screen`, `chat-composer`, `chat-people`, `chat-indicators`, `message-bubble`, `message-media`, `call-ui` |
| Feedback | `toast`, `notification`, `notification-center`, `announcement`, `admonition`, `loading`, `skeleton`, `error-boundary`, `badge`, `chip`, `kbd`, `code`, `link-preview`, `connection-status`, `connection-dots` |
| Motion and assets | `motion`, `animated-check`, `icon-circle`, `radio-indicator`, `icons`, `typography`, `fonts` |

`tabs`, `scroll`, `tab-bar` and `panel-routing` each ship an `/expo-router` variant for apps on Expo Router.

## Documentation

Component guides live in [`docs/`](../docs), one `.mdx` per family, and **they ship inside the package** at `node_modules/@oxy.so/bloom/docs/`. The copy you read there always describes the version you installed, which matters most for [migrating to 3.0](./migrating-to-3.0.mdx).

Start with [getting started](./getting-started.mdx), [theme](./theme.mdx) and [design tokens](./design-tokens.mdx). Then per surface: [app shell](./app-shell.mdx), [sidebar](./sidebar.mdx), [data table](./data-table.mdx), [chart cards](./chart-cards.mdx), [composer panel](./composer-panel.mdx), [dialog](./dialog.mdx), [bottom sheet](./bottom-sheet.mdx), [toast](./toast.mdx), [alert](./alert.mdx), [dropdown menu](./dropdown-menu.mdx), [select](./select.mdx), [context menu](./context-menu.mdx), [button](./button.mdx), [avatar](./avatar.mdx), [text field](./text-field.mdx), [settings list](./settings-list.mdx), [tab bar](./tab-bar.mdx) and [loading](./loading.mdx).

The theme reference is in [README.theme.md](../README.theme.md).

## Development

```bash
bun install
bun run build        # react-native-builder-bob, then verify the published shape
bun run typescript   # type check
bun run test         # jest
bun run storybook    # component workshop on port 6006
bun run clean        # remove lib/
```

`build` regenerates the platform export map and the theme CSS first, then verifies the package it just produced. If that verification fails, the package is wrong, not the check.

## Contributing

Issues and pull requests are welcome. Please run `bun run typescript` and `bun run test` first. Org wide [contributing notes](https://github.com/OxyHQ/.github/blob/main/CONTRIBUTING.md), the [security policy](https://github.com/OxyHQ/.github/blob/main/SECURITY.md) and the [code of conduct](https://github.com/OxyHQ/.github/blob/main/CODE_OF_CONDUCT.md) live in the organisation profile.

## License

[The Breathe License 1.0](../LICENSE), The Oxy Collective, Inc.
