# Code style

The site's code style in full: its TypeScript (the scripts under `scripts/`, the components and plugins under `src/`,
the tests under `tests/`), its CSS and its Markdown. It carries over the engine's rules (`ai/guides/code-style.md` in
the engine's repository) where they apply to TypeScript, mostly in the engine's own words, and adds what TypeScript
needs. Every rule here holds strictly, for new code and old. `AGENTS.md` says when to read this file: before you write
or review code.

The rules most often broken, each in full below: a function returns what it makes and never writes through its
parameters; a function that can fail returns a `Result`, and only a script's top level ends a run; a comment is a plain
why for people; blank lines space code into steps; and you search for what exists before you write it.

## Names

- A name says what a thing is, in words, never an abbreviation: `compound`, `context`, `description`, `markdown`,
  `module`, never `def`, `ctx`, `desc`, `md`, `mod`. A loop's index may be `index`, a short-lived callback parameter
  the thing it is (`(member) => ...`). The standard names of the platform stay (`url`, `id`, `html`, `xml`, `cmake`).
- Types, interfaces and React components are PascalCase; functions, variables, parameters and properties camelCase;
  file names kebab-case (`check-links.ts`), components PascalCase (`PageBanner.tsx`).
- A function is named for what it returns or does, a verb first for one that acts (`syncDocs`, `writeReference`), the
  thing it returns for one that only computes (`routeOf`, `firstSentence`). A factory or reader that can fail says so by
  its `Result`, not by its name.
- A variant that does something different gets a name that says what's different, never the same name, and lives
  beside the original.
- Everything is written in American English: names, comments, docs, commit messages and anything a page shows, as in
  color, gray, center, behavior, license, catalog, analyze, normalize, modeling, canceled. `npm run spelling` checks it.

## Functions and errors

- A function returns what it makes rather than writing it to a parameter, and never changes an object, array or map it
  was given: it builds a new one and returns it. A closure may fill a local it owns (a `Map` made in the same
  function), and an object made to hold state (a class instance) changes its own fields.
- Errors are results. A function that can fail in a way its caller should handle (a missing engine folder, Doxygen
  failing, a file that isn't there) returns `Result<T, E>` from `scripts/lib/result.ts`: `ok(value)` or
  `fail(error)`, the error a sentence that says what went wrong and what to do. It never throws. Only a script's top
  level ends a run, through `finishRun` in `scripts/lib/run.ts`, which prints the error and sets the exit code. A
  Node API that throws for what can't be handled (a disk that fails mid-write) isn't wrapped: the run ends there with
  Node's own message.
- A function never prints. What it would warn about goes back in its result (`warnings: string[]`), and the script's
  top level prints it, so a test sees every warning and fails on one it didn't expect.
- An exported function says its return type, and an exported constant its type (`isolatedDeclarations` checks both).
  No `any`: `unknown`, narrowed where it's read, for data from outside (parsed XML, JSON).
- Parameters have no prefix; an options object is named for what it holds (`settings`, `index`).
- No default exports, but where a tool requires one (`astro.config.ts`).

## Comments

- Comments are for people reading the code. A comment says why the code is as it is, in short plain sentences. It
  names no task, decision or check id, no history ("since the last change") and no path into the engine's `ai/` folder.
  A pointer to other code a person would open next stays ("the engine's filter, `docs/ModuleGroups.cmake`").
- A file opens with a comment of two to five lines that says what it does and anything surprising about how; a script
  also shows how it's run.
- `/** */` goes only on a doc comment directly above the declaration it documents, its first sentence a summary; every
  other comment is `//`.

## Layout

- The formatter is Biome (`biome.json`): `npm run format` writes, `npm run check` fails on a file it would change.
  Four spaces, single quotes, semicolons, trailing commas, LF line endings.
- Lines are at most 120 columns (the formatter wraps them). Nothing is aligned into columns but trailing comments:
  one space between a name and its value, and no padding before `=` or `:`.
- Code is spaced into steps with blank lines, which the formatter keeps but never adds. A blank line goes after a
  block's closing `}` before the next statement at its level; before a whole-line comment that follows a statement,
  since the comment starts the next step; and before a `return` that follows a block or two or more statements (a lone
  statement and its `return` stay together). Beyond those, a function's statements are grouped by the step they take,
  as paragraphs are: a declaration and the check of it, a call and the lines that read its result, a comment and the
  lines it describes stay together. Blank lines go only between statements, never inside one.
- Imports are sorted by the linter (`organizeImports`): packages first, then the site's own modules, each group in
  alphabetical order; a type-only import uses `import type`.

## TypeScript

- `tsconfig.json` is Astro's strict configuration with `isolatedDeclarations` on; `npm run typecheck` reports nothing.
- The scripts are run by Node as they are (`node scripts/sync.ts`), so they use only TypeScript that erases to
  JavaScript: no `enum`, no `namespace`, no parameter properties; an import names the `.ts` file it imports.
- A React component's props are an interface named `<Component>Props`, and the component returns `ReactElement`; an
  Astro component types its props with `interface Props`.
- Data read from outside is checked where it's read: parsed JSON through a function that returns a `Result`.

## Reuse

- Before writing a function, search the site (`scripts/lib/` first) for one that does it, and reuse or extend it.
  Code more than one script uses lives in `scripts/lib/`, once, never copied between scripts.
- Another project's code is taken as an idea, never copied.

## Tests

- Every script's logic has tests under `tests/`, run by Node's own runner (`npm test`): a file per area,
  `<area>.test.ts`, small fixtures under `tests/fixtures/`. A test that writes files writes them into a temporary
  folder it removes.
- A test fails on any warning a function returns or prints that it didn't expect: `tests/setup.ts` turns
  `console.warn` and `console.error` into failures, and a test checks a returned `warnings` array as it checks any
  other result.

## Markdown and CSS

- The site's Markdown (`README.md`, `AGENTS.md`, this file) wraps at 120 columns. Pages are never written here: they
  come from the engine's `docs/` folder.
- CSS takes every color from the custom properties at the top of `src/styles/theme.css` (and Starlight's, which they
  set), so both color schemes follow; a new color is a property on `:root` and `:root[data-theme='light']`, never a
  literal in a rule. What the docs and the landing pages both show gets its look in `src/styles/shared.css`, never in
  the sheet of one of them. `!important` only where Mermaid's id-scoped styles or Starlight's own must lose.

## What the engine's rules leave out here, and why

- **PascalCase public functions and parameters, `m_` members, trailing return types:** C++'s conventions; TypeScript's
  own (camelCase functions and parameters, no member prefix, return types after the parameters) are what its tools and
  readers expect.
- **`Out` and `InOut` parameters:** a function here never writes through a parameter at all, so there's nothing to
  mark.
- **The 180-column parameter lists:** the formatter wraps every line at 120.
- **Aligned trailing comments:** Biome doesn't align them, and the code has almost none; a trailing comment stays one
  space after its code.
- **Logging levels and detail blocks:** the scripts print a summary line or two and their warnings, nothing else.
- **`Blu` namespaces, `BLU_` macros, headers under `include/Blu/`:** C++'s, with no TypeScript counterpart; the
  scripts are modules, each with its own scope.
