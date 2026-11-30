// What the scripts share: the engine's git dates and commit, routes and relative URLs, the settings, how a run ends,
// the site index's round trip, and front matter that YAML allows but JSON can't read.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { fenceOpeningOf, fenceRoles } from '../scripts/lib/fences.ts';
import { headCommit, lastChanges } from '../scripts/lib/git.ts';
import { parsePage, plainText, readPageField } from '../scripts/lib/markdown.ts';
import { moduleIdOfPage, relativeUrl, routeOf } from '../scripts/lib/paths.ts';
import { fail, ok } from '../scripts/lib/result.ts';
import { finishRun } from '../scripts/lib/run.ts';
import { readSettings } from '../scripts/lib/settings.ts';
import { readSiteIndex, type SiteIndex, siteIndexFile, writeSiteIndex } from '../scripts/lib/site-index.ts';
import { temporaryFolder, writeFiles } from './helpers.ts';

// Run from a git hook, git's variables point at the repository being committed; the test's own repository must not
// see them, or its commands would write that repository's index.
for (const name of Object.keys(process.env)) {
    if (name.startsWith('GIT_')) delete process.env[name];
}

function commitAll(repo: string, date: string): void {
    const environment = { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
    for (const args of [
        ['add', '-A'],
        ['commit', '-q', '-m', date],
    ]) {
        const run = spawnSync(
            'git',
            ['-C', repo, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args],
            {
                env: environment,
            },
        );
        assert.equal(run.status, 0, String(run.stderr));
    }
}

test('a file\u2019s last change is its newest commit, and the head commit is the newest', (context) => {
    const repo = writeFiles(temporaryFolder(context), { 'docs/a.md': 'one', 'docs/b.md': 'one', 'other/c.md': 'one' });
    assert.equal(spawnSync('git', ['init', '-q', repo]).status, 0);
    commitAll(repo, '2026-01-01T00:00:00Z');
    writeFiles(repo, { 'docs/a.md': 'two' });
    commitAll(repo, '2026-02-01T00:00:00Z');

    const changes = lastChanges(repo, ['docs']);
    assert.ok(changes.ok);
    assert.deepEqual([...changes.value].map(([file, date]) => [file, date.toISOString()]).sort(), [
        ['docs/a.md', '2026-02-01T00:00:00.000Z'],
        ['docs/b.md', '2026-01-01T00:00:00.000Z'],
    ]);

    const head = headCommit(repo);
    assert.ok(head.ok);
    assert.match(head.value.hash, /^[0-9a-f]{40}$/);
    assert.equal(head.value.date.toISOString(), '2026-02-01T00:00:00.000Z');
    assert.equal(lastChanges(path.join(repo, 'missing'), ['docs']).ok, false);
});

test('routes and relative URLs', () => {
    assert.equal(routeOf('index.md'), '');
    assert.equal(routeOf('modules/Application/guides/Make-A-Window.md'), 'modules/application/guides/make-a-window');
    assert.equal(relativeUrl('modules/a/guides/x', 'modules/a', '#steps'), '../../#steps');
    assert.equal(relativeUrl('modules/a', 'modules/a'), './');
    assert.equal(moduleIdOfPage('modules/tick/index.md'), 'tick');
    assert.equal(moduleIdOfPage('modules/tick/guides/index.md'), undefined);
});

test('the settings resolve the engine against the site and trim the URLs\u2019 trailing slashes', () => {
    const site = path.resolve('site');
    const relative = readSettings({ BLUJAY_SOURCE_URL: 'https://code.example/blob/main//' }, site);
    assert.equal(relative.engineRoot, path.resolve(site, '..', 'BlujayEngine'));
    assert.equal(relative.engineDocs, path.join(relative.engineRoot, 'docs'));
    assert.equal(relative.sourceUrl, 'https://code.example/blob/main');
    assert.equal(relative.editUrl, '');
    assert.equal(relative.basePath, '/');
    assert.equal(relative.siteAddress, '');

    const published = readSettings({ BLUJAY_BASE: 'BlujayDocs', BLUJAY_SITE: 'https://example.github.io/' }, site);
    assert.equal(published.basePath, '/BlujayDocs/');
    assert.equal(published.siteAddress, 'https://example.github.io');
    assert.equal(readSettings({ BLUJAY_BASE: '/BlujayDocs/' }, site).basePath, '/BlujayDocs/');

    const absolute = readSettings({ BLUJAY_ENGINE: path.resolve('elsewhere', 'engine') }, site);
    assert.equal(absolute.engineRoot, path.resolve('elsewhere', 'engine'));
});

test('a failed run prints its error and fails the process; a good one prints its summary', (context) => {
    const errors = context.mock.method(console, 'error', () => {});
    const lines = context.mock.method(console, 'log', () => {});
    const before = process.exitCode;
    try {
        finishRun(fail('It broke.'));
        assert.equal(process.exitCode, 1);
        assert.deepEqual(errors.mock.calls[0]?.arguments, ['It broke.']);
    } finally {
        process.exitCode = before;
    }

    finishRun(ok({ summary: ['Done.'], warnings: [] }));
    assert.equal(process.exitCode, before);
    assert.deepEqual(lines.mock.calls[0]?.arguments, ['Done.']);
});

test('the site index reads back what was written; none is there before the reference runs', (context) => {
    const cache = temporaryFolder(context);
    assert.deepEqual(readSiteIndex(cache), ok(undefined));

    const index: SiteIndex = {
        modules: [],
        symbols: { Window: { route: 'modules/a/reference/classes/window', anchor: '' } },
        cards: {},
    };
    writeSiteIndex(cache, index);
    assert.deepEqual(readSiteIndex(cache), ok(index));

    writeFiles(cache, { [path.basename(siteIndexFile(cache))]: '{"modules": [' });
    assert.equal(readSiteIndex(cache).ok, false);
});

test('a front matter value JSON can\u2019t read stays as written, and a missing page has no fields', (context) => {
    const page = parsePage('---\ntitle: "X" # a note\nstatus: \'Beta\'\n---\nBody.\n');
    assert.equal(page.fields.get('title'), '"X" # a note');
    assert.equal(page.fields.get('status'), 'Beta');
    assert.equal(readPageField(path.join(temporaryFolder(context), 'missing.md'), 'title'), undefined);
});

test('plain text drops links, code and emphasis, and keeps escaped markers as their characters', () => {
    assert.equal(
        plainText('A [link](x/) and `code`, *stressed* and **strong**.'),
        'A link and code, stressed and strong.',
    );
    assert.equal(
        plainText('Declares Name, a logger that BLU\\_DEFINE\\_LOGGER defines.'),
        'Declares Name, a logger that BLU_DEFINE_LOGGER defines.',
    );
    assert.equal(plainText('a \\* b and \\*c\\*'), 'a * b and *c*');
    assert.equal(
        plainText('A function taking EnumFlags\\<Feature\\> accepts <b>it</b>.'),
        'A function taking EnumFlags<Feature> accepts it.',
    );
});

test('fenced code is read as CommonMark reads it: its own closing fence, after a list marker or a quote', () => {
    // Each line's role as a letter: text, opening, code, end (closing).
    const letters = { text: 't', opening: 'o', code: 'c', closing: 'e' } as const;
    const roles = (page: string): string =>
        fenceRoles(page.split('\n'))
            .map((role) => letters[role])
            .join('');
    assert.equal(roles('a\n```cpp\nx\n```\nb'), 'tocet');
    assert.equal(roles('````md\n```cpp\n```\n````\nb'), 'occet', 'a shorter fence inside a longer one is code');
    assert.equal(roles('~~~\n```\n~~~\nb'), 'ocet', 'a fence closes only on its own character');
    assert.equal(roles('```\nx\n```` \nb'), 'ocet', 'a longer closing fence, with trailing spaces, closes');
    assert.equal(roles('1. ```cpp\n   x\n   ```\nb'), 'ocet');
    assert.equal(roles('- ```\n  x\n  ```\nb'), 'ocet');
    assert.equal(roles('> ```\n> x\n> ```\nb'), 'ocet');
    assert.equal(roles('```cpp\nx'), 'oc', 'a block left open runs to the end');
    assert.equal(roles('``` `x` ```\nb'), 'tt', 'a backtick in the info string makes it inline code');
    assert.deepEqual(fenceOpeningOf('  1. ```cpp title="a.h"'), {
        prefix: '  1. ',
        fence: '```',
        info: 'cpp title="a.h"',
    });
});
