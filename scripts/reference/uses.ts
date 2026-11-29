// "Used in": the engine's docs pages whose code (inline or in a block) names a declaration, and the demo sources that
// name it. A demo is listed by its source file today; once demos have pages of their own, a demo links its page here.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { codeLink, codeSpan, parsePage } from '../lib/markdown.ts';
import { contentPathOf, relativePosix, relativeUrl, routeOf, walk } from '../lib/paths.ts';

/** A docs page or a demo source, and every name its code mentions. */
export type Use =
    | { readonly kind: 'page'; readonly title: string; readonly route: string; readonly names: ReadonlySet<string> }
    | { readonly kind: 'demo'; readonly repoPath: string; readonly names: ReadonlySet<string> };

/** Every name a piece of code mentions, with each run of its qualified parts ("A::B::C" gives A, B, C, A::B, ...). */
export function namesIn(code: string): Set<string> {
    const names = new Set<string>();
    for (const match of code.matchAll(/~?[A-Za-z_]\w*(?:::~?[A-Za-z_]\w*)*/g)) {
        const parts = match[0].split('::');
        for (let start = 0; start < parts.length; start++) {
            for (let end = start + 1; end <= parts.length; end++) names.add(parts.slice(start, end).join('::'));
        }
    }

    return names;
}

const fencedBlock = /^\s*(```|~~~)[^\n]*\n([\s\S]*?)^\s*\1/gm;

/** A docs page's use: its title and route, and the names in its code blocks and inline code. */
export function pageUse(docsPath: string, source: string): Use {
    const page = parsePage(source);
    const code = [
        ...[...page.body.matchAll(fencedBlock)].map((match) => match[2] ?? ''),
        ...[...page.body.replace(fencedBlock, '').matchAll(/`([^`\n]+)`/g)].map((match) => match[1] ?? ''),
    ];
    const heading = /^\s*# (.+)$/m.exec(page.body)?.[1]?.trim();
    return {
        kind: 'page',
        title: page.fields.get('title') ?? heading ?? docsPath,
        route: routeOf(contentPathOf(docsPath)),
        names: namesIn(code.join('\n')),
    };
}

/** The uses of every docs page and every demo source. */
export function collectUses(engineRoot: string, engineDocs: string): Use[] {
    const pages = walk(engineDocs)
        .filter((file) => file.endsWith('.md'))
        .map((file) => pageUse(relativePosix(engineDocs, file), readFileSync(file, 'utf8')));
    const demos = walk(path.join(engineRoot, 'Demos'))
        .filter((file) => /\.(cpp|h|hpp|inl|mm)$/.test(file) && !/[\\/](build|thirdparty)[\\/]/.test(file))
        .map((file): Use => {
            const code = readFileSync(file, 'utf8').replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '');
            return { kind: 'demo', repoPath: relativePosix(engineRoot, file), names: namesIn(code) };
        });

    return [...pages, ...demos];
}

/** The "Used in" section of a page whose declaration code names as `key`, or empty if nothing names it. */
export function usedInSection(key: string, uses: readonly Use[], route: string, sourceUrl: string): string {
    const found = uses.filter((use) => use.names.has(key));
    if (found.length === 0) return '';

    const items = found.map((use) =>
        use.kind === 'page'
            ? `- [${use.title}](${relativeUrl(route, use.route)})`
            : `- Demo: ${codeLink(codeSpan(use.repoPath), use.repoPath, '', sourceUrl)}`,
    );
    return `## Used in\n\n${items.join('\n')}`;
}
