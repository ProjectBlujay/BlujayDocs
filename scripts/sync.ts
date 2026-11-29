// Copies the engine's docs (docs/**/*.md and their images) into the site's content folder, which is generated and
// git-ignored: the engine's docs folder is the source of truth, and pages are never edited here.
//
//     node scripts/sync.ts
//
// While copying, a README.md becomes its folder's index (docs/README.md the home page), a page without front matter
// gets its title from its first "# " heading, the first heading goes (Starlight shows the title), links to .md pages
// become the site's routes, and links into the engine's code become source-browser links or plain code text.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, watch, writeFileSync } from 'node:fs';
import path from 'node:path';
import { codeLink, contentPathOf, contentRoot, engineDocs, relativeUrl, routeOf, toPosix, walk } from './engine.ts';

const imageFile = /\.(png|jpe?g|gif|svg|webp|avif)$/i;
// The generated reference lives beside the synced pages; the sync leaves it alone.
const generatedReference = /^modules\/[^/]+\/reference\//;

export function syncDocs(): number {
    if (!existsSync(engineDocs)) {
        throw new Error(`No engine docs at ${engineDocs}: set BLUJAY_ENGINE to the engine's folder.`);
    }

    const outputs = new Map<string, () => void>();
    for (const file of walk(engineDocs)) {
        const docsPath = toPosix(path.relative(engineDocs, file));
        const target = path.join(contentRoot, contentPathOf(docsPath));
        if (docsPath.endsWith('.md')) {
            const page = convertPage(docsPath, readFileSync(file, 'utf8'));
            outputs.set(target, () => writeIfChanged(target, page));
        } else if (imageFile.test(docsPath)) {
            outputs.set(target, () => copyFileSync(file, target));
        }
    }

    // Stale pages go first, and unchanged ones aren't rewritten, so a running dev server reloads only what changed.
    if (existsSync(contentRoot)) {
        for (const file of walk(contentRoot)) {
            const relative = toPosix(path.relative(contentRoot, file));
            if (!outputs.has(file) && !generatedReference.test(relative)) rmSync(file);
        }
    }
    for (const [target, write] of outputs) {
        mkdirSync(path.dirname(target), { recursive: true });
        write();
    }
    return outputs.size;
}

function writeIfChanged(file: string, text: string): void {
    if (existsSync(file) && readFileSync(file, 'utf8') === text) return;
    writeFileSync(file, text);
}

export function convertPage(docsPath: string, source: string): string {
    let text = source.replace(/\r\n/g, '\n');
    let frontMatter = '';
    const fence = /^---\n([\s\S]*?)\n---\n/.exec(text);
    if (fence) {
        frontMatter = fence[1];
        text = text.slice(fence[0].length);
    }

    // The first "# " heading, when it opens the page, is the title Starlight already shows.
    let heading = '';
    const first = /^\s*# (.+)\n+/.exec(text);
    if (first) {
        heading = first[1].trim();
        text = text.slice(first[0].length);
    }
    if (!/^title:/m.test(frontMatter)) {
        const title = heading || path.posix.basename(docsPath, '.md');
        frontMatter = `title: ${JSON.stringify(title)}${frontMatter ? `\n${frontMatter}` : ''}`;
    }

    const route = routeOf(contentPathOf(docsPath));
    return `---\n${frontMatter}\n---\n\n${rewriteLinks(text, docsPath, route)}`;
}

// A link, or an inline code span (matched so a link inside one is left alone).
const linkOrCode = /(`+)[^`]*?\1|(!?)\[([^\]]*)\]\(([^)\s]+)(\s+"[^"]*")?\)/g;

function rewriteLinks(text: string, docsPath: string, route: string): string {
    let inFence = false;
    return text.split('\n').map((line) => {
        if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
        if (inFence || /^\s*(```|~~~)/.test(line)) return line;
        return line.replace(linkOrCode, (match, ticks: string | undefined, bang: string, label: string, target: string) => {
            if (ticks || bang || /^([a-z][a-z0-9+.-]*:|#)/i.test(target)) return match;
            const hashAt = target.indexOf('#');
            const file = hashAt < 0 ? target : target.slice(0, hashAt);
            const hash = hashAt < 0 ? '' : target.slice(hashAt);
            const repoPath = path.posix.normalize(path.posix.join('docs', path.posix.dirname(docsPath), file));
            if (repoPath.startsWith('../')) return match;
            if (repoPath.startsWith('docs/') && repoPath.endsWith('.md')) {
                return `[${label}](${relativeUrl(route, routeOf(contentPathOf(repoPath.slice(5))), hash)})`;
            }
            if (repoPath.startsWith('docs/') && imageFile.test(repoPath)) return match;
            return codeLink(label, repoPath, hash);
        });
    }).join('\n');
}

/** Re-syncs whenever a file under the engine's docs folder changes (for the dev server). */
export function watchEngineDocs(log: (message: string) => void): void {
    let timer: ReturnType<typeof setTimeout> | undefined;
    watch(engineDocs, { recursive: true }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
            try {
                log(`Re-synced ${syncDocs()} files from ${engineDocs}`);
            } catch (error) {
                log(`Sync failed: ${String(error)}`);
            }
        }, 200);
    });
}

if (import.meta.main) {
    console.log(`Synced ${syncDocs()} files from ${engineDocs}`);
}
