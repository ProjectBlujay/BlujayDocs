// Takes screenshots of the built site for review: a few pages at several widths, in dark and light, into screenshots/
// (git-ignored). It serves dist/ itself, so run it after npm run build. With --set=features it takes the newer
// features instead, at 1600 and 1920 px: the home page's logo, the banner and headings, a code block's file tab, an
// API name's hover card, a guide's steps, and a per-platform function's header. With --set=landing it takes the
// landing pages whole, at 1600 and 1920 px and phone width.
//
//     node scripts/take-screenshots.ts [--set=features|landing]
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { nodeModulesChromium } from './lib/browser.ts';
import { ok } from './lib/result.ts';
import { finishRun } from './lib/run.ts';
import { readSettings } from './lib/settings.ts';

const settings = readSettings();
const dist = path.join(settings.siteRoot, 'dist');
const output = path.join(settings.siteRoot, 'screenshots');

const pages = [
    ['home', '/docs/'],
    ['module-application', '/docs/modules/application/'],
    ['guide-make-a-window', '/docs/modules/application/guides/make-a-window/'],
    ['class-window', '/docs/modules/application/reference/classes/window/'],
    ['coverage', '/docs/reference/coverage/'],
    ['learn-diagram', '/docs/architecture/a-frame-end-to-end/#the-mental-model-first'],
] as const;
const landingPages = ['/', '/features/', '/roadmap/', '/demos/'] as const;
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
const { values: options } = parseArgs({ options: { set: { type: 'string', default: 'pages' } } });

// The newer features, each at the two widths they were checked at, in both schemes.
const guide = '/docs/modules/framework/guides/log-from-your-module/';
const features = options.set === 'features';
for (const theme of features ? (['dark', 'light'] as const) : []) {
    for (const width of [1600, 1920]) {
        const context = await browser.newContext({ viewport: { width, height: 1000 }, colorScheme: theme });
        await context.addInitScript((chosen) => localStorage.setItem('starlight-theme', chosen), theme);
        const tab = await context.newPage();
        const shoot = async (name: string): Promise<void> => {
            const file = path.join(output, `feature-${name}-${width}-${theme}.png`);
            await tab.screenshot({ path: file });
            shots.push(file);
        };

        await tab.goto('http://127.0.0.1:4399/docs/', { waitUntil: 'networkidle' });
        await shoot('home-logo');

        // A function defined per platform, whose header comes from its declaration.
        await tab.goto('http://127.0.0.1:4399/docs/modules/system-info/reference/functions/systeminfo-getuptime/', {
            waitUntil: 'networkidle',
        });
        await shoot('function-header');

        await tab.goto(`http://127.0.0.1:4399${guide}`, { waitUntil: 'networkidle' });
        await shoot('banner-and-steps');

        const frame = tab.locator('.expressive-code .frame.has-title').first();
        if ((await frame.count()) > 0) {
            await frame.scrollIntoViewIfNeeded();
            await frame.hover();
            await tab.waitForTimeout(250);
            await shoot('code-tab');
        }

        const apiLink = tab.locator('a.api-link').first();
        if ((await apiLink.count()) > 0) {
            await apiLink.scrollIntoViewIfNeeded();
            await tab.mouse.move(0, 0);
            await apiLink.hover();
            await tab.waitForTimeout(700);
            await shoot('hover-card');
        }

        await context.close();
    }
}

// The landing pages, each whole.
const landing = options.set === 'landing';
for (const theme of landing ? (['dark', 'light'] as const) : []) {
    for (const size of [
        { name: '1600', width: 1600 },
        { name: '1920', width: 1920 },
        { name: 'phone', width: 390 },
    ]) {
        const context = await browser.newContext({ viewport: { width: size.width, height: 1000 }, colorScheme: theme });
        await context.addInitScript((chosen) => localStorage.setItem('starlight-theme', chosen), theme);
        const tab = await context.newPage();
        for (const url of landingPages) {
            await tab.goto(`http://127.0.0.1:4399${url}`, { waitUntil: 'networkidle' });
            // Scrolled through once, so the pictures that load lazily are in the full-page shot.
            for (let y = 0; y < (await tab.evaluate(() => document.body.scrollHeight)); y += 800) {
                await tab.evaluate((top) => window.scrollTo(0, top), y);
                await tab.waitForTimeout(60);
            }
            await tab.evaluate(() => window.scrollTo(0, 0));
            await tab.waitForLoadState('networkidle');
            const file = path.join(output, `landing-${url.replaceAll('/', '') || 'home'}-${size.name}-${theme}.png`);
            await tab.screenshot({ path: file, fullPage: true });
            shots.push(file);
        }

        await context.close();
    }
}

for (const theme of features || landing ? [] : (['dark', 'light'] as const)) {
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
if (features || landing) {
    await browser.close();
    server.close();
    finishRun(ok({ summary: shots, warnings: [] }));
    process.exit();
}

const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, colorScheme: 'dark' });
const tab = await context.newPage();
await tab.goto('http://127.0.0.1:4399/docs/architecture/a-frame-end-to-end/', { waitUntil: 'networkidle' });
await tab.locator('[data-diagram-expand]').first().click();
await tab.waitForTimeout(300);
const viewer = path.join(output, 'learn-diagram-viewer-1600-dark.png');
await tab.screenshot({ path: viewer });
shots.push(viewer);

await browser.close();
server.close();
finishRun(ok({ summary: shots, warnings: [] }));
