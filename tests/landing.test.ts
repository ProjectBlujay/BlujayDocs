// The landing pages' facts: what a demo says it shows, the code region the Features page quotes, which docs page quotes a
// demo, the modules by domain, the facts read back safely, URLs under the site's base, and the roadmap's states.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { placementOfId } from '../scripts/lib/domains.ts';
import type { IndexedModule } from '../scripts/lib/site-index.ts';
import {
    demoDescription,
    docsRoute,
    firstSentences,
    landingDemos,
    landingModules,
    quotingPages,
    regionOf,
} from '../scripts/sync/landing.ts';
import { partsOfCell, roadmapSteps, roadmapWords, stateCells, stateOfCell } from '../scripts/sync/roadmap.ts';
import { areas } from '../src/landing/areas.ts';
import { landingDataOf, noFacts, siteUrl } from '../src/landing/facts.ts';
import { platformRows, platforms, supportLabel } from '../src/landing/platforms.ts';
import { currentStep, stateCounts, stateLabel } from '../src/landing/roadmap.ts';
import { temporaryFolder, writeFiles } from './helpers.ts';

test('a demo says what it shows in its first comment at the left edge, region markers and doc comments aside', () => {
    assert.equal(
        demoDescription('// A window and its loop,\n// until it closes.\n\n// [minimal-window]\nint main();\n'),
        'A window and its loop, until it closes.',
    );
    assert.equal(
        demoDescription(
            '#include "A.h"\n\n    // Indented, so not it.\n// The triangle demo.\n//\n// Keys: q quits.\n',
        ),
        'The triangle demo.',
    );
    assert.equal(demoDescription('// [region]\n/// A doc comment.\nint x;\n'), '');
});

test('a description shortens to its first sentences', () => {
    assert.equal(firstSentences('One. Two 2.0 works. Three.', 2), 'One. Two 2.0 works.');
    assert.equal(firstSentences('Only one', 2), 'Only one');
});

test('a region is its lines, without inner markers and less the indentation they share', () => {
    const source = [
        'int before;',
        '    // [outer]',
        '    auto a = 1;',
        '    // [inner]',
        '    if (a) {',
        '        return;',
        '    }',
        '    // [/inner]',
        '    // [/outer]',
    ].join('\n');
    assert.equal(regionOf(source, 'outer'), 'auto a = 1;\nif (a) {\n    return;\n}');
    assert.equal(regionOf(source, 'missing'), '');
});

test('a demo is linked from the docs page that quotes it most, ties to the first path', () => {
    const quotes = quotingPages(
        new Map([
            ['modules/a/guides/one.md', '<!-- example: Demos/A/One/source/Main.cpp#x -->'],
            [
                'modules/a/guides/two.md',
                '<!-- example: Demos/A/One/source/Main.cpp#x -->\n<!-- example: Demos/A/One/source/Main.cpp#y -->',
            ],
            ['modules/b/index.md', '<!-- example: Demos/B/Two/source/Main.cpp#z -->'],
            ['learn/tour.md', '<!-- example: Demos/B/Two/source/Main.cpp#w -->'],
            ['contributing/README.md', '<!-- example: Demos/B/Two/source/Main.cpp#z -->'],
        ]),
    );
    assert.equal(quotes.get('Demos/A/One'), 'modules/a/guides/two.md');
    assert.equal(quotes.get('Demos/B/Two'), 'learn/tour.md');
    assert.equal(docsRoute('modules/a/guides/two.md'), 'docs/modules/a/guides/two');
    assert.equal(docsRoute('modules/b/index.md'), 'docs/modules/b');
    assert.equal(docsRoute('README.md'), 'docs');
});

const indexModule = (id: string, title: string, overview = ''): IndexedModule => ({
    id,
    title,
    status: '',
    referenceRoute: `modules/${id}/reference`,
    overview,
    cmake: { installed: false, reason: '' },
    classes: [],
});

