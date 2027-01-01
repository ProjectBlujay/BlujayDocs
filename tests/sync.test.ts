// The sync: titles from headings, link rewriting, links into the engine's code, first-mention links, and the files a
// sync writes and removes.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type { SiteIndex } from '../scripts/lib/site-index.ts';
import { generatedLanding } from '../scripts/sync/generated.ts';
import { apiLink, convertPage, mentionLink, type PageSettings } from '../scripts/sync/page.ts';
import { applySync, oneAtATime, planSync } from '../scripts/sync.ts';
import { temporaryFolder, testSettings, writeFiles } from './helpers.ts';

const plain: PageSettings = { sourceUrl: '', editUrl: '', symbols: {}, cards: {}, lastUpdated: undefined };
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
        '---\ntitle: "Learning the engine"\ndescription: "Tours of the code."\nexcerpt: true\n---\n\nTours of the code. More.\n',
    );
});

test('a page’s own description is its summary, not marked an excerpt', () => {
    const page = convertPage(
        'learn/page.md',
        '---\ntitle: Page\ndescription: Its own words.\n---\n\nFirst. Second.\n',
        plain,
    );
    assert.equal(page.summary, 'Its own words.');
    assert.equal(page.text, '---\ntitle: Page\ndescription: Its own words.\n---\n\nFirst. Second.\n');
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

test('a reference link’s definition becomes a relative route, and one to another site stays', () => {
    const source =
        '# Handle input\n\nSwitch to [Relative mode][modes].\n\n' +
        '[modes]: ../concepts/windows.md#mouse-modes\n[site]: https://example.com/a.md\n';
    const page = convertPage('modules/application/guides/handle-input.md', source, plain);
    assert.match(page.text, /^\[modes\]: \.\.\/\.\.\/concepts\/windows\/#mouse-modes$/m);
    assert.match(page.text, /^\[site\]: https:\/\/example\.com\/a\.md$/m);
});

test('a link whose text wraps onto the next line is still rewritten, and a table row stays its own block', () => {
    const source =
        '# Testing\n\nSee [Downloads, and building\noffline](building.md#offline) first.\n\n' +
        '| A | [one](building.md) |\n| `x | y` [two](testing.md) |\n';
    const page = convertPage('testing.md', source, plain);
    assert.match(page.text, /\[Downloads, and building\noffline\]\(\.\.\/building\/#offline\)/);
    assert.match(page.text, /\[one\]\(\.\.\/building\/\)/);
    assert.match(page.text, /\[two\]\(\.\/\)/);
});

test('links into the code become code text without a source browser, and links with one', () => {
    const source =
        '# Tour\n\n[Main.h:26](../../Engine/Launch/include/Blu/Launch/Main.h#L26) and [the loop](../../Editor/source/Main.cpp)\n';
    const withoutBrowser = convertPage('learn/tour.md', source, plain).text;
    assert.match(
        withoutBrowser,
        /data-source="Engine\/Launch\/include\/Blu\/Launch\/Main.h:26"[^>]*><code>Main.h:26<\/code><\/button> and the loop \(`Editor\/source\/Main.cpp`\)/,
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

test('a place in the code that only stands in brackets becomes a mark, and its brackets go with it', () => {
    const source =
        '# Tour\n\n**The loop**\n([Run.cpp:5](../../Editor/source/Run.cpp#L5)) runs. It fits\n' +
        '([:9](../../Editor/source/Run.cpp#L9), `Fit`): all. See ([Run.cpp:7](../../Editor/source/Run.cpp#L7) too) and ' +
        '[the end](../../Editor/source/Run.cpp#L8).\n\n([Run.cpp:4](../../Editor/source/Run.cpp#L4)). Then\n';
    const text = convertPage('learn/tour.md', source, plain).text.replace(
        /<button type="button" class="source-place( is-mark)?" data-source="([^"]*)" aria-label="Copy \2">(.*?)<\/button>/g,
        (_match, mark: string | undefined, place: string, shown: string) => `{${mark ? 'mark' : shown} ${place}}`,
    );
    assert.ok(
        text.endsWith(
            '**The loop**<span class="source-hold">&nbsp;{mark Editor/source/Run.cpp:5}</span> runs. It fits\n' +
                '<span class="source-hold">({mark Editor/source/Run.cpp:9}</span>&nbsp;`Fit`): all. See (' +
                '{<code>Run.cpp:7</code> Editor/source/Run.cpp:7} too) and ' +
                'the end<span class="source-hold">&nbsp;{mark Editor/source/Run.cpp:8}</span>.\n\n(' +
                '{<code>Run.cpp:4</code> Editor/source/Run.cpp:4}). Then\n',
        ),
        text,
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
        target: { route: 'modules/application/reference/classes/window', anchor: '' },
    });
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
    cards: {},
};

test('a sync writes the pages, adds the module sections, generates missing module pages and removes stale files', (context) => {
    const root = temporaryFolder(context);
    const settings = testSettings(root);
    writeFiles(root, {
        'engine/docs/README.md':
            '---\ntitle: Docs\n---\n\nThe docs.\n\n## The modules\n\nA list.\n\n## Writing a page\n\nHow.\n',
        'engine/docs/modules/application/index.md': '---\ntitle: Application\n---\n\nWindows. A `Window` is one.\n',
        'engine/docs/modules/application/examples/MinimalWindow.cpp': 'int x;\n',
        'site/src/content/docs/docs/old/page.md': 'stale',
        'site/src/content/docs/docs/modules/application/reference/index.md': 'generated by the reference',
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
    assert.match(tick, /^---\ntitle: "Tick"\ndescription: "Runs work each frame\."\nexcerpt: true\n---/);
    assert.doesNotMatch(tick, /Using the module/);

    const home = content('index.md');
    assert.doesNotMatch(home, /A list\./);
    assert.match(home, /<div class="reader-tiles">/);
    assert.match(
        home,
        /## The modules\n\n### Core\n\n<div class="module-cards"><a class="module-card" href="modules\/application\/">/,
    );
    assert.match(home, /## Writing a page/);
    assert.deepEqual(plan.summary, [`Synced 3 pages and 0 images from ${settings.engineDocs}`]);
});

test('a module page written as README.md gets its sections, and the home page keeps its drawn diagram', (context) => {
    const root = temporaryFolder(context);
    const settings = testSettings(root);
    const diagram = 'graph TD\n  A --> B';
    writeFiles(root, {
        'engine/docs/README.md': `---\ntitle: Docs\n---\n\nThe docs.\n\n\`\`\`mermaid\n${diagram}\n\`\`\`\n`,
        'engine/docs/modules/application/README.md': '---\ntitle: Application\n---\n\nWindows.\n',
    });
    const drawing = { svg: '<svg viewBox="0 0 10 10"></svg>', width: 10, height: 10 };

    const plan = planSync(settings, { index, changes: new Map(), diagrams: new Map([[diagram, drawing]]) });
    const text = (contentPath: string): string => {
        const output = plan.outputs.get(contentPath);
        return output && 'text' in output ? output.text : '';
    };
    assert.match(text('modules/application/index.md'), /## Using the module/);
    assert.match(text('index.md'), /<figure class="diagram"/);
    assert.doesNotMatch(text('index.md'), /```mermaid/);
});

test('a sync removes a stale image and every folder it leaves empty, however deep', (context) => {
    const root = temporaryFolder(context);
    const settings = testSettings(root);
    writeFiles(root, {
        'engine/docs/README.md': '# Docs\n\nThe docs.\n',
        'site/src/content/docs/docs/modules/old/images/deep/shot.png': 'png',
        'site/src/content/docs/docs/modules/old/reference/index.md': 'generated by the reference',
    });

    applySync(settings.contentRoot, planSync(settings, { index: undefined, changes: new Map(), diagrams: new Map() }));
    assert.equal(existsSync(path.join(settings.contentRoot, 'modules/old/images')), false);
    assert.ok(existsSync(path.join(settings.contentRoot, 'modules/old/reference/index.md')));
    assert.ok(existsSync(path.join(settings.contentRoot, 'index.md')));
});

test('a task asked for while it runs runs once more after it, never twice at once', async () => {
    const finishes: (() => void)[] = [];
    let running = 0;
    let most = 0;
    let runs = 0;
    const run = oneAtATime(async () => {
        runs++;
        running++;
        most = Math.max(most, running);
        await new Promise<void>((resolve) => finishes.push(resolve));
        running--;
    });
    const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

    run();
    run();
    run();
    assert.equal(runs, 1);

    finishes.shift()?.();
    await settle();
    assert.equal(runs, 2);

    finishes.shift()?.();
    await settle();
    assert.equal(runs, 2);
    assert.equal(most, 1);
});

test('a first mention with a hover card carries the card’s data, escaped; one without stays a Markdown link', () => {
    const card = { signature: 'class Blu::Window', brief: 'A window, <made> by "MakeWindow".', module: 'Application' };
    const settings: PageSettings = {
        ...plain,
        symbols,
        cards: { 'modules/application/reference/classes/window#': card },
    };
    const text = convertPage('learn/page.md', '# Page\n\nA `Window` and `Window::Show()`.\n', settings).text;
    assert.match(
        text,
        /A <a href="\.\.\/\.\.\/modules\/application\/reference\/classes\/window\/" class="api-link" data-api-signature="class Blu::Window" data-api-brief="A window, &lt;made&gt; by &quot;MakeWindow&quot;\." data-api-module="Application"><code>Window<\/code><\/a> and \[`Window::Show\(\)`\]/,
    );
    assert.match(
        apiLink('x/', 'f', { signature: 'void f();\nint g();', brief: '', module: 'M' }),
        /void f\(\);&#10;int g\(\);/,
    );
});

test('a description that only repeats the first sentence is marked an excerpt, so the banner doesn’t show it twice', () => {
    const page = convertPage('learn/page.md', '---\ntitle: Page\ndescription: First.\n---\n\nFirst. Second.\n', plain);
    assert.equal(page.text, '---\ntitle: Page\ndescription: First.\nexcerpt: true\n---\n\nFirst. Second.\n');
});

test('a generated landing whose overview has no first sentence isn’t marked an excerpt', () => {
    const tick = { ...(index.modules[1] ?? assert.fail()), overview: '```cpp\nint x;\n```' };
    assert.doesNotMatch(generatedLanding(tick, 'Tick'), /excerpt/);
    assert.match(generatedLanding({ ...tick, overview: 'Runs work. More.' }, 'Tick'), /\nexcerpt: true\n/);
});

test('a card’s "|" is escaped, so a first mention in a table cell keeps the row whole', () => {
    const link = apiLink('x/', 'operator|=', {
        signature: 'Flags& operator|=(Flags other);',
        brief: '|a - b|',
        module: 'M',
    });
    assert.doesNotMatch(link.replace(/<code>.*<\/code>/, ''), /\|/);
    assert.match(link, /data-api-signature="Flags&amp; operator&#124;=\(Flags other\);"/);
});

test('no name is linked inside a fence that opens on a list item, and the text after it still is', () => {
    const settings: PageSettings = { ...plain, symbols };
    const text = convertPage(
        'learn/page.md',
        '# Page\n\n1. ```cpp\n   `Window`\n   ```\n\nA `Window`.\n',
        settings,
    ).text;
    assert.match(text, /1\. ```cpp\n {3}`Window`\n {3}```\n\nA \[`Window`\]/);
});

test('a sync clears what an older layout left beside docs/ in the content collection', (context) => {
    const root = temporaryFolder(context);
    const settings = testSettings(root);
    writeFiles(root, {
        'engine/docs/README.md': '---\ntitle: Docs\n---\n\nThe docs.\n',
        'site/src/content/docs/index.md': 'old home, at the root',
        'site/src/content/docs/modules/old/index.md': 'old module, at the root',
        'site/src/content/docs/docs/modules/kept/reference/index.md': 'generated by the reference',
    });

    applySync(settings.contentRoot, planSync(settings, { index: undefined, changes: new Map(), diagrams: new Map() }));
    const collection = path.dirname(settings.contentRoot);
    assert.deepEqual(readdirSync(collection), ['docs']);
    assert.ok(existsSync(path.join(settings.contentRoot, 'index.md')));
    assert.ok(existsSync(path.join(settings.contentRoot, 'modules/kept/reference/index.md')));
});
