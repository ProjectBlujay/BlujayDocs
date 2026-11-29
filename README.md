# Blujay's documentation site

The website of the Blujay engine's documentation, built with [Astro](https://astro.build) and
[Starlight](https://starlight.astro.build), with React and TypeScript for the components a page needs.

**The engine's `docs/` folder is the source of truth.** Every page here is generated from it: the hand-written pages
are copied from the engine's `docs/**/*.md`, and the API reference is generated from the doc comments in its public
headers. Never edit a page in this site; edit the engine's docs or its doc comments, and the site follows.

## Use it

Node 22.18 or newer (the scripts are TypeScript that Node runs as it is), npm, CMake and
[Doxygen](https://www.doxygen.nl) on `PATH` (for the reference).

```sh
npm install
npm run reference   # once, and whenever the headers change: the API reference
npm run dev         # syncs the pages, then serves the site at http://localhost:4321
npm run build       # syncs, generates the reference, builds dist/ and checks its links
npm run preview     # serves the built dist/
```

| Script | What it does |
| --- | --- |
| `npm run sync` | Copies the engine's docs pages and images into `src/content/docs/`. |
| `npm run reference` | Runs Doxygen and writes the API reference into `src/content/docs/modules/<id>/reference/`. |
| `npm run dev` | Syncs, then runs Astro's dev server, which re-syncs whenever a file in the engine's `docs/` changes. |
| `npm run build` | Syncs, generates the reference, builds the site into `dist/` with its Pagefind search index, then checks the links. |
| `npm run check-links` | Checks that every link between the built pages, and its `#anchor`, resolves. |
| `npm run typecheck` | Type-checks the scripts and the site (TypeScript, strict). |

The sidebar is read from the content folder when the config loads, so after `npm run reference` while the dev server
runs, restart it to see the reference in the sidebar.

## Settings

| Variable | Default | What it is |
| --- | --- | --- |
| `BLUJAY_ENGINE` | `../BlujayEngine` | The engine's repository, relative to this folder or absolute. |
| `BLUJAY_SOURCE_URL` | unset | A source browser's base URL, such as a GitHub blob URL (`https://github.com/<owner>/<repo>/blob/main`). Links into the engine's code go there, with `#L12` line anchors kept. Unset, they become the path as code text, so nothing links to a page that isn't there. |

The accent color is one variable, `--blujay-accent-hue` in `src/styles/theme.css`.

## How the pages are made

`scripts/sync.ts` copies `docs/**/*.md` and their images into `src/content/docs/` (git-ignored). `docs/README.md`
becomes the home page and each folder's `README.md` its folder's index. A page without front matter gets its title from
its first `#` heading, and every page's first heading goes, since Starlight shows the title. Links to `.md` pages become
the site's routes, relative so the site works under any base path, with their anchors kept; links into the engine's
code follow `BLUJAY_SOURCE_URL`. The pages stay Markdown (not MDX), so their HTML comments, such as
`<!-- example: ... -->`, pass through harmlessly.

## How the reference is made

`scripts/reference.ts` runs Doxygen in the engine's `docs/` folder with the engine's `Doxyfile`, its settings
overridden on stdin: XML only, written into `.cache/doxygen/` (git-ignored), never into the engine. The Doxyfile's
filter, `ModuleGroups.cmake`, puts each public header's declarations in a group per module; the script runs a copy of it
from the cache, with a random suffix on its scratch files (the engine's version names them by the header's path, so two
Doxygen threads filtering one header at once can delete each other's file).

Each Doxygen group becomes a module: its id is the module's docs folder that `ai/scripts/DocMap.txt` names for the
group's code folder (`Engine/BluImGui/` gives `blu-imgui`), or the group's name in lowercase. Only the public API is
written: declarations in namespace `Blu`, outside any `Private` or `Detail` namespace, and their public members. Under
each module, `reference/`:

- `index.md`: the module's namespaces, classes, structs, enums, functions, type aliases, variables and macros, each with
  its brief, and its coverage: how many public declarations have a doc comment, with the ones that don't listed.
- `classes/`: a page per class or struct: its brief, include line, module and header, overview, declaration, base and
  derived classes, members grouped (construction, functions, static functions, operators, data, nested types, enums)
  in summary tables with a full entry for each below, and "Used in": the docs pages and demos whose code names it.
- `enums/`, `functions/` (each function's overloads together) and `namespaces/` (what the module declares in each).

A declaration without a doc comment still gets its entry, marked "Not documented yet".

`scripts/` also holds `describe.ts` (Doxygen's description XML to Markdown), `sidebar.ts` (the sidebar from the content
folder) and `check-links.ts`; `src/routeData.ts` shows a module's reference pages in the sidebar only on that module's
pages, so each page doesn't carry a link to every reference page.
