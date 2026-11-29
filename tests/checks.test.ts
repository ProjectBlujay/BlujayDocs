// The site's own checks: the link check must catch a broken link and a broken anchor, and the spelling check a
// British spelling.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { checkLinks } from '../scripts/check-links.ts';
import { britishSpellings, checkSpelling } from '../scripts/check-spelling.ts';
import { temporaryFolder, writeFiles } from './helpers.ts';

test('the link check passes good links and catches a missing page and a missing anchor', (context) => {
    const dist = writeFiles(temporaryFolder(context), {
        'index.html':
            '<a href="guide/">guide</a><a href="guide/#steps">steps</a><a href="https://example.com/">out</a>',
        'guide/index.html':
            '<h2 id="steps">Steps</h2><a href="../missing/">missing</a><a href="../#nowhere">nowhere</a>',
    });

    const report = checkLinks(dist);
    assert.ok(report.ok);
    assert.equal(report.value.checked, 4);
    assert.equal(report.value.pages, 2);
    assert.deepEqual(report.value.broken, [
        '/guide/: ../missing/ (no such page)',
        '/guide/: ../#nowhere (no #nowhere there)',
    ]);
});

test('the link check fails when there is no built site', (context) => {
    const report = checkLinks(path.join(temporaryFolder(context), 'dist'));
    assert.equal(report.ok, false);
});

test('the spelling check finds British spellings and names the American ones', () => {
    assert.deepEqual(britishSpellings('The colour is grey.\nIt behaves.\nWe analysed it.'), [
        '1: colour (write color)',
        '1: grey (write gray)',
        '3: analysed (write analyze)',
    ]);
});

test('the spelling check fails a site with a British spelling and passes one without', (context) => {
    const site = writeFiles(temporaryFolder(context), {
        'README.md': 'The centre.\n',
        'node_modules/x/README.md': 'colour',
    });
    const failed = checkSpelling(site);
    assert.equal(failed.ok, false);
    assert.match(failed.ok ? '' : failed.error, /README\.md:1: centre \(write center\)/);

    const clean = writeFiles(temporaryFolder(context), {
        'README.md': 'The center.\n',
        'node_modules/x/README.md': 'colour',
    });
    assert.ok(checkSpelling(clean).ok);
});