test('modules come in the domain table’s order, a page’s summary and status over the reference’s', () => {
    const modules = landingModules(
        [indexModule('rhi', 'RHI', 'The GPU interface. More.'), indexModule('framework', 'Framework')],
        new Map([['framework', '---\ntitle: Framework\nstatus: Experimental\n---\n\nThe base library. It logs.\n']]),
    );
    assert.deepEqual(modules, [
        {
            id: 'framework',
            title: 'Framework',
            domain: 'Core',
            status: 'Experimental',
            summary: 'The base library.',
            route: 'docs/modules/framework',
        },
        {
            id: 'rhi',
            title: 'RHI',
            domain: 'Graphics',
            status: '',
            summary: 'The GPU interface.',
            route: 'docs/modules/rhi',
        },
    ]);
});

test('demos are read from the engine’s Demos/ folder, each linked to its docs or its module', (context) => {
    const engine = writeFiles(temporaryFolder(context), {
        'Demos/RHI/Triangle/source/Main.cpp':
            '#include "x.h"\n// A triangle. Drawn directly. In a window.\nint main();\n',
        'Demos/Framework/Hello/source/Main.cpp': '// The smallest program.\n',
        'Demos/Games/Blocks/source/Main.cpp': '// A small game.\n',
        'Demos/CMakeLists.txt': '',
    });
    const demos = landingDemos(engine, new Map([['Demos/Framework/Hello', 'modules/framework/index.md']]));
    assert.deepEqual(
        demos.map((demo) => [demo.module, demo.name, demo.summary, demo.route]),
        [
            ['Framework', 'Hello', 'The smallest program.', 'docs/modules/framework'],
            ['RHI', 'Triangle', 'A triangle. Drawn directly.', 'docs/modules/rhi'],
            ['Games', 'Blocks', 'A small game.', 'docs#the-demos'],
        ],
    );
    assert.deepEqual(landingDemos(path.join(engine, 'missing'), new Map()), []);
});

test('the facts read back only when they look like facts, and URLs sit under the base', () => {
    assert.equal(landingDataOf(undefined), noFacts);
    assert.equal(landingDataOf({ modules: 'no' }), noFacts);
    const facts = { modules: [], demos: [], sample: undefined, diagram: undefined, commit: undefined, roadmap: [] };
    assert.equal(landingDataOf(facts), facts);
    const { roadmap: _, ...older } = facts;
    assert.deepEqual(landingDataOf(older), facts);

    assert.equal(siteUrl('/', ''), '/');
    assert.equal(siteUrl('/', 'docs/modules/rhi'), '/docs/modules/rhi/');
    assert.equal(siteUrl('/blujay', '/features/'), '/blujay/features/');
    assert.equal(siteUrl('/blujay', 'docs#the-demos'), '/blujay/docs/#the-demos');
});

/** A roadmap page with a milestone table of as many steps as the site has words for, each in the given state. */
function roadmapPage(states: readonly string[]): string {
    const rows = states.map((state, index) => `| ${index + 1} | Step ${index + 1} | ${state} |`);
    return ['# Roadmap', '', '| Step | What | State |', '|:-:|---|---|', ...rows, '', 'After the table.', ''].join(
        '\n',
    );
}

test("a State cell's state is its first word after any emoji", () => {
    assert.equal(stateOfCell('✅ Done'), 'done');
    assert.equal(stateOfCell('✅ Built: the Editor shows it, with the MSVC build'), 'done');
    assert.equal(stateOfCell('🚧 In progress'), 'started');
    assert.equal(stateOfCell('🚧 Built, its GPU runs still to come'), 'built');
    assert.equal(stateOfCell('🚧 The mixer is built; sound files are planned'), 'started');
    assert.equal(stateOfCell('Built'), 'done');
    assert.equal(stateOfCell('📋 Planned'), 'planned');
    assert.equal(stateOfCell('❓ Maybe'), undefined);
    assert.equal(stateOfCell('Undone'), undefined);
});

