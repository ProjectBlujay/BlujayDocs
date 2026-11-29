// Takes screenshots of the built site for review: a few pages at several widths, in dark and light, into screenshots/
// (git-ignored). It serves dist/ itself, so run it after npm run build.
//
//     node scripts/take-screenshots.ts
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { nodeModulesChromium } from './lib/browser.ts';
import { ok } from './lib/result.ts';
import { finishRun } from './lib/run.ts';
import { readSettings } from './lib/settings.ts';

const settings = readSettings();
const dist = path.join(settings.siteRoot, 'dist');
const output = path.join(settings.siteRoot, 'screenshots');

const pages = [
    ['home', '/'],
    ['module-application', '/modules/application/'],
    ['guide-make-a-window', '/modules/application/guides/make-a-window/'],
    ['class-window', '/modules/application/reference/classes/window/'],
    ['coverage', '/reference/coverage/'],
    ['learn-diagram', '/learn/01-a-frame-end-to-end/#the-mental-model-first'],
] as const;
const widths = [1280, 1600, 2000, 2560] as const;
const types: Readonly<Record<string, string>> = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.svg': 'image/svg+xml',
    '.json': 'application/json',
};

const server = createServer((request, response) => {
    const urlPath = decodeURIComponent(new URL(request.url ?? '/', 'http://site').pathname);
    const file = path.join(dist, urlPath);
    const target = existsSync(file) && statSync(file).isFile() ? file : path.join(file, 'index.html');
    if (!existsSync(target)) {
        response.writeHead(404).end();
        return;
    }

    response.writeHead(200, { 'content-type': types[path.extname(target)] ?? 'application/octet-stream' });
    response.end(readFileSync(target));
});
await new Promise<void>((resolve) => server.listen(4399, '127.0.0.1', resolve));

const browser = await (await nodeModulesChromium()).launch();
mkdirSync(output, { recursive: true });
const shots: string[] = [];
for (const theme of ['dark', 'light'] as const) {
    const sizes = [
        ...widths.map((width) => ({ name: String(width), width, height: 1100 })),
        { name: 'phone', width: 390, height: 844 },
    ];
    for (const size of sizes) {
        const context = await browser.newContext({
            viewport: { width: size.width, height: size.height },
            colorScheme: theme,
        });
        await context.addInitScript((chosen) => localStorage.setItem('starlight-theme', chosen), theme);
        const tab = await context.newPage();
        for (const [name, url] of pages) {
            const isDiagram = name === 'learn-diagram';
            if (size.name === 'phone' && !['home', 'guide-make-a-window'].includes(name)) continue;
            if (isDiagram && !['1600', '2000'].includes(size.name)) continue;

            await tab.goto(`http://127.0.0.1:4399${url}`, { waitUntil: 'networkidle' });
            const file = path.join(output, `${name}-${size.name}-${theme}.png`);
            if (isDiagram) {
                const figure = tab.locator('figure.diagram').first();
                await figure.scrollIntoViewIfNeeded();
                await figure.screenshot({ path: file });
            } else {
                await tab.screenshot({ path: file });
            }

            shots.push(file);
        }

        await context.close();
    }
}

// The full-screen viewer, once, in dark.
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, colorScheme: 'dark' });
const tab = await context.newPage();
await tab.goto('http://127.0.0.1:4399/learn/01-a-frame-end-to-end/', { waitUntil: 'networkidle' });
await tab.locator('[data-diagram-expand]').first().click();
await tab.waitForTimeout(300);
const viewer = path.join(output, 'learn-diagram-viewer-1600-dark.png');
await tab.screenshot({ path: viewer });
shots.push(viewer);

await browser.close();
server.close();
finishRun(ok({ summary: shots, warnings: [] }));
