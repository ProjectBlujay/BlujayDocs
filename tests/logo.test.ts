// The engine's logo on the site: the sync copies the Editor's app icon into the site's favicon, apple-touch icon and
// header logo, and a missing source is a warning, never a failure.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { copyLogo, engineIcon, headerLogo, logoCopies, publicLogo } from '../scripts/sync/logo.ts';
import { temporaryFolder, writeFiles } from './helpers.ts';

async function pngOf(size: number): Promise<Buffer> {
    return sharp({ create: { width: size, height: size, channels: 4, background: '#2f6fd6' } })
        .png()
        .toBuffer();
}

test('the logo goes to the favicon, the PNG icon, a 180 px apple-touch icon and the header', async (context) => {
    const root = temporaryFolder(context);
    const engine = path.join(root, 'engine');
    const site = path.join(root, 'site');
    writeFiles(engine, { [engineIcon.ico]: 'ico bytes', [engineIcon.png]: '' });
    const png = await pngOf(256);
    writeFileSync(path.join(engine, engineIcon.png), png);

    assert.deepEqual(await copyLogo(logoCopies(engine, site)), []);
    assert.equal(readFileSync(path.join(site, 'public/favicon.ico'), 'utf8'), 'ico bytes');
    assert.ok(readFileSync(path.join(site, publicLogo)).equals(png));
    assert.ok(readFileSync(path.join(site, headerLogo)).equals(png));

    const apple = await sharp(readFileSync(path.join(site, 'public/apple-touch-icon.png'))).metadata();
    assert.equal(apple.width, 180);
    assert.equal(apple.height, 180);
});

test('a missing icon is one warning naming what the site goes without, and the rest is still copied', async (context) => {
    const root = temporaryFolder(context);
    const engine = path.join(root, 'engine');
    const site = path.join(root, 'site');
    writeFiles(engine, { [engineIcon.ico]: 'ico bytes' });

    const warnings = await copyLogo(logoCopies(engine, site));
    assert.deepEqual(warnings, [
        `The engine has no ${path.join(engine, engineIcon.png)}, so the site goes without favicon.png, ` +
            'apple-touch-icon.png, logo.png.',
    ]);
    assert.ok(existsSync(path.join(site, 'public/favicon.ico')));
    assert.equal(existsSync(path.join(site, headerLogo)), false);
});

test('a copy that matches its source isn’t written again', async (context) => {
    const root = temporaryFolder(context);
    const engine = path.join(root, 'engine');
    const site = path.join(root, 'site');
    writeFiles(engine, { [engineIcon.ico]: 'ico bytes' });
    writeFileSync(path.join(engine, engineIcon.png), await pngOf(64));
    assert.deepEqual(await copyLogo(logoCopies(engine, site)), []);

    const old = new Date('2020-01-01T00:00:00Z');
    const header = path.join(site, headerLogo);
    utimesSync(header, old, old);
    assert.deepEqual(await copyLogo(logoCopies(engine, site)), []);
    assert.equal(statSync(header).mtimeMs, old.getTime());
});

test('an icon the engine drops takes its old copies with it', async (context) => {
    const root = temporaryFolder(context);
    const engine = path.join(root, 'engine');
    const site = path.join(root, 'site');
    writeFiles(engine, { [engineIcon.ico]: 'ico bytes' });
    writeFileSync(path.join(engine, engineIcon.png), await pngOf(64));
    assert.deepEqual(await copyLogo(logoCopies(engine, site)), []);

    rmSync(path.join(engine, engineIcon.png));
    assert.equal((await copyLogo(logoCopies(engine, site))).length, 1);
    assert.equal(existsSync(path.join(site, headerLogo)), false);
    assert.equal(existsSync(path.join(site, 'public/apple-touch-icon.png')), false);
    assert.ok(existsSync(path.join(site, 'public/favicon.ico')));
});

test('a PNG that can’t be drawn is a warning, and its drawn copy goes', async (context) => {
    const root = temporaryFolder(context);
    const engine = path.join(root, 'engine');
    const site = path.join(root, 'site');
    writeFiles(engine, { [engineIcon.ico]: 'ico bytes', [engineIcon.png]: 'not a png' });
    writeFiles(site, { 'public/apple-touch-icon.png': 'an old icon' });

    const warnings = await copyLogo(logoCopies(engine, site));
    assert.equal(warnings.length, 1);
    assert.match(
        warnings[0] ?? '',
        /couldn't be drawn at 180 px \(.+\), so the site goes without apple-touch-icon\.png\.$/,
    );
    assert.equal(existsSync(path.join(site, 'public/apple-touch-icon.png')), false);
});
