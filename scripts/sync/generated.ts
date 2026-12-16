// What the sync adds to the engine's pages, all of it generated: a module page's "Using the module" and "Classes"
// sections, a landing page for a module with no page of its own, and the home page's tiles and module cards around
// the engine's docs/README.md.
import { domains, otherDomain, placeModule, tableOrder } from '../lib/domains.ts';
import { escapeHtml, fence, firstSentence, formatFrontMatter, plainText } from '../lib/markdown.ts';
import { relativeUrl } from '../lib/paths.ts';
import type { IndexedModule } from '../lib/site-index.ts';

/** A module as the home page's cards show it. */
export interface ModuleCard {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
}

/** The sections appended to a module's page: how to link it, and its classes. */
export function landingSections(module: IndexedModule, route: string): string {
    const sections: string[] = [];
    if (module.cmake.installed) {
        sections.push(
            '## Using the module',
            "A game built on an installed engine finds the engine's package and links the module's target:",
            fence('cmake', [
                'find_package(BlujayEngine CONFIG REQUIRED)',
                `target_link_libraries(<your target> PRIVATE ${module.cmake.target})`,
            ]),
        );
    }

    if (module.classes.length) {
        const rows = module.classes.map((item) => {
            const badge = item.deprecated ? '<span class="badge-deprecated">Deprecated</span> ' : '';
            const name = `[\`${item.display}\`](${relativeUrl(route, item.route)})`;
            return `| ${name} | ${(badge + item.brief).replace(/\|/g, '\\|')} |`;
        });
        sections.push(
            '## Classes',
            'Every class and struct of the module, ' +
                `from [its API reference](${relativeUrl(route, module.referenceRoute)}).`,
            ['| Class | Description |', '| --- | --- |', ...rows].join('\n'),
        );
    }

    return sections.join('\n\n');
}

/** A module's title as cards and pages show it: a submodule's with its parent's ("Renderer Raster"). */
export function moduleTitle(module: { readonly id: string; readonly title: string }): string {
    const placement = placeModule(module.id, module.title);
    return placement.parent ? `${placement.parent.title} ${placement.entry.title}` : module.title;
}

/** A module's one-line summary when it has no page of its own. */
export function generatedSummary(module: IndexedModule): string {
    return firstSentence(module.overview) || `The API of the ${module.title} module.`;
}

/** The landing page of a module the engine's docs have no page for. */
export function generatedLanding(module: IndexedModule, title: string): string {
    const route = `modules/${module.id}`;
    const parts = [
        formatFrontMatter({
            title,
            description: generatedSummary(module),
            excerpt: firstSentence(module.overview) ? true : undefined,
            status: module.status || undefined,
        }),
        module.overview,
        `The module has no hand-written pages yet. Its [API reference](${relativeUrl(route, module.referenceRoute)}) ` +
            'covers every public class and function.',
        landingSections(module, route),
    ];
    return `${parts.filter(Boolean).join('\n\n')}\n`;
}

/** A tile on the home page: who it's for, and links that exist. */
interface Tile {
    readonly title: string;
    readonly text: string;
    readonly links: readonly { readonly label: string; readonly route: string; readonly hash?: string }[];
}

function tileHtml(tile: Tile): string {
    const links = tile.links
        .map(
            (link) =>
                `<li><a href="${relativeUrl('', link.route, link.hash ?? '')}">${escapeHtml(link.label)}</a></li>`,
        )
        .join('');
    const heading = `<h3>${escapeHtml(tile.title)}</h3>`;
    return `<div class="reader-tile">${heading}<p>${escapeHtml(tile.text)}</p><ul>${links}</ul></div>`;
}

/** What the home page knows of the site: its routes and their titles, and the modules' cards. */
export interface HomeSite {
    readonly titles: ReadonlyMap<string, string>;
    readonly cards: readonly ModuleCard[];
    readonly hasReference: boolean;
}

function existing(site: HomeSite, routes: readonly string[]): { label: string; route: string }[] {
    return routes.flatMap((route) => {
        const title = site.titles.get(route);
        return title ? [{ label: title, route }] : [];
    });
}

