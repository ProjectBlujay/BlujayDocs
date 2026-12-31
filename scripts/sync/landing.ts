// The facts the landing pages show, taken from the engine when the site is synced so they can't go stale: each module
// with its title, domain, status and one-line summary; each demo with what its own comment says it shows and the docs
// page that quotes it; a real code sample from a demo; the learn tour's frame diagram; and the engine commit. Written
// to .cache/landing.json, which the pages in src/pages/ read at build time.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { placeModule, placementOfGroup, tableOrder } from '../lib/domains.ts';
import type { Commit } from '../lib/git.ts';
import { parsePage } from '../lib/markdown.ts';
import { contentPathOf, moduleIdOfPage, relativePosix, walk } from '../lib/paths.ts';
import { docsBase } from '../lib/settings.ts';
import type { IndexedModule } from '../lib/site-index.ts';
import { diagramLabel, mermaidSources } from './diagrams.ts';
import { generatedSummary, moduleTitle } from './generated.ts';
import type { DrawnDiagram } from './mermaid-renderer.ts';
import { convertPage } from './page.ts';
import { type RoadmapStep, roadmapPage, roadmapSteps } from './roadmap.ts';

/** A module as the landing pages show it. */
export interface LandingModule {
    readonly id: string;
    readonly title: string;
    readonly domain: string;
    readonly status: string;
    readonly summary: string;
    /** Its docs page's route, from the site's root ("docs/modules/application"). */
    readonly route: string;
}

/** A demo program as the landing pages show it. */
export interface LandingDemo {
    /** The module folder it's grouped under in the engine's Demos/ ("Application"). */
    readonly module: string;
    readonly name: string;
    /** What it shows, in its own words: the first paragraph of its main file's opening comment. */
    readonly description: string;
    /** Its description's first two sentences, for a card. */
    readonly summary: string;
    /** A few lines of its code: its first marked region, or its main function's opening. */
    readonly excerpt: string;
    /** The main file's path from the engine's root, or empty when it has none. */
    readonly file: string;
    /** Its source folder from the engine's root. */
    readonly folder: string;
    /** The route of the docs page that quotes it most, or its module's page. */
    readonly route: string;
}

/** A piece of a demo's code, quoted as the docs quote it. */
export interface CodeSample {
    readonly file: string;
    readonly code: string;
}

/** Everything the landing pages read. */
export interface LandingData {
    readonly modules: readonly LandingModule[];
    readonly demos: readonly LandingDemo[];
    readonly sample: CodeSample | undefined;
    readonly diagram: (DrawnDiagram & { readonly label: string; readonly route: string }) | undefined;
    readonly commit: { readonly hash: string; readonly date: string } | undefined;
    readonly roadmap: readonly RoadmapStep[];
}

/** Where the landing's facts are written. */
export function landingFile(cacheRoot: string): string {
    return path.join(cacheRoot, 'landing.json');
}

/** The demo the landing quotes, and the region of it (as the docs' `// [name]` markers mark it). */
export const sampleDemo = {
    file: 'Demos/Application/MinimalWindow/source/Main.cpp',
    region: 'minimal-window',
} as const;

/** The tour page whose first diagram the home page shows. */
export const tourPage = 'architecture/a-frame-end-to-end.md';

/**
 * What a demo's main file says it shows: the first paragraph of its first comment at the left edge, region markers
 * (`// [name]`) and doc comments (`///`) aside, its lines joined.
 */
