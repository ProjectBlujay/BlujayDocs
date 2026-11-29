// The sync: titles from headings, link rewriting, links into the engine's code, first-mention links, and the files a
// sync writes and removes.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type { SiteIndex } from '../scripts/lib/site-index.ts';
import { mermaidSources, withDiagrams } from '../scripts/sync/diagrams.ts';
import { convertPage, mentionLink, type PageSettings } from '../scripts/sync/page.ts';
import { applySync, planSync } from '../scripts/sync.ts';
import { temporaryFolder, testSettings, writeFiles } from './helpers.ts';

const plain: PageSettings = { sourceUrl: '', editUrl: '', symbols: {}, lastUpdated: undefined };
const symbols: PageSettings['symbols'] = {
    'Blu::Window': { route: 'modules/application/reference/classes/window', anchor: '' },
    Window: { route: 'modules/application/reference/classes/window', anchor: '' },
    'Window::Show': { route: 'modules/application/reference/classes/window', anchor: 'm-show' },
};

test('a page without front matter takes its title from its first heading, which goes', () => {
    const page = convertPage('learn/README.md', '# Learning the engine\n\nTours of the code. More.\n', plain);
    assert.equal(page.title, 'Learning the engine');
    assert.equal(page.summary, 'Tours of the code.');
    assert.equal(
        page.text,
        '---\ntitle: "Learning the engine"\ndescription: "Tours of the code."\n---\n\nTours of the code. More.\n',
    );
});

