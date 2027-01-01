// One engine docs page as a site page: its front matter completed (title, summary, last change, edit link), its first
// heading dropped (Starlight shows the title), its links to .md pages turned into the site's routes, its links into
// the engine's code into source-browser links or, without a browser, places to copy; and its first mention of each
// documented name linked to that name's reference entry.
import path from 'node:path';
import { fenceRoles } from '../lib/fences.ts';
import { codeLink, escapeHtml, firstSentence, formatFrontMatter, parsePage } from '../lib/markdown.ts';
import { contentPathOf, relativeUrl, routeOf } from '../lib/paths.ts';
import { type ApiCard, cardKey, type SymbolTarget } from '../lib/site-index.ts';
import { withFileTitles } from './code-titles.ts';
import { withSteps } from './steps.ts';

/** What converting a page needs beyond the page itself. */
export interface PageSettings {
    readonly sourceUrl: string;
    readonly editUrl: string;
    readonly symbols: Readonly<Record<string, SymbolTarget>>;
    /** The hover card of each entry a name leads to, by `cardKey`. */
    readonly cards: Readonly<Record<string, ApiCard>>;
    /** When the page last changed in the engine's git, if known. */
    readonly lastUpdated: Date | undefined;
}

/** A page converted, with its title and summary for lists elsewhere. */
export interface ConvertedPage {
    readonly title: string;
    readonly summary: string;
    readonly text: string;
}

const imageFile = /\.(png|jpe?g|gif|svg|webp|avif)$/i;

/** Converts an engine docs page given by its path under docs/. */
export function convertPage(docsPath: string, source: string, settings: PageSettings): ConvertedPage {
    const page = parsePage(source);

    // The first "# " heading, when it opens the page, is the title Starlight already shows.
    const first = /^\s*# (.+)\n+/.exec(page.body);
    const heading = first?.[1]?.trim() ?? '';
    const body = (first ? page.body.slice(first[0].length) : page.body).replace(/^\n+/, '');
    const title = page.fields.get('title') ?? (heading || path.posix.basename(docsPath, '.md'));
    const description = page.fields.get('description');
    const opening = firstSentence(body);
    const summary = description ?? opening;

    const added = formatFrontMatter({
        title: page.fields.has('title') ? undefined : title,
        description: description !== undefined || !summary ? undefined : summary,
        // A summary that is the page's own first sentence is for search and link previews; the banner leaves it out.
        excerpt: summary && (description === undefined || description === opening) ? true : undefined,
        lastUpdated: page.fields.has('lastUpdated') ? undefined : settings.lastUpdated,
        editUrl: page.fields.has('editUrl') || !settings.editUrl ? undefined : `${settings.editUrl}/docs/${docsPath}`,
    })
        .replace(/^---\n|---\n$/g, '')
        .trimEnd();
    const frontMatter = [page.frontMatter, added].filter(Boolean).join('\n');
    const route = routeOf(contentPathOf(docsPath));
    const text = `---\n${frontMatter}\n---\n\n${withSteps(rewriteLinks(withFileTitles(body), docsPath, route, settings))}`;
    return { title, summary, text };
}

// A link, or an inline code span (matched so a link around one is taken whole and its code left alone).
const linkOrCode = /(`+)([^`]*?)\1|(!?)\[([^\]]*)\]\(([^)\s]+)(\s+"[^"]*")?\)/g;

/** The body with its links rewritten and its first mention of each documented name linked. */
export function rewriteLinks(body: string, docsPath: string, route: string, settings: PageSettings): string {
    const linked = new Set<string>();
    const lines = body.split('\n');
    const roles = fenceRoles(lines);

    // A paragraph's lines go together, so a link whose text wraps onto the next line is still one link; a table's
    // rows stay apart, each a block of its own.
    const isTableRow = (line: string): boolean => /^\s*\|/.test(line);
    const blocks: { text: string; isProse: boolean }[] = [];
    lines.forEach((line, index) => {
        const isProse = roles[index] === 'text';
        const previous = blocks.at(-1);
        const continues =
            previous?.isProse && isProse && line.trim() !== '' && lines[index - 1]?.trim() !== '' && !isTableRow(line);
        if (previous && continues && !isTableRow(lines[index - 1] ?? '')) previous.text += `\n${line}`;
        else blocks.push({ text: line, isProse });
    });

    return blocks
        .map(({ text: block, isProse }) => {
            if (!isProse) return block;

            // A reference link's definition ("[modes]: ../concepts/windows.md") holds the page's address.
            const defined = block.replace(/^( {0,3}\[[^\]]+\]:\s+)(\S+)/gm, (match, head: string, target: string) => {
                const url = pageUrl(target, docsPath, route);
                return url === undefined ? match : `${head}${url}`;
            });
            const rewritten = defined.replace(
                linkOrCode,
                (match, ticks?: string, code?: string, bang?: string, label?: string, target?: string, ...rest) => {
                    if (ticks) {
                        const offset = rest.find((value): value is number => typeof value === 'number') ?? 0;
                        const isHeading = /^\s*#/.test(defined.slice(defined.lastIndexOf('\n', offset - 1) + 1));
                        if (isHeading) return match;

                        const mention = mentionLink(code ?? '', route, settings.symbols);
                        if (!mention || linked.has(mention.key)) return match;

                        linked.add(mention.key);
                        const card = settings.cards[cardKey(mention.target)];
                        return card ? apiLink(mention.url, code ?? '', card) : `[${match}](${mention.url})`;
                    }

                    return rewriteLink(
                        match,
                        bang ?? '',
                        label ?? '',
                        target ?? '',
                        docsPath,
                        route,
                        settings.sourceUrl,
                    );
                },
            );
            return withQuietSources(rewritten);
        })
        .join('\n');
}

