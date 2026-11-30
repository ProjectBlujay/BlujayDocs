// Checks every link between the built site's pages, and every picture, icon, style and script they load: each must
// reach a file in dist/ under the site's base path (BLUJAY_BASE), and a link's #anchor an id on its page. Links to other
// sites aren't fetched. It also fails a page that names or links the engine's documents for coding agents (its ai/
// folder, AGENTS.md, the specs, the capability map and the boxes): they aren't for the site's readers.
//
//     node scripts/check-links.ts
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { relativePosix, walk } from './lib/paths.ts';
import { fail, ok, type Result } from './lib/result.ts';
import { finishRun, type RunReport } from './lib/run.ts';
import { readSettings } from './lib/settings.ts';

/** What a check found: how many links it followed, in how many pages, and the broken ones. */
export interface LinkReport {
    readonly checked: number;
    readonly pages: number;
    readonly broken: readonly string[];
    /** Each page that names the engine's documents for coding agents, as "route: what it names". */
    readonly agentDocs: readonly string[];
}

const agentDocsPattern = /(?<![\w.-])ai\/[\w./-]*|AGENTS\.md|SPEC-[\w.-]*|CAPABILITY-MAP[\w.]*|\/boxes\/[\w.-]*/g;

/** What a page's HTML names of the engine's documents for coding agents, each once. */
export function agentDocsMentions(html: string): string[] {
    // A sentence's closing period isn't part of the name.
    return [...new Set([...html.matchAll(agentDocsPattern)].map((match) => match[0].replace(/\.+$/, '')))];
}

/** A URL's percent-escaped part decoded, or undefined when an escape is malformed. */
function decoded(text: string): string | undefined {
    try {
        return decodeURIComponent(text);
    } catch {
        return undefined;
    }
}

/**
 * Checks the links of a built site's folder, and the pictures, icons, styles and scripts its pages load, as served
 * under a base path ("/" at the root, "/BlujayDocs/" on GitHub Pages): a link outside the base reaches no page.
 */
export function checkLinks(dist: string, basePath = '/'): Result<LinkReport> {
    if (!existsSync(dist)) return fail(`No built site at ${dist}: run npm run build first.`);

    const pages = walk(dist).filter((file) => file.endsWith('.html'));
    const files = new Map<string, string | undefined>();
    const ids = new Map<string, ReadonlySet<string>>();
    const pageOf = (urlPath: string): string | undefined => {
        if (!files.has(urlPath)) {
            const file = path.join(dist, urlPath);
            const index = path.join(file, 'index.html');
            files.set(
                urlPath,
                existsSync(file) && statSync(file).isFile() ? file : existsSync(index) ? index : undefined,
            );
        }

        return files.get(urlPath);
    };
    const idsOf = (file: string): ReadonlySet<string> => {
        const cached = ids.get(file);
        if (cached) return cached;

        const found = new Set(
            [...readFileSync(file, 'utf8').matchAll(/\sid="([^"]*)"/g)].map((match) => match[1] ?? ''),
        );
        ids.set(file, found);
        return found;
    };

    const broken: string[] = [];
    const agentDocs: string[] = [];
    let checked = 0;
    for (const page of pages) {
        // A folder's index.html is served at the folder's URL; any other page (404.html) at its own, which its
        // relative links and its own anchors resolve against.
        const isIndex = path.basename(page) === 'index.html';
        const route = isIndex
            ? `${basePath}${relativePosix(dist, path.dirname(page))}/`.replace(/\/+/g, '/')
            : `${basePath}${relativePosix(dist, page)}`;
        const html = readFileSync(page, 'utf8');
        const mentions = agentDocsMentions(html);
        if (mentions.length) agentDocs.push(`${route}: ${mentions.join(', ')}`);
        for (const match of html.matchAll(/<(?:a|link|img|script)\s[^>]*?(?:href|src)="([^"]*)"/g)) {
            const href = (match[1] ?? '').replace(/&amp;/g, '&');
            if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) continue;

            checked++;
            const url = new URL(href, `http://site${route}`);
            const urlPath = decoded(url.pathname);
            const anchor = decoded(url.hash.slice(1));
            const inBase = urlPath?.startsWith(basePath) ?? false;
            const target = urlPath === undefined || !inBase ? undefined : pageOf(urlPath.slice(basePath.length - 1));
            if (urlPath === undefined || anchor === undefined) broken.push(`${route}: ${href} (a malformed % escape)`);
            else if (!inBase) broken.push(`${route}: ${href} (outside the site’s base, ${basePath})`);
            else if (!target) broken.push(`${route}: ${href} (no such page)`);
            else if (anchor && target.endsWith('.html') && !idsOf(target).has(anchor)) {
                broken.push(`${route}: ${href} (no #${anchor} there)`);
            }
        }
    }

    return ok({ checked, pages: pages.length, broken, agentDocs });
}

function linkRun(dist: string, basePath: string): Result<RunReport> {
    const report = checkLinks(dist, basePath);
    if (!report.ok) return report;

    const { checked, pages, broken, agentDocs } = report.value;
    const summary = `Checked ${checked} links in ${pages} pages.`;
    const problems = [
        ...(broken.length ? [`${broken.length} broken:`, ...broken] : []),
        ...(agentDocs.length
            ? [`${agentDocs.length} pages name the engine's documents for agents:`, ...agentDocs]
            : []),
    ];
    if (problems.length) return fail(`${summary}\n${problems.map((line) => `  ${line}`).join('\n')}`);

    return ok({ summary: [summary], warnings: [] });
}

if (import.meta.main) {
    const settings = readSettings();
    finishRun(linkRun(path.join(settings.siteRoot, 'dist'), settings.basePath));
}
