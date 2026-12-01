// Copies the engine's docs (docs/**/*.md and their images) into the site's content folder, which is generated and
// git-ignored: the engine's docs folder is the source of truth, and pages are never edited here.
//
//     node scripts/sync.ts
//
// Each page goes through scripts/sync/page.ts. With the reference's index (.cache/site-index.json, from
// npm run reference), a module's page also gets "Using the module" and "Classes", a module with no page gets a
// generated one, and the home page gets its reader tiles and module cards.
import { copyFileSync, existsSync, type FSWatcher, mkdirSync, readdirSync, readFileSync, rmSync, watch } from 'node:fs';
import path from 'node:path';
import { headCommit, lastChanges } from './lib/git.ts';
import {
    contentPathOf,
    moduleIdOfPage,
    relativePosix,
    removeEmptyFolders,
    routeOf,
    walk,
    writeIfChanged,
} from './lib/paths.ts';
import { fail, ok, type Result } from './lib/result.ts';
import { finishRun, type RunReport } from './lib/run.ts';
import { readSettings, type Settings } from './lib/settings.ts';
import { readSiteIndex, type SiteIndex } from './lib/site-index.ts';
import { drawDiagrams, mermaidSources, withDiagrams } from './sync/diagrams.ts';
import {
    generatedLanding,
    generatedSummary,
    homePage,
    landingSections,
    type ModuleCard,
    moduleTitle,
} from './sync/generated.ts';
import { planLanding, writeLanding } from './sync/landing.ts';
import { copyLogo, logoCopies } from './sync/logo.ts';
import type { DrawnDiagram } from './sync/mermaid-renderer.ts';
import { type ConvertedPage, convertPage } from './sync/page.ts';

const imageFile = /\.(png|jpe?g|gif|svg|webp|avif)$/i;
// The generated reference lives beside the synced pages; the sync leaves it alone.
const generatedReference = /^(modules\/[^/]+\/reference|reference)\//;

/** A file the sync writes: a page's text, or an image to copy. */
type Output = { readonly text: string } | { readonly copyFrom: string };

/** The files a sync writes, by their path in the content folder, and what it tells its caller. */
export interface SyncPlan {
    readonly outputs: ReadonlyMap<string, Output>;
    readonly summary: readonly string[];
}

/** What a sync reads besides the engine's pages: the reference's index, git's dates and the drawn diagrams. */
export interface SyncInputs {
    readonly index: SiteIndex | undefined;
    readonly changes: ReadonlyMap<string, Date>;
    readonly diagrams: ReadonlyMap<string, DrawnDiagram>;
}

/** Everything a sync writes, from the engine's docs and what else it read. */
export function planSync(settings: Settings, inputs: SyncInputs): SyncPlan {
    const { index, changes, diagrams } = inputs;
    const modules = new Map((index?.modules ?? []).map((module) => [module.id, module]));
    const symbols = index?.symbols ?? {};
    const cards = index?.cards ?? {};
    const outputs = new Map<string, Output>();
    const converted = new Map<string, ConvertedPage>();

    for (const file of walk(settings.engineDocs)) {
        const docsPath = relativePosix(settings.engineDocs, file);
        const contentPath = contentPathOf(docsPath);
        if (imageFile.test(docsPath)) outputs.set(contentPath, { copyFrom: file });
        if (!docsPath.endsWith('.md')) continue;

        const page = convertPage(docsPath, readFileSync(file, 'utf8'), {
            sourceUrl: settings.sourceUrl,
            editUrl: settings.editUrl,
            symbols,
            cards,
            lastUpdated: changes.get(`docs/${docsPath}`),
        });
        const moduleId = moduleIdOfPage(contentPath);
        const module = moduleId ? modules.get(moduleId) : undefined;
        const pageText = withDiagrams(page.text, diagrams);
        const text = module ? `${pageText.trimEnd()}\n\n${landingSections(module, routeOf(contentPath))}\n` : pageText;
        converted.set(contentPath, { ...page, text: pageText });
        outputs.set(contentPath, { text });
    }

    // A module the engine's docs have no page for gets a generated one.
    for (const module of modules.values()) {
        const contentPath = `modules/${module.id}/index.md`;
        if (converted.has(contentPath)) continue;

        const title = moduleTitle(module);
        converted.set(contentPath, { title, summary: generatedSummary(module), text: '' });
        outputs.set(contentPath, { text: generatedLanding(module, title) });
    }

    const home = converted.get('index.md');
    if (home) {
        const moduleIds = [...converted.keys()].flatMap((contentPath) => moduleIdOfPage(contentPath) ?? []);
        const cards: ModuleCard[] = moduleIds.map((id) => {
            const page = converted.get(`modules/${id}/index.md`);
            return { id, title: page?.title ?? id, summary: page?.summary ?? '' };
        });
        const titles = new Map([...converted].map(([contentPath, page]) => [routeOf(contentPath), page.title]));
        outputs.set('index.md', { text: homePage(home.text, { titles, cards, hasReference: index !== undefined }) });
    }

    const pages = [...outputs.values()].filter((output) => 'text' in output).length;
    return {
        outputs,
        summary: [
            `Synced ${pages} pages and ${outputs.size - pages} images from ${settings.engineDocs}`,
            ...(index ? [] : ['No reference index yet: npm run reference adds the API reference and the class lists.']),
        ],
    };
}