/** A heading's anchor as Starlight makes it: lowercase words joined by hyphens, punctuation dropped. */
export function headingAnchor(heading: string): string {
    return heading
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s-]/gu, '')
        .replace(/\s/g, '-');
}

/** The home page's reader tiles, each with only the links whose pages (and anchors on the home page) exist. */
export function homeTiles(site: HomeSite, homeAnchors: ReadonlySet<string>): Tile[] {
    const routes = [...site.titles.keys()];
    const comingFrom = routes.filter((route) => /(^|\/)[^/]*(unreal|unity)[^/]*$/.test(route));
    const tiles: Tile[] = [
        {
            title: 'New to Blujay',
            text: 'Start with the tour of one frame, then make a window of your own.',
            links: existing(site, [
                'architecture/a-frame-end-to-end',
                'modules/launch',
                'modules/application/tutorials/your-first-window',
            ]),
        },
        {
            title: 'Use a module',
            text: 'Each module has an overview, concepts, guides and its classes.',
            links: [
                { label: 'All modules', route: '', hash: '#the-modules' },
                ...existing(site, ['modules/framework', 'modules/application', 'modules/blu-imgui']),
            ],
        },
        {
            title: 'Look up the API',
            text: "Every class and function, generated from the headers' doc comments.",
            links: site.hasReference
                ? [
                      { label: 'API reference', route: 'reference' },
                      { label: 'Coverage', route: 'reference/coverage' },
                  ]
                : [],
        },
        {
            title: 'Work on the engine',
            text: 'How the modules work inside, and how the docs are written.',
            links: [
                ...existing(
                    site,
                    routes.filter((route) => /\/internals\//.test(route)),
                ),
                ...existing(site, ['learn']),
                ...(homeAnchors.has('writing-a-page')
                    ? [{ label: 'Writing a page', route: '', hash: '#writing-a-page' }]
                    : []),
            ],
        },
    ];

    if (comingFrom.length) {
        tiles.splice(1, 0, {
            title: 'Coming from Unreal or Unity',
            text: 'Their words, mapped to Blujay’s.',
            links: existing(site, comingFrom),
        });
    }

    return tiles.filter((tile) => tile.links.length > 0);
}

/** The modules as cards, grouped by domain. */
export function moduleCards(cards: readonly ModuleCard[]): string {
    const sections = [...domains.map((domain) => domain.name), otherDomain].flatMap((domainName) => {
        const inDomain = cards
            .filter((card) => placeModule(card.id, card.title).domain === domainName)
            .sort((first, second) => tableOrder(first.id) - tableOrder(second.id));
        if (inDomain.length === 0) return [];

        const html = inDomain
            .map(
                (card) =>
                    `<a class="module-card" href="${relativeUrl('', `modules/${card.id}`)}">` +
                    `<strong>${escapeHtml(card.title)}</strong><span>${escapeHtml(plainText(card.summary))}</span></a>`,
            )
            .join('');
        return [`### ${domainName}`, `<div class="module-cards">${html}</div>`];
    });

    // Named as the README's own list was, so a link to its #the-modules anchor lands on the cards.
    return ['## The modules', ...sections].join('\n\n');
}

/**
 * The home page: the README's opening, the reader tiles, the modules' cards, then the README's other sections. Its
 * "The modules" section goes, since the cards list every module.
 */
export function homePage(convertedReadme: string, site: HomeSite): string {
    const frontMatterEnd = convertedReadme.indexOf('\n---\n', 4) + '\n---\n'.length;
    const frontMatter = convertedReadme.slice(0, frontMatterEnd);
    const sections = convertedReadme.slice(frontMatterEnd).split(/\n(?=## )/);
    const [opening = '', ...rest] = sections;
    const kept = rest.filter((section) => !/^## The modules\s*\n/.test(section));
    const anchors = new Set(kept.map((section) => headingAnchor(/^## (.+)/.exec(section)?.[1] ?? '')));
    const tiles = `<div class="reader-tiles">${homeTiles(site, anchors).map(tileHtml).join('')}</div>`;
    const parts = [frontMatter.trimEnd(), opening.trim(), tiles, moduleCards(site.cards)];

    return `${[...parts, ...kept.map((section) => section.trim())].join('\n\n')}\n`;
}
