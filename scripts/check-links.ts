// Checks every link between the built site's pages: each must reach a page in dist/, and its #anchor an id on that
// page. Links to other sites aren't fetched.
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
}

/** A URL's percent-escaped part decoded, or undefined when an escape is malformed. */
function decoded(text: string): string | undefined {
    try {
        return decodeURIComponent(text);
    } catch {
        return undefined;
    }
}

/** Checks the links of a built site's folder. */
export function checkLinks(dist: string): Result<LinkReport> {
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
    let checked = 0;
    for (const page of pages) {
        const route = `/${relativePosix(dist, path.dirname(page))}/`.replace(/\/+/g, '/');
        for (const match of readFileSync(page, 'utf8').matchAll(/<a\s[^>]*?href="([^"]*)"/g)) {
            const href = (match[1] ?? '').replace(/&amp;/g, '&');
            if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) continue;

            checked++;
            const url = new URL(href, `http://site${route}`);
            const urlPath = decoded(url.pathname);
            const anchor = decoded(url.hash.slice(1));
            const target = urlPath === undefined ? undefined : pageOf(urlPath);
            if (urlPath === undefined || anchor === undefined) broken.push(`${route}: ${href} (a malformed % escape)`);
            else if (!target) broken.push(`${route}: ${href} (no such page)`);
            else if (anchor && target.endsWith('.html') && !idsOf(target).has(anchor)) {
                broken.push(`${route}: ${href} (no #${anchor} there)`);
            }
        }
    }

    return ok({ checked, pages: pages.length, broken });
}

function linkRun(dist: string): Result<RunReport> {
    const report = checkLinks(dist);
    if (!report.ok) return report;

    const { checked, pages, broken } = report.value;
    const summary = `Checked ${checked} links in ${pages} pages.`;
    if (broken.length)
        return fail(`${summary} ${broken.length} broken:\n${broken.map((line) => `  ${line}`).join('\n')}`);

    return ok({ summary: [summary], warnings: [] });
}

if (import.meta.main) finishRun(linkRun(path.join(readSettings().siteRoot, 'dist')));