/** Writes a plan into the content folder: stale files go first, and unchanged ones aren't rewritten. */
export function applySync(contentRoot: string, plan: SyncPlan): void {
    // The docs live in docs/ of the content collection; anything beside it there is left from an older layout (or a
    // dev server still running older code), and would be served at the site's root, over the landing pages.
    const collection = path.dirname(contentRoot);
    if (existsSync(collection)) {
        for (const entry of readdirSync(collection)) {
            if (entry !== path.basename(contentRoot))
                rmSync(path.join(collection, entry), { recursive: true, force: true });
        }
    }

    for (const file of walk(contentRoot)) {
        const contentPath = relativePosix(contentRoot, file);
        if (!plan.outputs.has(contentPath) && !generatedReference.test(contentPath)) rmSync(file);
    }

    removeEmptyFolders(contentRoot);

    for (const [contentPath, output] of plan.outputs) {
        const target = path.join(contentRoot, contentPath);
        mkdirSync(path.dirname(target), { recursive: true });
        if ('text' in output) writeIfChanged(target, output.text);
        else copyFileSync(output.copyFrom, target);
    }
}

/** Syncs the engine's docs into the content folder. */
export async function syncDocs(settings: Settings): Promise<Result<RunReport>> {
    if (!existsSync(settings.engineDocs)) {
        return fail(`No engine docs at ${settings.engineDocs}: set BLUJAY_ENGINE to the engine's folder.`);
    }

    const index = readSiteIndex(settings.cacheRoot);
    if (!index.ok) return index;

    const sources = walk(settings.engineDocs)
        .filter((file) => file.endsWith('.md'))
        .flatMap((file) => mermaidSources(readFileSync(file, 'utf8')));
    const diagrams = await drawDiagrams(sources, settings.cacheRoot);

    const changes = lastChanges(settings.engineRoot, ['docs']);
    const plan = planSync(settings, {
        index: index.value,
        changes: changes.ok ? changes.value : new Map(),
        diagrams: diagrams.drawings,
    });
    applySync(settings.contentRoot, plan);
    const commit = headCommit(settings.engineRoot);
    const { landing, warnings: landingWarnings } = planLanding(
        settings.engineRoot,
        index.value?.modules ?? [],
        diagrams.drawings,
        commit.ok ? commit.value : undefined,
    );
    writeLanding(settings.cacheRoot, landing);
    const logoWarnings = await copyLogo(logoCopies(settings.engineRoot, settings.siteRoot));
    return ok({
        summary: plan.summary,
        warnings: [
            ...diagrams.warnings,
            ...landingWarnings,
            ...logoWarnings,
            ...(changes.ok ? [] : [`No last-changed dates: ${changes.error}`]),
        ],
    });
}

/**
 * A task that never runs twice at once: a call while it runs asks for one more run once it ends, however many calls
 * come meanwhile.
 */
export function oneAtATime(task: () => Promise<void>): () => void {
    let running = false;
    let again = false;
    const run = (): void => {
        if (running) {
            again = true;
            return;
        }

        running = true;
        void task().finally(() => {
            running = false;
            if (again) {
                again = false;
                run();
            }
        });
    };
    return run;
}

/**
 * Re-syncs whenever a file under the engine's docs folder changes, for the dev server; reports through a callback.
 * Returns the watcher, for the caller to close with its server.
 */
export function watchEngineDocs(settings: Settings, report: (result: Result<RunReport>) => void): FSWatcher {
    // A sync that draws diagrams takes seconds; two at once would remove each other's files.
    const sync = oneAtATime(() =>
        syncDocs(settings).then(report, (error: unknown) => report(fail(`Sync failed: ${String(error)}`))),
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    return watch(settings.engineDocs, { recursive: true }, () => {
        clearTimeout(timer);
        timer = setTimeout(sync, 200);
    }).on('error', (error) => report(fail(`Stopped watching ${settings.engineDocs}: ${String(error)}`)));
}

if (import.meta.main) finishRun(await syncDocs(readSettings()));