test('a page with front matter keeps it and gains its summary, last change and edit link', () => {
    const settings = {
        ...plain,
        editUrl: 'https://edit.example/blob/main',
        lastUpdated: new Date('2026-11-29T10:00:00Z'),
    };
    const page = convertPage(
        'modules/launch/index.md',
        '---\ntitle: Launch\nstatus: Beta\n---\n\n# Launch\n\nIt starts.\n',
        settings,
    );
    assert.equal(page.title, 'Launch');
    assert.match(page.text, /^---\ntitle: Launch\nstatus: Beta\ndescription: "It starts."\n/);
    assert.match(page.text, /\nlastUpdated: 2026-11-29T10:00:00.000Z\n/);
    assert.match(page.text, /\neditUrl: "https:\/\/edit.example\/blob\/main\/docs\/modules\/launch\/index.md"\n/);
    assert.doesNotMatch(page.text, /# Launch/);
});

test('links to pages become relative routes, anchors kept, READMEs their folder', () => {
    const source =
        '# Make a window\n\nSee [the loop](../concepts/the-loop.md#steps), [the docs](../../../README.md) and ' +
        '[tick](../../../learn/README.md).\n';
    const page = convertPage('modules/application/guides/make-a-window.md', source, plain);
    assert.match(page.text, /\[the loop\]\(\.\.\/\.\.\/concepts\/the-loop\/#steps\)/);
    assert.match(page.text, /\[the docs\]\(\.\.\/\.\.\/\.\.\/\.\.\/\)/);
    assert.match(page.text, /\[tick\]\(\.\.\/\.\.\/\.\.\/\.\.\/learn\/\)/);
});

test('links into the code become code text without a source browser, and links with one', () => {
    const source =
        '# Tour\n\n[Main.h:26](../../Engine/Launch/include/Blu/Launch/Main.h#L26) and [the loop](../../Editor/source/Main.cpp)\n';
    const withoutBrowser = convertPage('learn/tour.md', source, plain).text;
    assert.match(
        withoutBrowser,
        /`Engine\/Launch\/include\/Blu\/Launch\/Main.h:26` and the loop \(`Editor\/source\/Main.cpp`\)/,
    );

    const withBrowser = convertPage('learn/tour.md', source, {
        ...plain,
        sourceUrl: 'https://code.example/blob/main',
    }).text;
    assert.match(
        withBrowser,
        /\[Main.h:26\]\(https:\/\/code.example\/blob\/main\/Engine\/Launch\/include\/Blu\/Launch\/Main.h#L26\)/,
    );
});

test('images, other sites, anchors and code are left alone', () => {
    const source =
        '# Page\n\n![a](picture.png) [site](https://example.com) [here](#here) `[x](y.md)`\n\n```md\n[z](w.md)\n```\n';
    const text = convertPage('learn/page.md', source, plain).text;
    assert.match(text, /!\[a\]\(picture.png\) \[site\]\(https:\/\/example.com\) \[here\]\(#here\) `\[x\]\(y.md\)`/);
    assert.match(text, /```md\n\[z\]\(w.md\)\n```/);
});

test('the first mention of a documented name links its entry; later ones, headings and code blocks don’t', () => {
    const source =
        '# Windows\n\n## `Window`\n\nA `Window` is a `Blu::Window`; `Window::Show()` shows it. `Window` again.\n\n```cpp\nWindow w;\n```\n';
    const text = convertPage('modules/application/concepts/windows.md', source, {
        ...plain,
        symbols,
    }).text;
    assert.match(text, /## `Window`\n/);
    assert.match(text, /A \[`Window`\]\(\.\.\/\.\.\/reference\/classes\/window\/\) is a `Blu::Window`;/);
    assert.match(
        text,
        /\[`Window::Show\(\)`\]\(\.\.\/\.\.\/reference\/classes\/window\/#m-show\) shows it\. `Window` again\./,
    );
    assert.match(text, /```cpp\nWindow w;\n```/);
});

test('a name with no entry, or only an ambiguous one, isn’t linked', () => {
    assert.equal(mentionLink('Device', 'learn', symbols), undefined);
    assert.equal(mentionLink('toString', 'learn', symbols), undefined);
    assert.deepEqual(mentionLink('Blu::Window', 'learn', symbols), {
        key: 'modules/application/reference/classes/window',
        url: '../modules/application/reference/classes/window/',
    });
});

test('a Mermaid block is replaced by its drawn SVG, and stays code when it couldn’t be drawn', () => {
    const page = 'Before\n\n```mermaid\ngraph TD\n  A --> B\n```\n\nAfter\n';
    assert.deepEqual(mermaidSources(page), ['graph TD\n  A --> B']);
    assert.equal(
        withDiagrams(page, new Map([['graph TD\n  A --> B', '<svg>\n<g/>\n</svg>']])),
        'Before\n\n<div class="mermaid-diagram"><svg> <g/> </svg></div>\n\nAfter\n',
    );
    assert.equal(withDiagrams(page, new Map()), page);
});

const index: SiteIndex = {
    modules: [
        {
            id: 'application',
            title: 'Application',
            status: 'Experimental',
            referenceRoute: 'modules/application/reference',
            overview: '',
            cmake: { installed: true, target: 'Blujay::Engine::Application' },
            classes: [
                {
                    display: 'Window',
                    route: 'modules/application/reference/classes/window',
                    brief: 'A window.',
                    deprecated: false,
                },
            ],
        },
        {
            id: 'tick',
            title: 'Tick',
            status: '',
            referenceRoute: 'modules/tick/reference',
            overview: 'Runs work each frame. In stages.',
            cmake: { installed: false, reason: 'a test' },
            classes: [],
        },
    ],
    symbols,
};

test('a sync writes the pages, adds the module sections, generates missing module pages and removes stale files', (context) => {
    const root = temporaryFolder(context);
    const settings = testSettings(root);
    writeFiles(root, {
        'engine/docs/README.md':
            '---\ntitle: Docs\n---\n\nThe docs.\n\n## The modules\n\nA list.\n\n## Writing a page\n\nHow.\n',
        'engine/docs/modules/application/index.md': '---\ntitle: Application\n---\n\nWindows. A `Window` is one.\n',
        'engine/docs/modules/application/examples/MinimalWindow.cpp': 'int x;\n',
        'site/src/content/docs/old/page.md': 'stale',
        'site/src/content/docs/modules/application/reference/index.md': 'generated by the reference',
    });

    const plan = planSync(settings, { index, changes: new Map(), diagrams: new Map() });
    applySync(settings.contentRoot, plan);

    const content = (file: string): string => readFileSync(path.join(settings.contentRoot, file), 'utf8');
    assert.equal(existsSync(path.join(settings.contentRoot, 'old')), false);
    assert.equal(content('modules/application/reference/index.md'), 'generated by the reference');
    assert.equal(existsSync(path.join(settings.contentRoot, 'modules/application/examples')), false);

    const application = content('modules/application/index.md');
    assert.match(application, /A \[`Window`\]\(reference\/classes\/window\/\) is one\./);
    assert.match(
        application,
        /## Using the module\n[\s\S]*target_link_libraries\(<your target> PRIVATE Blujay::Engine::Application\)/,
    );
    assert.match(application, /## Classes\n[\s\S]*\| \[`Window`\]\(reference\/classes\/window\/\) \| A window\. \|/);

    const tick = content('modules/tick/index.md');
    assert.match(tick, /^---\ntitle: "Tick"\ndescription: "Runs work each frame\."\n---/);
    assert.doesNotMatch(tick, /Using the module/);

    const home = content('index.md');
    assert.doesNotMatch(home, /## The modules/);
    assert.match(home, /<div class="reader-tiles">/);
    assert.match(
        home,
        /## Modules\n\n### Core\n\n<div class="module-cards"><a class="module-card" href="modules\/application\/">/,
    );
    assert.match(home, /## Writing a page/);
    assert.deepEqual(plan.summary, [`Synced 3 pages and 0 images from ${settings.engineDocs}`]);
});
