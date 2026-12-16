// The site's structure: the sidebar's domain table and order (and its "Other" warning), the banner's breadcrumbs,
// the sidebar trimming per page, the home page's tiles, and the module ids the table and its fallback give.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StarlightRouteData } from '@astrojs/starlight/route-data';
import { fallbackModuleId, placeModule, placementOfGroup } from '../scripts/lib/domains.ts';
import { planSidebar } from '../scripts/sidebar.ts';
import { homeTiles } from '../scripts/sync/generated.ts';
import { bannerSummary } from '../src/banner.ts';
import { breadcrumbsOf } from '../src/breadcrumbs.ts';
import { trimmedSidebar, trimReferences } from '../src/routeData.ts';
import { temporaryFolder, writeFiles } from './helpers.ts';

type Entry = StarlightRouteData['sidebar'][number];

const page = (title: string): string => `---\ntitle: "${title}"\n---\n\nText.\n`;

test('the sidebar groups modules by domain, each in a fixed order, and puts an unknown module under Other with a warning', (context) => {
    const content = writeFiles(temporaryFolder(context), {
        'architecture/a-frame-end-to-end.md': page('A frame, end to end'),
        'contributing/index.md': page('Contributing'),
        'modules/application/index.md': page('Application'),
        'modules/application/guides/make-a-window.md': page('Make a window'),
        'modules/application/tutorials/your-first-window.md': page('Your first window'),
        'modules/application/concepts/windows.md': page('Windows'),
        'modules/application/reference/index.md': page('Application API reference'),
        'modules/application/reference/classes/window.md': page('Blu::Window'),
        'modules/renderer/index.md': page('Renderer'),
        'modules/renderer-raster/index.md': page('Renderer Raster'),
        'modules/gizmos/index.md': page('Gizmos'),
        'reference/index.md': page('API reference'),
    });

    const plan = planSidebar(content);
    assert.deepEqual(plan.warnings, [
        "Module Gizmos (modules/gizmos) isn't in scripts/lib/domains.ts: the sidebar puts it under Other.",
    ]);

    const [home, architecture, modules, contributing, reference] = plan.sidebar;
    assert.deepEqual(home, { label: 'Docs home', link: '/docs/' });
    assert.equal(typeof architecture === 'object' && 'label' in architecture ? architecture.label : '', 'Architecture');
    assert.equal(typeof contributing === 'object' && 'label' in contributing ? contributing.label : '', 'Contributing');
    assert.ok(typeof reference === 'object' && 'label' in reference && reference.label === 'Reference');
    assert.ok(typeof modules === 'object' && 'items' in modules);

    const labels = (items: readonly unknown[]): string[] =>
        items.map((item) => (typeof item === 'object' && item && 'label' in item ? String(item.label) : ''));
    assert.deepEqual(labels(modules.items), ['Core', 'Graphics', 'Other']);

    const core = modules.items[0];
    assert.ok(typeof core === 'object' && 'items' in core);
    const application = core.items[0];
    assert.ok(typeof application === 'object' && 'items' in application);
    assert.deepEqual(labels(application.items), ['Overview', 'Tutorials', 'Concepts', 'Guides', 'Reference']);

    // Starlight names pages by their path in the content collection, where the docs sit in docs/.
    assert.deepEqual(application.items[0], { label: 'Overview', slug: 'docs/modules/application' });
    assert.deepEqual(application.items[3], {
        label: 'Guides',
        collapsed: false,
        items: [{ autogenerate: { directory: 'docs/modules/application/guides' } }],
    });

    const graphics = modules.items[1];
    assert.ok(typeof graphics === 'object' && 'items' in graphics);
    const renderer = graphics.items[0];
    assert.ok(typeof renderer === 'object' && 'items' in renderer);
    assert.deepEqual(labels(renderer.items), ['Overview', 'Raster']);
});

test('the domain table names its modules, and a module it doesn’t name gets a kebab-case id under Other', () => {
    assert.equal(placementOfGroup('BluImGui')?.entry.id, 'blu-imgui');
    assert.equal(placementOfGroup('Renderer_Raster')?.parent?.id, 'renderer');
    assert.equal(fallbackModuleId('SystemInfo'), 'system-info');
    assert.equal(fallbackModuleId('Tools_ShaderTool'), 'shader-tool');
    assert.equal(fallbackModuleId('RHIExtras'), 'rhi-extras');
    assert.equal(placeModule('gizmos', 'Gizmos').domain, 'Other');
});

