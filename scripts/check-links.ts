// Checks every link between the built site's pages: each one must reach a page in dist/, and its #anchor an id on
// that page. Links to other sites aren't fetched.
//
//     node scripts/check-links.ts
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { siteRoot, toPosix, walk } from './engine.ts';

const dist = path.join(siteRoot, 'dist');
const pages = walk(dist).filter((file) => file.endsWith('.html'));
const ids = new Map<string, Set<string>>();

function idsOf(file: string): Set<string> {
    let found = ids.get(file);
    if (!found) {
        found = new Set([...readFileSync(file, 'utf8').matchAll(/\sid="([^"]*)"/g)].map((match) => match[1]));
        ids.set(file, found);
    }
    return found;
}

const files = new Map<string, string | undefined>();

function pageOf(urlPath: string): string | undefined {
    if (!files.has(urlPath)) {
        const file = path.join(dist, decodeURIComponent(urlPath));
        const index = path.join(file, 'index.html');
        files.set(urlPath, existsSync(file) && statSync(file).isFile() ? file : existsSync(index) ? index : undefined);
    }
    return files.get(urlPath);
}

const broken: string[] = [];
let checked = 0;
for (const page of pages) {
    const route = `/${toPosix(path.relative(dist, path.dirname(page)))}/`.replace(/\/+/g, '/');
    for (const match of readFileSync(page, 'utf8').matchAll(/<a\s[^>]*?href="([^"]*)"/g)) {
        const href = match[1].replace(/&amp;/g, '&');
        if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) continue;
        checked++;
        const url = new URL(href, `http://site${route}`);
        const target = pageOf(url.pathname);
        const anchor = decodeURIComponent(url.hash.slice(1));
        if (!target) broken.push(`${route}: ${href} (no such page)`);
        else if (anchor && target.endsWith('.html') && !idsOf(target).has(anchor)) broken.push(`${route}: ${href} (no #${anchor} there)`);
    }
}

console.log(`Checked ${checked} links in ${pages.length} pages.`);
if (broken.length) {
    console.error(`${broken.length} broken:\n${broken.map((line) => `  ${line}`).join('\n')}`);
    process.exitCode = 1;
}
