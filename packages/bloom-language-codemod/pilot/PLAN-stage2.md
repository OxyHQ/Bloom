# Stage 2: TSX to `.bloom`, and the logic that goes with the look

Stage 1 (the codemod) rewrites the look of a `.tsx` in place: `className` and `style` become Bloom chains, the
file stays TypeScript, its hooks and logic are untouched, and the parity gate (`web-parity/`) proves the page
draws what it drew. Stage 2 (`bloom migrate`) turns the whole file into a `.bloom` module. This is what it does
to Mention's frontend today, measured over the stage-1 output of the whole app (355 `.tsx`, 56 000 lines):

| Outcome | Files | Lines | Share |
| --- | ---: | ---: | ---: |
| migrated | 134 | 7 848 | 14.0% |
| needs review | 27 | 6 890 | 12.3% |
| refused | 98 | 41 251 | 73.7% |

(`bloom migrate --report .`, then `node scripts/stage2-causes.mjs report.txt <app>`.)

## Why it refuses, by the lines each reason holds

Each refused file is put under the first reason `bloom migrate` gives (the one that stops it).

| First reason | Files | Lines | Share of refused lines | What it is |
| --- | ---: | ---: | ---: | --- |
| `type:other` | 7 | 7 908 | 19.2% | a computed type (`Parameters<typeof m.ReportModal>`, `Pick`/`Omit`, mapped types) |
| `bloomc:B0201` | 13 | 3 692 | 9.0% | a type that does not match: a union of object types, `Float?` in arithmetic |
| `bloomc:B0501` | 12 | 2 981 | 7.2% | a modifier the language no longer has (`.header(`): the toolbar rename, not logic |
| `view:statement` | 3 | 2 684 | 6.5% | a statement in a view body |
| `type:extends` | 2 | 2 531 | 6.1% | `interface X extends Y` |
| `bloomc:B0204` | 3 | 2 075 | 5.0% | a type the language does not know (`CameraView`) |
| `bloomc:B0205` | 5 | 1 767 | 4.3% | a field of a union that not every case has |
| `view:untyped-props` | 1 | 1 261 | 3.1% | props with no type |
| `bloomc:B0801` | 4 | 1 200 | 2.9% | no module `TanStackQuery` (the data layer has no binding) |
| `react:createContext` | 1 | 1 148 | 2.8% | React context |
| `codemod:unparsable` | 3 | 1 094 | 2.7% | a view with `var` members |
| `operator:typeof` | 1 | 1 033 | 2.5% | `typeof x === "object"` |
| `react:useEffect` | 2 | 935 | 2.3% | an effect |
| `statement:throw` | 1 | 909 | 2.2% | `throw` outside a closure |
| `route:wrapped-screen` | 1 | 849 | 2.1% | a `screen()` inside the route's own wrapper |
| the rest (26 reasons) | 35 | 7 655 | 18.6% | spread and `...rest` props, `forwardRef`, `useContext`, `lazy`, classes, `new`, `??=`, platform forks |

The pilot's headline figure (71.7% of lines) is the same shape: logic and types, not appearance.

## What the plan is

1. **Take the look out of the way first (done by stage 1).** A file whose appearance is already Bloom chains has
   nothing visual left to refuse. What stage 2 refuses is TypeScript the language does not have.
2. **Fix what is the toolchain's, not the app's, in this order (lines freed):**
   - `B0501`/`B0202` (7.2%): the toolbar rename. `bloom-language-codemod vocabulary <dir> --write` already moves
     an app's own sources to the new names; run it before `bloom migrate`.
   - `type:other`, `type:extends`, `B0201`, `B0204`, `B0205`, `view:untyped-props` (46.7%): types. The
     language needs (a) `extends`/intersection as struct composition, (b) the handful of utility types the app
     uses (`Pick`, `Omit`, `Parameters`, `Required`) as built-ins or a generated binding, (c) bindings for
     the SDK types (`bloom bind` over the package, `CameraView`, `TanStackQuery`). One compiler change each; each
     frees a measurable block of lines.
   - `view:statement`, `statement:throw`, `operator:typeof`, `??=`, `new` (about 12%): statements in a view body
     and operators. Small compiler additions or a mechanical rewrite in the migrator (`??=` is `x = x ?? y`).
   - `react:*` (6.8% in the rows above: `createContext`, `useEffect`, `forwardRef`; more in the tail): see below.
3. **Order of files:** migrate the "needs review" files and the smallest refused ones first (a file with one
   blocking reason), then re-run the report. A reason that blocks one file alone (the `files with it alone`
   column of the report) is the cheapest line count to free.
4. **Never rewrite by hand.** A refusal is a gap of the migrator or the language, written as a `bloom migrate`
   rule with a test. The gate stays the arbiter: a file leaves stage 1 only when the converted build measures
   at 100% against the original in every state.

## Porting the logic (hooks) without touching the look

The look is a `Group(...)` or `Embed(...)` chain from stage 1; the logic is `useState`, `useEffect`, queries and
navigation around it. Proposal, in three steps, each verified by the same gate:

1. **Split, do not rewrite.** For a component that mixes both, a mechanical split produces two files from the one
   `.tsx`: a *view* (`Post.bloom`: props in, chain out, exactly the JSX the codemod wrote, with the hook results as
   typed props) and a *container* that stays TypeScript (`usePost.tsx`: every hook and handler, returning those
   props). The view is the part the language compiles for the web, Android and iOS; the container is the app's
   logic, which migrates later hook by hook. The split moves lines, it does not change them: each prop of the view
   is a value the JSX already read (`{t('x')}`, `{post.author}`, `onPress={...}`), found by the syntax tree.
2. **Give the hooks a Bloom home one family at a time**, by how often the app uses them: `useTranslation` and the
   theme (already bindings), router (`useRouter`, `Link`: `lib/navigation/router`), the data layer
   (`@tanstack/react-query` as the `TanStackQuery` binding the migrator already asks for), then `useState` and
   `useEffect` as Bloom's own `@state`/`.onAppear` where the migrator already accepts them (`react:useEffect`
   holds only 2.3% of refused lines today).
3. **Gate each step.** A split that renders the same is proved by `bloom parity` on the pages that render the
   component, before and after, with the same recorded network. A step that cannot be proved stays as it was.

The result is a view layer that is Bloom for all three targets, the original's code beside it, and no line
re-written from how a page looks.
