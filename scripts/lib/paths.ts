// Files and routes: walking a folder, writing only what changed, and how an engine docs page maps to the site's route
// and to a relative URL between two routes.
import { existsSync, readdirSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** A path with forward slashes, as routes and the engine's repository paths are written. */
export function toPosix(file: string): string {
    return file.split(path.sep).join('/');
}

/** A file's path from a root, with forward slashes. */
export function relativePosix(root: string, file: string): string {
    return toPosix(path.relative(root, file));
}

/** Every file under a folder, depth first, or none if the folder isn't there. */
export function walk(folder: string): string[] {
    if (!existsSync(folder)) return [];

    return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(folder, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
    });
}

/** Writes a file unless it already holds the text, so a running dev server reloads only what changed. */
export function writeIfChanged(file: string, text: string): void {
    if (existsSync(file) && readFileSync(file, 'utf8') === text) return;
    writeFileSync(file, text);
}

/** The content path (relative to the content folder) of an engine docs page given relative to docs/. */
export function contentPathOf(docsPath: string): string {
    return docsPath.replace(/(^|\/)README\.md$/i, '$1index.md');
}

/** The module id of a module's own page ("modules/<id>/index.md"), or undefined for any other content path. */
export function moduleIdOfPage(contentPath: string): string | undefined {
    return /^modules\/([^/]+)\/index\.md$/.exec(contentPath)?.[1];
}

/** The route of a content path: "modules/application/guides/make-a-window", or "" for the home page. */
export function routeOf(contentPath: string): string {
    return contentPath
        .replace(/\.mdx?$/, '')
        .replace(/(^|\/)index$/, '')
        .toLowerCase();
}

/** A relative URL from one route to another, so the site works under any base path. */
export function relativeUrl(fromRoute: string, toRoute: string, hash = ''): string {
    const relative = path.posix.relative(`/${fromRoute}`, `/${toRoute}`);
    return `${relative === '' ? './' : `${relative}/`}${hash}`;
}

/** Removes every empty folder under a folder, deepest first, so a moved page leaves no folder behind. */
export function removeEmptyFolders(folder: string): void {
    if (!existsSync(folder)) return;

    for (const entry of readdirSync(folder, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;

        const full = path.join(folder, entry.name);
        removeEmptyFolders(full);
        if (readdirSync(full).length === 0) rmdirSync(full);
    }
}