test('the state cells are the first Step and State table, by step number, outside code blocks', () => {
    const fenced = ['```', '| Step | What | State |', '|---|---|---|', '| 1 | Fake | ✅ Done |', '```', ''].join('\n');
    const cells = stateCells(`${fenced}${roadmapPage(['📋 Planned', '✅ Done'])}| 9 | Not in the table | Done |\n`);
    assert.deepEqual(
        [...cells],
        [
            [1, '📋 Planned'],
            [2, '✅ Done'],
        ],
    );
    assert.equal(stateCells('# No table\n').size, 0);
});

test("the roadmap's steps take their states from the page, and warn on a missing page, count or state", () => {
    const states = roadmapWords.map((_, index) =>
        index === 0 ? '✅ Done' : index === 1 ? '🚧 In progress' : '📋 Planned',
    );
    const matched = roadmapSteps(roadmapPage(states));
    assert.deepEqual(matched.warnings, []);
    assert.deepEqual(
        matched.steps.map((step) => step.state),
        roadmapWords.map((_, index) => (index === 0 ? 'done' : index === 1 ? 'current' : 'planned')),
    );
    assert.equal(matched.steps[0]?.title, roadmapWords[0]?.title);

    const missing = roadmapSteps(undefined);
    assert.equal(missing.warnings.length, 1);
    assert.ok(missing.steps.every((step) => step.state === 'planned'));

    const short = roadmapSteps(roadmapPage(['✅ Done', '❓ Maybe']));
    assert.equal(short.warnings.length, 2);
    assert.match(short.warnings[0] ?? '', /has 2 steps/);
    assert.match(short.warnings[1] ?? '', /step 2 has a state the site doesn't know/);
    assert.deepEqual(
        short.steps.slice(0, 2).map((step) => step.state),
        ['done', 'planned'],
    );
});

test("a State cell's built and planned parts are told apart, and any other sentence gives neither", () => {
    assert.deepEqual(partsOfCell('🚧 Actions and remaps are built, for the keyboard and mouse; gamepads are planned'), {
        built: 'Actions and remaps, for the keyboard and mouse',
        left: 'gamepads',
    });
    assert.deepEqual(partsOfCell('🚧 A game can draw its UI; its own screens come with it'), {});
    assert.deepEqual(partsOfCell('📋 Planned'), {});
});

test('the current step is the first one that is not built, and only it is in progress', () => {
    const cells = ['✅ Done', '🚧 Built, its checks to come', '🚧 Begun', '🚧 Begun too'];
    const { steps } = roadmapSteps(roadmapPage(roadmapWords.map((_, index) => cells[index] ?? '📋 Planned')));
    assert.deepEqual(
        steps.slice(0, 5).map((step) => step.state),
        ['done', 'built', 'current', 'started', 'planned'],
    );
    assert.deepEqual(currentStep(steps), { number: 3, step: steps[2] });
    assert.deepEqual(stateCounts(steps.slice(0, 2)), [
        ['done', 1],
        ['built', 1],
    ]);
    assert.equal(currentStep(roadmapSteps(roadmapPage(roadmapWords.map(() => '✅ Done'))).steps), undefined);
    assert.equal(stateLabel('current'), 'In progress');
});

test('every platform has a cell in every row of the matrix, and every support level a label', () => {
    for (const row of platformRows) {
        for (const platform of platforms) assert.ok(row.cells[platform.id].text, `${row.piece} on ${platform.name}`);
    }
    for (const support of ['runs', 'pending', 'planned', 'none'] as const) assert.ok(supportLabel(support));
});

test('every area has its icon, and leads to modules of the domain table', () => {
    for (const area of areas) {
        assert.ok(
            existsSync(path.join(import.meta.dirname, '..', 'src', 'assets', 'icons', `${area.icon}.png`)),
            area.icon,
        );
        assert.ok(area.links.length > 0, area.title);
        for (const link of area.links) assert.ok(placementOfId(link.module), link.module);
    }
});
