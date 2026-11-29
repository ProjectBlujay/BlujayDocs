// The site's own checks: the link check must catch a broken link, a broken anchor and a malformed escape, and the
// spelling check a British spelling. The British words are put together at run time, so this file needs no exemption.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { checkLinks } from '../scripts/check-links.ts';
import { britishSpellings, checkSpelling } from '../scripts/check-spelling.ts';
import { temporaryFolder, writeFiles } from './helpers.ts';

test('the link check passes good links and catches a missing page, a missing anchor and a malformed escape', (context) => {
    const dist = writeFiles(temporaryFolder(context), {
        'index.html':
            '<a href="guide/">guide</a><a href="guide/#steps">steps</a><a href="https://example.com/">out</a>' +
            '<a href="/guide/?tab=1&amp;x=2#steps">absolute</a><a href="caf%C3%A9/#caf%C3%A9">encoded</a>' +
            '<a href="pictures/diagram.svg#part">file</a>',
        'guide/index.html':
            '<h2 id="steps">Steps</h2><a href="#steps">here</a><a href="../missing/">missing</a>' +
            '<a href="../#nowhere">nowhere</a><a href="../caf%E0%A4%A/">malformed</a>',
        'café/index.html': '<h2 id="café">Café</h2>',
        'pictures/diagram.svg': '<svg/>',
    });

    const report = checkLinks(dist);
    assert.ok(report.ok);
    assert.equal(report.value.checked, 9);
    assert.equal(report.value.pages, 3);
    assert.deepEqual(report.value.broken, [
        '/guide/: ../missing/ (no such page)',
        '/guide/: ../#nowhere (no #nowhere there)',
        '/guide/: ../caf%E0%A4%A/ (a malformed % escape)',
    ]);
});

test('the link check fails when there is no built site', (context) => {
    const report = checkLinks(path.join(temporaryFolder(context), 'dist'));
    assert.equal(report.ok, false);
});

// British words, put together so this file has none written out.
const britishColor = ['col', 'our'].join('');
const britishGray = ['gr', 'ey'].join('');
const britishAnalyzed = ['analy', 'sed'].join('');
const britishCenter = ['cent', 're'].join('');

test('the spelling check finds British spellings and names the American ones', () => {
    assert.deepEqual(
        britishSpellings(`The ${britishColor} is ${britishGray}.\nIt behaves.\nWe ${britishAnalyzed} it.`),
        [`1: ${britishColor} (write color)`, `1: ${britishGray} (write gray)`, `3: ${britishAnalyzed} (write analyze)`],
    );
});

test('the spelling check fails a site with a British spelling and passes one without', (context) => {
    const site = writeFiles(temporaryFolder(context), {
        'README.md': `The ${britishCenter}.\n`,
        'node_modules/x/README.md': britishColor,
    });
    const failed = checkSpelling(site);
    assert.equal(failed.ok, false);
    assert.ok((failed.ok ? '' : failed.error).includes(`README.md:1: ${britishCenter} (write center)`));

    // Packages, the build, the cache, the generated pages and file types it doesn't read are left alone.
    const clean = writeFiles(temporaryFolder(context), {
        'README.md': 'The center.\n',
        'node_modules/x/README.md': britishColor,
        'dist/index.html': britishColor,
        '.cache/site-index.json': britishColor,
        'src/content/docs/page.md': britishColor,
        'src/content/notes.txt': britishColor,
    });
    assert.ok(checkSpelling(clean).ok);
    assert.equal(checkSpelling(writeFiles(clean, { 'src/nested/deep/note.md': britishGray })).ok, false);
});
