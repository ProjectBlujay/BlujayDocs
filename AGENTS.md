# AGENTS.md

The instructions for any coding agent working in this repository (Claude Code, Codex, Cursor, Copilot, Gemini CLI and
others read it): the rules, and the files to read before you act.

## What this is

The website of the Blujay engine's documentation: Astro with Starlight, React and TypeScript. Every page comes from the
engine's repository (`BLUJAY_ENGINE`, by default `../BlujayEngine`): the hand-written pages from its `docs/` folder,
the API reference from its headers' doc comments through Doxygen. `README.md` says how it all works.

## Read before you act

1. Before you write or review code, read `docs/code-style.md` and follow every rule in it strictly.
2. Before you change how pages are made, read `README.md` ("How the pages are made", "How the reference is made").
3. Never guess. Don't write a function's name, a file's path, a CMake target or an option from memory: read the code
   (`scripts/lib/` first), or the engine's files the scripts read.

## Rules

- **The engine's docs folder is the source of truth.** Never write a docs page here, and never write to the engine's
  repository: no files, no commits, no build output. Everything under `src/content/docs/` is generated.
- **The landing pages say only what's true.** Every claim on `/`, `/features/`, `/roadmap/` and `/demos/` comes from
  the engine's files; the hand-written facts (the roadmap steps' words in `scripts/sync/roadmap.ts`, `platforms.ts`,
  `areas.ts`) are checked against its `ai/reference/status.md`, and each step's state comes from the
  engine's `docs/roadmap.md`. No download button, license, invented numbers or testimonials.
- **No page names the engine's documents for agents:** its `ai/` folder, `AGENTS.md`, the specs, the capability map,
  the reference files, the boxes, the status file or the drafts, in text, links or credits. The landing pages may
  read them as data at build time; a page that points somewhere points to `/docs/`, the README or the engine's `docs/`.
  The link check fails a built page that names them.
- **The docs and the landing pages look alike.** What both show is styled once, in `src/styles/shared.css`; `theme.css`
  and `landing.css` only size and place it (a test checks). A new look starts there, and is shown to the owner on a
  landing page and a docs page side by side, in dark and light, before it's approved.
- **Addresses never move.** A docs page's address mirrors the tree (`/docs/modules/<id>/guides/<page>/`), and a
  module's id is fixed in `scripts/lib/domains.ts`. A move needs a redirect in `astro.config.ts` (`redirects`).
- **Errors are results.** A function that can fail returns a `Result`; only a script's top level ends a run.
- **Reusable code lives once,** in `scripts/lib/`.
- **American English** everywhere.
- **Commit only what passes.** `npm run check` (format, lint, spelling, types, tests, build and link check) passes
  before a commit; the pre-commit hook runs its fast half. Never add a remote or push.

## Commands

```
npm install          # also installs Mermaid's headless browser into node_modules and the git hook
npm run check        # everything, as a commit needs it
npm run check:fast   # format, lint, spelling, types and tests
npm test             # the tests alone
npm run format       # writes the formatting and the safe lint fixes
```
