// What the sync and the reference share: where the engine and the site's content are, how an engine docs page maps to
// a site route, and how a link into the engine's code is written.
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const siteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const engineRoot = path.resolve(siteRoot, process.env.BLUJAY_ENGINE ?? '../BlujayEngine');
export const engineDocs = path.join(engineRoot, 'docs');
export const contentRoot = path.join(siteRoot, 'src', 'content', 'docs');
export const cacheRoot = path.join(siteRoot, '.cache');

// A source browser's base URL (a GitHub blob URL, say); unset, links into the code become plain code text.
const sourceUrl = (process.env.BLUJAY_SOURCE_URL ?? '').replace(/\/+$/, '');

export function toPosix(file: string): string {
    return file.split(path.sep).join('/');
}

export function walk(dir: string): string[] {
    const files: string[] = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) files.push(...walk(full));
        else files.push(full);
    }
    return files;
}

/** The content path (relative to the content folder) of an engine docs page given relative to docs/. */
export function contentPathOf(docsPath: string): string {
    return docsPath.replace(/(^|\/)README\.md$/i, '$1index.md');
}

/** The route of a content path: "modules/application/guides/make-a-window", "" for the home page. */
export function routeOf(contentPath: string): string {
    return contentPath.replace(/\.mdx?$/, '').replace(/(^|\/)index$/, '').toLowerCase();
}

/** A relative URL from one route to another, so the site works under any base path. */
export function relativeUrl(fromRoute: string, toRoute: string, hash = ''): string {
    const relative = path.posix.relative(`/${fromRoute}`, `/${toRoute}`);
    return `${relative === '' ? './' : `${relative}/`}${hash}`;
}

/**
 * A link into the engine's code (a path from the engine's root, with an optional "#L12" anchor): a link to the source
 * browser when BLUJAY_SOURCE_URL is set, otherwise the path as code text, so nothing links to a page that isn't there.
 */
export function codeLink(label: string, repoPath: string, hash = ''): string {
    if (sourceUrl) return `[${label}](${sourceUrl}/${repoPath}${hash})`;
    const line = /^#L(\d+)/.exec(hash)?.[1];
    const shown = line ? `${repoPath}:${line}` : repoPath;
    const plain = label.replace(/`/g, '').trim();
    return plain === '' || shown.endsWith(plain) ? `\`${shown}\`` : `${label} (\`${shown}\`)`;
}