/** The reference entry a code span names, if it names one unambiguously, as a URL from the page's route. */
export function mentionLink(
    code: string,
    route: string,
    symbols: Readonly<Record<string, SymbolTarget>>,
): { key: string; url: string; target: SymbolTarget } | undefined {
    const name = code.trim().replace(/\(\)$/, '').replace(/<.*>$/, '');
    const target = Object.hasOwn(symbols, name) ? symbols[name] : undefined;
    if (!target || target.route === route) return undefined;

    const hash = target.anchor ? `#${target.anchor}` : '';
    return { key: `${target.route}${hash}`, url: relativeUrl(route, target.route, hash), target };
}

/**
 * A first mention's link with its hover card's data on it: the signature, brief and module the card script
 * (src/api-cards.ts) shows. HTML, since Markdown links take no attributes; on one line, as the paragraph it's in.
 */
export function apiLink(url: string, code: string, card: ApiCard): string {
    // A "|" would end a table cell before the HTML is read, when the mention sits in a table.
    const attribute = (text: string): string => escapeHtml(text).replace(/\n/g, '&#10;').replace(/\|/g, '&#124;');
    return (
        `<a href="${attribute(url)}" class="api-link" data-api-signature="${attribute(card.signature)}" ` +
        `data-api-brief="${attribute(card.brief)}" data-api-module="${attribute(card.module)}">` +
        `<code>${escapeHtml(code.trim())}</code></a>`
    );
}

/**
 * A place in the engine's code, where there's no source browser to link to: a button that shows its whole path when
 * pointed at and copies it (src/source-places.ts). It reads as the file's name and line, or as a small mark.
 */
function sourcePlace(place: string, isMark: boolean): string {
    const shown = isMark ? '' : `<code>${escapeHtml(path.posix.basename(place))}</code>`;
    const style = isMark ? 'source-place is-mark' : 'source-place';
    return (
        `<button type="button" class="${style}" data-source="${escapeHtml(place)}" ` +
        `aria-label="Copy ${escapeHtml(place)}">${shown}</button>`
    );
}

/** A place as a mark, held on the line of what's before it: a browser may break a line beside a button. */
function sourceMark(before: string, place: string): string {
    return `<span class="source-hold">${before}${sourcePlace(place, true)}</span>`;
}

/**
 * The block with each place that only stands in brackets as a mark: "the loop (place)", and "(place, `Name`)" before the
 * name. One that opens a block keeps its name: it says where the code above is from.
 */
function withQuietSources(block: string): string {
    const bracketed =
        /(?<=\S)(\s*)\(<button type="button" class="source-place" data-source="([^"]*)"[^>]*>.*?<\/button>(\)|,\s+)/g;
    return block.replace(bracketed, (_match, space: string, place: string, end: string) =>
        end === ')' ? sourceMark('&nbsp;', place) : `${space}${sourceMark('(', place)}&nbsp;`,
    );
}

/** The URL from a page's route of the docs page a link's target names, or undefined for any other target. */
function pageUrl(target: string, docsPath: string, route: string): string | undefined {
    if (/^([a-z][a-z0-9+.-]*:|#)/i.test(target)) return undefined;

    const [, file = '', hash = ''] = /^([^#]*)(.*)$/.exec(target) ?? [];
    const page = path.posix.normalize(path.posix.join(path.posix.dirname(docsPath), file));
    if (page.startsWith('../') || !page.endsWith('.md')) return undefined;

    return relativeUrl(route, routeOf(contentPathOf(page)), hash);
}

function rewriteLink(
    match: string,
    bang: string,
    label: string,
    target: string,
    docsPath: string,
    route: string,
    sourceUrl: string,
): string {
    if (bang || /^([a-z][a-z0-9+.-]*:|#)/i.test(target)) return match;

    const url = pageUrl(target, docsPath, route);
    if (url !== undefined) return `[${label}](${url})`;

    const hashAt = target.indexOf('#');
    const file = hashAt < 0 ? target : target.slice(0, hashAt);
    const hash = hashAt < 0 ? '' : target.slice(hashAt);
    const repoPath = path.posix.normalize(path.posix.join('docs', path.posix.dirname(docsPath), file));
    if (repoPath.startsWith('../')) return match;
    if (repoPath.startsWith('docs/') && imageFile.test(repoPath)) return match;

    const line = /^#L(\d+)/.exec(hash)?.[1];
    if (sourceUrl || !line) return codeLink(label, repoPath, hash, sourceUrl);

    const place = `${repoPath}:${line}`;
    const isPlaceItself = place.endsWith(label.replace(/`/g, '').trim());
    return isPlaceItself ? sourcePlace(place, false) : `${label}${sourceMark('&nbsp;', place)}`;
}
