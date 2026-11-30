// The index the reference writes for the sync (.cache/site-index.json): each module's title, summary, CMake target and
// classes, and every documented name's page, so the sync can append "Using the module" and "Classes" to a module's
// page, link a page's first mention of a class, and lay out the home page, without reading Doxygen's XML itself.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fail, ok, type Result } from './result.ts';

/** A class or struct as a module's page lists it. */
export interface IndexedClass {
    /** Its name without its namespaces ("Window", "Window::Desc"). */
    readonly display: string;
    readonly route: string;
    /** Its brief as Markdown, without links. */
    readonly brief: string;
    readonly deprecated: boolean;
}

/** How a game links a module, or why it can't. */
export type CMakeUse =
    | { readonly installed: true; readonly target: string }
    | { readonly installed: false; readonly reason: string };

/** A module as the reference saw it. */
export interface IndexedModule {
    readonly id: string;
    readonly title: string;
    /** The module's status (Experimental, Beta or Stable) from its page's front matter, or empty. */
    readonly status: string;
    /** The route of its API reference. */
    readonly referenceRoute: string;
    /** Its overview from the doc comment of its namespace, as Markdown, or empty. */
    readonly overview: string;
    readonly cmake: CMakeUse;
    readonly classes: readonly IndexedClass[];
}

/** Where a documented name's entry is. */
export interface SymbolTarget {
    readonly route: string;
    readonly anchor: string;
}

/** What a hover card shows for a declaration: its signature, its one-line brief and its module. */
export interface ApiCard {
    readonly signature: string;
    readonly brief: string;
    readonly module: string;
}

/** The key of a declaration's card: its entry's route and anchor, as `route#anchor`. */
export function cardKey(target: SymbolTarget): string {
    return `${target.route}#${target.anchor}`;
}

/** Everything the reference tells the sync. */
export interface SiteIndex {
    readonly modules: readonly IndexedModule[];
    /** Each name a page may write (qualified, without Blu::, or short when only one thing has it) and its entry. */
    readonly symbols: Readonly<Record<string, SymbolTarget>>;
    /** The hover card of each entry a name leads to, by `cardKey`. */
    readonly cards: Readonly<Record<string, ApiCard>>;
}

export function siteIndexFile(cacheRoot: string): string {
    return path.join(cacheRoot, 'site-index.json');
}

export function writeSiteIndex(cacheRoot: string, index: SiteIndex): void {
    mkdirSync(cacheRoot, { recursive: true });
    writeFileSync(siteIndexFile(cacheRoot), `${JSON.stringify(index, null, 2)}\n`);
}

/** The index the reference last wrote, or undefined if it hasn't run; an error if the file isn't an index. */
export function readSiteIndex(cacheRoot: string): Result<SiteIndex | undefined> {
    const file = siteIndexFile(cacheRoot);
    if (!existsSync(file)) return ok(undefined);

    try {
        const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
        const looksRight =
            typeof parsed === 'object' &&
            parsed !== null &&
            Array.isArray((parsed as { modules?: unknown }).modules) &&
            typeof (parsed as { symbols?: unknown }).symbols === 'object' &&
            typeof (parsed as { cards?: unknown }).cards === 'object';
        return looksRight ? ok(parsed as SiteIndex) : fail(`${file} isn't a site index: run npm run reference again.`);
    } catch (error) {
        return fail(`Couldn't read ${file} (${String(error)}): run npm run reference again.`);
    }
}