export function demoDescription(source: string): string {
    const lines = source.replace(/\r\n/g, '\n').split('\n');
    const start = lines.findIndex((line) => /^\/\/ (?!\[)\S/.test(line));
    if (start < 0) return '';

    const paragraph: string[] = [];
    for (const line of lines.slice(start)) {
        if (!line.startsWith('//') || line.startsWith('///') || /^\/\/\s*$/.test(line)) break;
        paragraph.push(line.replace(/^\/\/ ?/, ''));
    }

    return paragraph.join(' ').trim();
}

/** A text's first sentences: a sentence ends at a period, question or exclamation mark before a capital or a digit. */
export function firstSentences(text: string, count: number): string {
    const ends = [...text.matchAll(/[.!?](?=\s+[A-Z0-9])/g)].map((match) => match.index + 1);
    const end = ends[count - 1];
    return end === undefined ? text : text.slice(0, end);
}

/** How many lines of a demo's code its card shows. */
export const excerptLines = 12;

/**
 * A few lines of a demo's code: its first marked region (as the docs quote it), or else its main function from its
 * signature on; the includes left out, and at most `count` lines, a `// ...` line ending a cut.
 */
export function demoExcerpt(source: string, count: number): string {
    const text = source.replace(/\r\n/g, '\n');
    const firstRegion = /^\s*\/\/ \[([\w-]+)\]\s*$/m.exec(text)?.[1];
    const region = firstRegion === undefined ? '' : regionOf(text, firstRegion);
    const lines = region ? region.split('\n') : text.split('\n');
    const start = region ? 0 : lines.findIndex((line) => /^(auto|int)\s+(Blu::)?[Mm]ain\s*\(/.test(line));
    if (start < 0) return '';

    const code = lines.slice(start).filter((line) => !/^\s*#include\b/.test(line));
    const firstCode = code.findIndex((line) => line.trim() !== '');
    const body = code.slice(Math.max(firstCode, 0));
    if (body.length <= count) return body.join('\n').trimEnd();

    return [...body.slice(0, count), '// ...'].join('\n');
}

/**
 * The lines of a marked region of a source file (between `// [name]` and `// [/name]`), without the markers of the
 * regions inside it and less the indentation they share, as the docs quote it. Empty when the file has no such region.
 */
export function regionOf(source: string, name: string): string {
    const lines = source.replace(/\r\n/g, '\n').split('\n');
    const start = lines.findIndex((line) => line.trim() === `// [${name}]`);
    const end = lines.findIndex((line) => line.trim() === `// [/${name}]`);
    if (start < 0 || end <= start) return '';

    const body = lines.slice(start + 1, end).filter((line) => !/^\s*\/\/ \[\/?[\w-]+\]\s*$/.test(line));
    const indent = Math.min(...body.filter((line) => line.trim()).map((line) => /^ */.exec(line)?.[0].length ?? 0));
    return body
        .map((line) => line.slice(Number.isFinite(indent) ? indent : 0))
        .join('\n')
        .trim();
}

/** Each demo folder (Demos/<Module>/<Demo>/) the docs quote, and the docs page that quotes it most. */
export function quotingPages(pages: ReadonlyMap<string, string>): Map<string, string> {
    const counts = new Map<string, Map<string, number>>();
    for (const [docsPath, text] of pages) {
        for (const match of text.matchAll(/<!-- example: (Demos\/[\w-]+\/[\w-]+)\//g)) {
            const folder = match[1] ?? '';
            const byPage = counts.get(folder) ?? new Map<string, number>();
            byPage.set(docsPath, (byPage.get(docsPath) ?? 0) + 1);
            counts.set(folder, byPage);
        }
    }

    // Most quotes win; between equals, the page that comes first by its path.
    return new Map(
        [...counts].map(([folder, byPage]) => {
            const [best = ''] = [...byPage].sort(
                ([firstPath, first], [secondPath, second]) => second - first || firstPath.localeCompare(secondPath),
            )[0] ?? [''];
            return [folder, best];
        }),
    );
}

/** A docs page's route from the site's root, for a path under the engine's docs/. */
export function docsRoute(docsPath: string): string {
    return `${docsBase}/${docsPath.replace(/(^|\/)(README|index)\.md$/i, '').replace(/\.md$/, '')}`.replace(/\/$/, '');
}

/** The modules the docs have a page for, by domain and in the table's order. */
export function landingModules(
    indexModules: readonly IndexedModule[],
    manualPages: ReadonlyMap<string, string>,
): LandingModule[] {
    const ids = new Set([...indexModules.map((module) => module.id), ...manualPages.keys()]);
    const indexed = new Map(indexModules.map((module) => [module.id, module]));
    const modules = [...ids].map((id): LandingModule => {
        const module = indexed.get(id);
        const manual = manualPages.get(id);
        const page = manual === undefined ? undefined : parsePage(manual);
        const converted = manual === undefined ? undefined : convertPage(`modules/${id}/index.md`, manual, noLinks);
        const title = converted?.title ?? (module ? moduleTitle(module) : id);
        return {
            id,
            title,
            domain: placeModule(id, title).domain,
            status: page?.fields.get('status') ?? module?.status ?? '',
            summary: converted?.summary ?? (module ? generatedSummary(module) : ''),
            route: `${docsBase}/modules/${id}`,
        };
    });

    return modules.sort((first, second) => tableOrder(first.id) - tableOrder(second.id));
}

const noLinks = { sourceUrl: '', editUrl: '', symbols: {}, cards: {}, lastUpdated: undefined } as const;

/** The demos under the engine's Demos/ folder, each with its description and docs page. */
export function landingDemos(engineRoot: string, quotes: ReadonlyMap<string, string>): LandingDemo[] {
    const demosRoot = path.join(engineRoot, 'Demos');
    if (!existsSync(demosRoot)) return [];

    return readdirSync(demosRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .flatMap((group) =>
            readdirSync(path.join(demosRoot, group.name), { withFileTypes: true })
                .filter((entry) => entry.isDirectory())
                .map((demo): LandingDemo => {
                    const folder = `Demos/${group.name}/${demo.name}`;
                    const main = walk(path.join(engineRoot, folder, 'source')).find((file) =>
                        /[\\/]main\.(cpp|mm)$/i.test(file),
                    );
                    const quotedBy = quotes.get(folder);
                    // A group that isn't a module (Games) has no module page; the docs' home lists every demo.
                    const moduleId = placementOfGroup(group.name)?.entry.id;
                    const source = main ? readFileSync(main, 'utf8') : '';
                    const description = demoDescription(source);
                    return {
                        module: group.name,
                        name: demo.name,
                        description,
                        summary: firstSentences(description, 2),
                        excerpt: demoExcerpt(source, excerptLines),
                        file: main ? relativePosix(engineRoot, main) : '',
                        folder,
                        route: quotedBy ? docsRoute(quotedBy) : moduleId ? `${docsBase}/modules/${moduleId}` : docsBase,
                    };
                }),
        )
        .sort(
            (first, second) =>
                tableOrder(placementOfGroup(first.module)?.entry.id ?? '') -
                    tableOrder(placementOfGroup(second.module)?.entry.id ?? '') ||
                first.name.localeCompare(second.name),
        );
}

/**
 * The landing's facts, from the engine's docs and demos, the reference's index and the drawn diagrams, with what the
 * sync should warn about.
 */
export function planLanding(
    engineRoot: string,
    indexModules: readonly IndexedModule[],
    drawings: ReadonlyMap<string, DrawnDiagram>,
    commit: Commit | undefined,
): { readonly landing: LandingData; readonly warnings: readonly string[] } {
    const engineDocs = path.join(engineRoot, 'docs');
    const pages = new Map(
        walk(engineDocs)
            .filter((file) => file.endsWith('.md'))
            .map((file) => [relativePosix(engineDocs, file), readFileSync(file, 'utf8')] as const),
    );
    const manualPages = new Map(
        [...pages].flatMap(([docsPath, text]) => {
            const id = moduleIdOfPage(contentPathOf(docsPath));
            return id ? [[id, text] as const] : [];
        }),
    );

    const sampleFile = path.join(engineRoot, sampleDemo.file);
    const sampleCode = existsSync(sampleFile) ? regionOf(readFileSync(sampleFile, 'utf8'), sampleDemo.region) : '';
    const tour = pages.get(tourPage) ?? '';
    const [tourSource] = mermaidSources(tour);
    const drawing = tourSource === undefined ? undefined : drawings.get(tourSource);
    const headings = [...tour.slice(0, tour.indexOf('```mermaid')).matchAll(/^#{1,6}\s+(.+?)\s*$/gm)];
    const headingAbove = headings.at(-1)?.[1] ?? '';
    const roadmap = roadmapSteps(pages.get(roadmapPage));

    const landing: LandingData = {
        modules: landingModules(indexModules, manualPages),
        demos: landingDemos(engineRoot, quotingPages(pages)),
        sample: sampleCode ? { file: sampleDemo.file, code: sampleCode } : undefined,
        diagram:
            drawing && tourSource !== undefined
                ? { ...drawing, label: diagramLabel(tourSource, headingAbove), route: docsRoute(tourPage) }
                : undefined,
        commit: commit ? { hash: commit.hash, date: commit.date.toISOString().slice(0, 10) } : undefined,
        roadmap: roadmap.steps,
    };
    const diagramWarnings = landing.diagram
        ? []
        : [`The home page has no diagram: docs/${tourPage} is missing, or has no Mermaid diagram that was drawn.`];
    return { landing, warnings: [...roadmap.warnings, ...diagramWarnings] };
}

/** Writes the landing's facts where the pages read them. */
export function writeLanding(cacheRoot: string, data: LandingData): void {
    mkdirSync(cacheRoot, { recursive: true });
    writeFileSync(landingFile(cacheRoot), `${JSON.stringify(data, null, 2)}\n`);
}
