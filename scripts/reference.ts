// Generates the API reference: runs Doxygen with the engine's Doxyfile (XML into .cache/), then writes each module's
// reference into the content folder under modules/<id>/reference/ (an index with its coverage, and a page per class,
// enum, function group and namespace), the whole engine's overview and coverage page under reference/, and the index
// the sync reads (.cache/site-index.json).
//
//     node scripts/reference.ts
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { lastChanges } from './lib/git.ts';
import { ok, type Result } from './lib/result.ts';
import { finishRun, type RunReport } from './lib/run.ts';
import { readSettings, type Settings } from './lib/settings.ts';
import { type IndexedModule, writeSiteIndex } from './lib/site-index.ts';
import { child, type XmlNode } from './lib/xml.ts';
import { moduleCoverage, overall } from './reference/coverage.ts';
import { unknownTagsIn } from './reference/describe.ts';
import { runDoxygen } from './reference/doxygen.ts';
import { moduleStatus, readCMakeUse, readDocsIds } from './reference/engine-facts.ts';
import { loadModel, type ModuleModel } from './reference/model.ts';
import {
    classPage,
    coveragePage,
    coverageRoute,
    enumPage,
    functionPage,
    isDeprecated,
    type ModulePages,
    moduleIndexPage,
    moduleOverview,
    namespacePage,
    type PageContext,
    plainBrief,
    referenceOverviewPage,
    referenceRoute,
} from './reference/pages.ts';
import { cardsOf, symbolsOf } from './reference/symbols.ts';
import { collectUses } from './reference/uses.ts';

function writePage(contentRoot: string, route: string, page: string): void {
    const file = path.join(contentRoot, `${route}.md`);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, page);
}

function clearReference(contentRoot: string): void {
    const modules = path.join(contentRoot, 'modules');
    if (existsSync(modules)) {
        for (const id of readdirSync(modules)) {
            rmSync(path.join(modules, id, 'reference'), { recursive: true, force: true });
        }
    }

    rmSync(path.join(contentRoot, referenceRoute), { recursive: true, force: true });
}

function declarationsOf(module: ModuleModel): XmlNode[] {
    return [
        ...module.classes.flatMap((item) => [item.compound, ...item.members]),
        ...module.enums.map((item) => item.declaration),
        ...module.functionGroups.flatMap((group) => group.overloads),
        ...module.typedefs,
        ...module.variables,
        ...module.macros,
    ];
}

function indexedModule(pages: ModulePages, settings: Settings): IndexedModule {
    const { module } = pages;
    return {
        id: module.id,
        title: module.title,
        status: pages.status,
        referenceRoute: module.route,
        overview: moduleOverview(module),
        cmake: readCMakeUse(settings.engineRoot, module.codeFolder),
        classes: module.classes.map((item) => ({
            display: item.display,
            route: item.route,
            brief: plainBrief(item.compound),
            deprecated: isDeprecated(item.compound),
        })),
    };
}

function writeModulePages(contentRoot: string, pages: ModulePages, context: PageContext): number {
    const { module } = pages;
    const write = (route: string, page: string): void => writePage(contentRoot, route, page);
    write(`${module.route}/index`, moduleIndexPage(pages, context));
    for (const item of module.classes) write(item.route, classPage(item, pages, context));
    for (const item of module.enums) write(item.route, enumPage(item, pages, context));
    for (const group of module.functionGroups) write(group.route, functionPage(group, pages, context));
    for (const namespace of module.namespaces) write(namespace.route, namespacePage(namespace, pages, context));

    return 1 + module.classes.length + module.enums.length + module.functionGroups.length + module.namespaces.length;
}

/** Runs Doxygen and writes every reference page and the site index. */
export function generateReference(settings: Settings): Result<RunReport> {
    const started = Date.now();
    const doxygen = runDoxygen(settings);
    if (!doxygen.ok) return doxygen;

    const model = loadModel(doxygen.value.xmlFolder, readDocsIds(settings.engineRoot));
    if (!model.ok) return model;

    const changes = lastChanges(settings.engineRoot, ['docs', 'Framework', 'Engine', 'Tools', 'Editor']);
    const symbols = symbolsOf(model.value.modules);
    const context: PageContext = {
        engineRoot: settings.engineRoot,
        targets: model.value.targets,
        symbols,
        uses: collectUses(settings.engineRoot, settings.engineDocs),
        sourceUrl: settings.sourceUrl,
        editUrl: settings.editUrl,
        lastChanges: changes.ok ? changes.value : new Map(),
    };
    const allPages: ModulePages[] = model.value.modules.map((module) => ({
        module,
        status: moduleStatus(settings.engineDocs, module.id),
        hasManual: existsSync(path.join(settings.engineDocs, 'modules', module.id, 'index.md')),
        coverage: moduleCoverage(module),
    }));

    clearReference(settings.contentRoot);
    const pageCount = allPages.reduce((sum, pages) => sum + writeModulePages(settings.contentRoot, pages, context), 2);
    writePage(settings.contentRoot, `${referenceRoute}/index`, referenceOverviewPage(allPages));
    writePage(settings.contentRoot, coverageRoute, coveragePage(allPages));
    writeSiteIndex(settings.cacheRoot, {
        modules: allPages.map((pages) => indexedModule(pages, settings)),
        symbols,
        cards: cardsOf(model.value.modules),
    });

    const coverageLines = allPages.map((pages) => {
        const total = overall(pages.coverage.tallies);
        const counts = `${String(total.documented).padStart(5)} of ${String(total.total).padStart(5)}`;
        return `  ${pages.module.id.padEnd(20)} ${counts} documented`;
    });
    const unknownTags = new Set(
        model.value.modules
            .flatMap(declarationsOf)
            .flatMap((declaration) => [
                ...unknownTagsIn(child(declaration, 'briefdescription')),
                ...unknownTagsIn(child(declaration, 'detaileddescription')),
            ]),
    );
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    return ok({
        summary: [
            `Wrote ${pageCount} reference pages for ${allPages.length} modules in ${seconds} s:`,
            ...coverageLines,
        ],
        warnings: [
            ...doxygen.value.warnings,
            ...model.value.warnings,
            ...(changes.ok ? [] : [`No last-changed dates: ${changes.error}`]),
            ...(unknownTags.size
                ? [`Doxygen markup the converter doesn't handle yet: ${[...unknownTags].join(', ')}`]
                : []),
        ],
    });
}

if (import.meta.main) finishRun(generateReference(readSettings()));
