# Blujay's documentation site

The website of the Blujay engine's documentation, built with [Astro](https://astro.build) and
[Starlight](https://starlight.astro.build), with React and TypeScript for the components a page needs.

**The engine's `docs/` folder is the source of truth.** Every page here is generated from it: the hand-written pages
are copied from the engine's `docs/**/*.md`, and the API reference is generated from the doc comments in its public
headers. Never edit a page in this site; edit the engine's docs or its doc comments, and the site follows.

## Use it

Node 22.18 or newer (the scripts are TypeScript that Node runs as it is), npm, git, CMake and
[Doxygen](https://www.doxygen.nl) on `PATH`.

```sh
npm install         # the packages, Mermaid's headless browser (into node_modules) and the pre-commit hook
npm run reference   # once, and whenever the headers change: the API reference and the index the sync reads
npm run dev         # syncs the pages, then serves the site at http://localhost:4321
npm run build       # the reference, the sync, the site in dist/ with its search index, and the link check
npm run preview     # serves the built dist/
npm run check       # format, lint, spelling, types, tests, build and link check: what a commit needs
```

| Script | What it does |
| --- | --- |
| `npm run reference` | Runs Doxygen and writes the API reference, the coverage page and `.cache/site-index.json`. |
| `npm run sync` | Copies the engine's docs pages and images into `src/content/docs/`, with what the index adds. |
| `npm run dev` | Syncs, then runs Astro's dev server, which re-syncs whenever a file in the engine's `docs/` changes. |
| `npm run build` | The reference, the sync, the site in `dist/` with its Pagefind search, then the link check. |
| `npm run check-links` | Checks that every `<a href>` between the built pages, and its `#anchor`, resolves. |
| `npm run spelling` | Checks the site's own files for British spellings. |
| `npm run lint` / `format` | Biome's format and lint check, or its fixes written. |
| `npm run typecheck` | TypeScript, strict, and every export's type written out. |
| `npm test` | The tests, on Node's own runner. |
| `npm run check:fast` / `check` | Lint, spelling, types and tests; `check` adds the build and link check. |

`npm run check` builds from the real engine, so it needs the engine's repository and Doxygen; the pre-commit hook runs
only `check:fast`, so run `check` yourself before a commit. The tests cover the scripts' logic; the components, the
diagram viewer's wiring, the screenshots and the dev server's re-sync are checked only by the types and the build.

The sidebar is read from the content folder when the config loads, so after `npm run reference` while the dev server
runs, restart it to see the reference in the sidebar.

## Settings

| Variable | Default | What it is |
| --- | --- | --- |
| `BLUJAY_ENGINE` | `../BlujayEngine` | The engine's repository, relative to this folder or absolute. |
| `BLUJAY_SOURCE_URL` | unset | A source browser's base URL for links into the engine's code (below). |
| `BLUJAY_EDIT_URL` | unset | An editor's base URL for the engine's files, for each page's "Edit page" link (below). |

- `BLUJAY_SOURCE_URL` is a GitHub blob URL or the like (`https://github.com/<owner>/<repo>/blob/main`). Links into
  the engine's code go there, with `#L12` line anchors kept. Unset, they become the path as code text, so nothing
  links to a page that isn't there.
- `BLUJAY_EDIT_URL` is an edit URL (`https://github.com/<owner>/<repo>/edit/main`). Set, each page has an "Edit page"
  link to its source: a page its file under `docs/`, a reference page its header.

## The layout

- **The sidebar** (`scripts/sidebar.ts`): Home, Learn, the modules grouped by domain, then the whole engine's
  Reference (its overview and the coverage page). The domains and each module's id and title are one table,
  `scripts/lib/domains.ts`; a module the table doesn't name goes under "Other", and the reference and the build warn.
  Each module is a collapsible branch in a fixed order: Overview, Tutorials, Concepts, Guides, Internals,
  Troubleshooting, Reference, then its submodules. A module's reference pages show in the sidebar only on that
  module's pages (`src/routeData.ts`), so a page doesn't carry a link to every reference page.
- **The page banner** (`src/components/PageTitle.astro`, `PageBanner.tsx`, `src/breadcrumbs.ts`): breadcrumbs that
  follow the tree, the title, a one-line summary (the page's `description`, or its first sentence) and the status
  (Experimental, Beta or Stable) from the page's front matter, or its module's on reference pages.
- **A module's page**: the engine's `index.md`, then "Using the module" (the CMake a game on an installed engine
  writes, with the module's imported target from its `CMakeLists.txt`) and "Classes" (from the reference). A module
  the engine's docs have no page for gets a generated one with the same sections and its namespace's doc comment.
- **The home page**: `docs/README.md`'s opening, then tiles for each kind of reader, then the modules as cards by
  domain, then the README's other sections. Its "The modules" section is left out, since the cards list every
  module. A "Coming from Unreal or Unity" tile appears when the engine's docs have a page whose name says so.
- **The logo** (`scripts/sync/logo.ts`): the sync copies the engine's app icon (`Editor/resources/AppIcon.ico` and
  `AppIcon.png`) into git-ignored places: `public/favicon.ico`, `public/favicon.png`, a 180 px
  `public/apple-touch-icon.png` drawn from the PNG, and `src/assets/logo.png` for the header, where it sits beside the
  title (its wordmark is too small to read at the header's height). The home page's banner shows it larger. A missing
  icon is a warning, and the site builds without it.
- **Freshness**: each page's "Last updated" from the engine's git, an "Edit page" link with `BLUJAY_EDIT_URL`, and the
  engine commit the site was built from in the footer.

## Addresses never move

A page's address mirrors the tree: `/modules/<id>/` for a module, `/modules/<id>/guides/<page>/` for its pages,
`/modules/<id>/reference/classes/<class>/` for its reference. A module's id is fixed in `scripts/lib/domains.ts`
(or by its docs folder in the engine), and a page's by its file name in the engine's `docs/`. An address, once
published, never moves: a page that must move gets a redirect from its old address in `astro.config.ts`'s
`redirects`, in the same change.

## How the pages are made

`scripts/sync.ts` copies `docs/**/*.md` and their images into `src/content/docs/` (git-ignored), through
`scripts/sync/page.ts`:

- `docs/README.md` becomes the home page and each folder's `README.md` its folder's index.
- A page without front matter gets its title from its first `#` heading, and every page's first heading goes, since
  the banner shows the title; a page without a `description` gets its first sentence as one.
- Links to `.md` pages become the site's routes, relative so the site works under any base path, with their anchors.
  Links into the engine's code follow `BLUJAY_SOURCE_URL`.
- A page's first mention of a documented class, function or macro in inline code links its reference entry:
  qualified names always, short names only when one declaration has them (a class member's or an enum value's name
  counts), never in a heading or a code block.
  The link carries the entry's signature, brief and module from the reference's index, and `src/api-cards.ts` shows
  them in a hover card (on hover or keyboard focus, after a short delay; never on a touch screen without hover).
- Each ```` ```mermaid ```` block is drawn as a diagram (below).
- A code block whose first line is a comment naming its file (`// Inventory/InventoryLog.h: ...`, a word of path
  characters with a slash or a lowercase extension, then a colon) gets that file as its tab
  (`scripts/sync/code-titles.ts`), and keeps the rest of the comment as its first line.
- A run of two or more h2 sections numbered 1, 2, 3 in order (`## 1. Declare the logger`) becomes a list of steps
  (`scripts/sync/steps.ts`): each a numbered circle joined to the next by a line, its content under its heading. The
  heading keeps its number, hidden beside the circle, so its anchor and "On this page" don't change.
- These transforms skip fenced code as CommonMark reads it (`scripts/lib/fences.ts`): a fence after an indent, a list
  marker or a `>`, closed only by the same character, at least as many.

The pages stay Markdown (not MDX), so their HTML comments, such as `<!-- example: ... -->`, pass through harmlessly.

## How the reference is made

`scripts/reference.ts` runs Doxygen in the engine's `docs/` folder with the engine's `Doxyfile`, its settings
overridden on stdin: XML only, written into `.cache/doxygen/` (git-ignored), never into the engine. The Doxyfile's
filter, `ModuleGroups.cmake`, puts each public header's declarations in a group per module; the script runs a copy of
it from the cache, with a random suffix on its scratch files (the engine's version names them by the header's path,
so two Doxygen threads filtering one header at once can delete each other's file).

Each Doxygen group becomes a module, its id from the module's docs folder (the engine's `ai/scripts/DocMap.txt`) or
the domain table. Only the public API is written: declarations in namespace `Blu`, outside any `Private` or `Detail`
namespace, declared in a public header (under an `include/` folder), and their public members. Under each module,
`reference/` has:

- `index.md`: the module's namespaces, classes, structs, enums, functions, type aliases, variables and macros, each
  with its brief, and its coverage line, linked to its row on the coverage page.
- `classes/`: a page per class or struct: its brief, include line, module and header, overview, declaration, base and
  derived classes, members grouped (construction, functions, static functions, operators, data, nested types, enums)
  in summary tables with a full entry for each below, and "Used in": the docs pages and demos whose code names it.
- `enums/`, `functions/` (each function's overloads together) and `namespaces/`.

A declaration's header, include line, edit link and source link come from where it's declared: Doxygen's `declfile`
and `declline` when it gives them (a function declared in a public header and defined per platform in
`source/Platform/<OS>/` has its `.cpp` as `file`), `file` otherwise. A declaration that still lands outside an
`include/` folder names no header, and the run warns once per module. A class, struct or member declared in no
`include/` folder isn't public API and gets no entry at all: a pimpl's `State`, which its header forward-declares as
private and its `.cpp` defines, reads to Doxygen as public, since the definition outside the class has no access.

`reference/index.md` lists every module's reference by domain, and `reference/coverage.md` counts each module's and
each class's documented and total declarations by kind, the biggest gaps first. A declaration without a doc comment
shows a quiet note that says where to add one (a `///` comment above it in its header); a deprecated one is labeled
Deprecated, with its reason or a default sentence.

The reference also writes `.cache/site-index.json` for the sync: each module's title, status, overview, CMake target
and classes, and every name a page may link.

## Diagrams

The engine's pages keep their diagrams as Mermaid, which GitHub renders too. The site draws them when it syncs
(`scripts/sync/mermaid-renderer.ts`): Mermaid 12 with its ELK layout (`@mermaid-js/layout-elk`) in a headless
Chromium that `npm install` puts in `node_modules`, for orthogonal edges, fewer crossings and subgraphs laid out as
blocks. Drawing at build time, not in the browser, keeps the pages static and lets one drawing serve both color
schemes: the SVG takes its colors from the theme's custom properties (`--blujay-diagram-*`). Each drawing is kept in
`.cache/diagrams/` by a hash of its source and the drawing settings, so only a new or changed diagram starts the
browser; one that can't be drawn stays a code block, and the sync warns.

Each diagram is a figure (`scripts/sync/diagrams.ts`) named by its `title:` or the heading above it: the SVG at its
natural size, shrunk to fit no further than 80 % (so its text stays at 13 px or more; past that it scrolls), a
"View source" toggle that works without scripts, and a "Full screen" button that `src/diagram-viewer.ts` brings to
life: pan with a drag, zoom with the wheel, a pinch or the buttons, Reset to fit, Escape or Close to leave.

## The look

`src/styles/theme.css`: dark first, dense like a DCC editor's chrome, with glass (translucent, blurred, a light top
edge) on the header, the page banner, the home page's tiles and cards, the search box, code-block headers and
callouts; body text, tables and code stay solid. The custom properties at its top drive all of it, in both schemes.
Glass falls back to solid panels without `backdrop-filter` and under `prefers-reduced-transparency`, and nothing
moves under `prefers-reduced-motion`. The "On this page" column is `--blujay-toc-width` wide, and text, code, tables
and diagrams all fill the content column (`--sl-content-width`).

`node scripts/take-screenshots.ts`, after a build, takes screenshots of a few pages at 1280, 1600, 2000 and 2560 px
and a phone's width, in dark and light, into `screenshots/` (git-ignored).

## Demos, later

The engine's examples are moving into demos (`Demos/<Module>/<Demo>/source/Main.cpp`). Today "Used in" lists a demo by
its source file. Once the demos land, each gets a page under its module (`/modules/<id>/demos/<demo>/`: what it shows,
a picture, its controls, its source, and how to build and run it), "Used in" links those pages, and the home page gets
a demo gallery by module.

## Layout of this repository

- `scripts/`: the sync, the reference, the sidebar and the checks; `scripts/lib/` holds what they share,
  `scripts/sync/` and `scripts/reference/` their parts.
- `src/`: the content config, the components that replace Starlight's title and footer, the route middleware and the
  theme.
- `tests/`: the tests and their fixtures.
- `docs/code-style.md`: the code style. `AGENTS.md`: the rules for agents.