const link = (label: string, href: string, isCurrent = false): Entry => ({
    type: 'link',
    label,
    href,
    isCurrent,
    badge: undefined,
    attrs: {},
});
const group = (label: string, entries: Entry[]): Entry => ({
    type: 'group',
    label,
    entries,
    collapsed: false,
    badge: undefined,
});

const sidebar: Entry[] = [
    link('Home', '/'),
    group('Modules', [
        group('Core', [
            group('Application', [
                link('Overview', '/modules/application/'),
                group('Guides', [link('Make a window', '/modules/application/guides/make-a-window/', true)]),
                group('Reference', [
                    link('Overview', '/modules/application/reference/'),
                    group('Classes', [link('Window', '/modules/application/reference/classes/window/')]),
                ]),
            ]),
            group('Framework', [
                link('Overview', '/modules/framework/'),
                group('Reference', [
                    link('Overview', '/modules/framework/reference/'),
                    group('Classes', [link('Logger', '/modules/framework/reference/classes/logger/')]),
                ]),
            ]),
        ]),
    ]),
];

test('breadcrumbs follow the tree, link each group’s first page and leave out the domain', () => {
    assert.deepEqual(breadcrumbsOf(sidebar, '/'), [
        { label: 'Docs', href: '/' },
        { label: 'Modules', href: '/#the-modules' },
        { label: 'Application', href: '/modules/application/' },
        { label: 'Guides', href: '/modules/application/guides/make-a-window/' },
    ]);
    assert.deepEqual(breadcrumbsOf([link('Home', '/', true)], '/'), []);
});

test('a module’s reference lists its pages only on that module’s pages', () => {
    const trimmed = sidebar.map((entry) => trimReferences(entry, '/modules/application/guides/make-a-window/'));
    const flat = (entries: readonly Entry[]): string[] =>
        entries.flatMap((entry) => (entry.type === 'link' ? [entry.href] : flat(entry.entries)));
    assert.ok(flat(trimmed).includes('/modules/application/reference/classes/window/'));
    assert.equal(flat(trimmed).includes('/modules/framework/reference/classes/logger/'), false);
    assert.ok(flat(trimmed).includes('/modules/framework/reference/'));
});

test('the sidebar finds the current page however deep it is, and with none trims every reference', () => {
    const flat = (entries: readonly Entry[]): string[] =>
        entries.flatMap((entry) => (entry.type === 'link' ? [entry.href] : flat(entry.entries)));
    assert.deepEqual(
        flat(trimmedSidebar(sidebar)),
        flat(sidebar.map((entry) => trimReferences(entry, '/modules/application/guides/make-a-window/'))),
    );
    assert.ok(flat(trimmedSidebar(sidebar)).includes('/modules/application/reference/classes/window/'));

    const unmarked = (entry: Entry): Entry =>
        entry.type === 'link' ? { ...entry, isCurrent: false } : { ...entry, entries: entry.entries.map(unmarked) };
    const trimmed = flat(trimmedSidebar(sidebar.map(unmarked)));
    assert.equal(trimmed.includes('/modules/application/reference/classes/window/'), false);
    assert.ok(trimmed.includes('/modules/application/reference/'));
});

test('the home page’s tiles link only pages that exist, and a "Coming from" tile only when there is such a page', () => {
    const titles = new Map([
        ['architecture/a-frame-end-to-end', 'A frame, end to end'],
        ['modules/framework', 'Framework'],
    ]);
    const tiles = homeTiles({ titles, cards: [], hasReference: false }, new Set(['writing-a-page']));
    assert.deepEqual(
        tiles.map((tile) => tile.title),
        ['New to Blujay', 'Use a module', 'Work on the engine'],
    );
    assert.deepEqual(tiles[0]?.links, [{ label: 'A frame, end to end', route: 'architecture/a-frame-end-to-end' }]);

    const withUnreal = new Map([...titles, ['coming-from/unreal', 'Coming from Unreal']]);
    const comingFrom = homeTiles({ titles: withUnreal, cards: [], hasReference: true }, new Set(['writing-a-page']));
    assert.equal(comingFrom[1]?.title, 'Coming from Unreal or Unity');
    assert.ok(comingFrom.some((tile) => tile.title === 'Look up the API'));
});

test('the banner shows a page\u2019s own description, never an excerpt of its first sentence', () => {
    assert.equal(bannerSummary({ description: 'Its own words.' }), 'Its own words.');
    assert.equal(bannerSummary({ description: 'The first sentence.', excerpt: true }), undefined);
    assert.equal(bannerSummary({}), undefined);
    assert.equal(bannerSummary({ description: '' }), undefined);
});
