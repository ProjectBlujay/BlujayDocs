// Draws Mermaid diagrams to SVG in a headless Chromium (Playwright's, installed into node_modules), with Mermaid's ELK
// layout registered: orthogonal edges, fewer crossings, subgraphs laid out as blocks. Mermaid and ELK are served to
// the page from node_modules under a made-up origin, so nothing is fetched from the network. The SVG carries no
// colors of its own that matter: the site's theme colors it through CSS custom properties, in either color scheme.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Browser } from 'playwright';
import { nodeModulesChromium } from '../lib/browser.ts';
import { fail, ok, type Result } from '../lib/result.ts';

/** A diagram drawn: its SVG and its natural size in CSS pixels. */
export interface DrawnDiagram {
    readonly svg: string;
    readonly width: number;
    readonly height: number;
}

// What the drawing page puts on its window.
declare global {
    interface Window {
        drawDiagram?: (id: string, source: string, config: Readonly<Record<string, unknown>>) => Promise<string>;
        diagramsReady?: boolean;
    }
}

const origin = 'http://diagrams.invalid';
// The font Mermaid sizes each box for. The site shows the labels in its own font, which differs by platform, so the
// boxes are measured in a wider one that every platform has in about the same widths: Verdana on Windows and macOS,
// DejaVu Sans (Verdana's metrics) on the Linux that deploys the site. Measured in the site's font, a box drawn on
// Linux was narrower than its label shown on Windows, and cut it off.
const fontFamily = "Verdana, 'DejaVu Sans', sans-serif";

/** Mermaid's settings: the ELK layout for flowcharts, straight orthogonal edges, and body-size text. */
export const mermaidConfig: Readonly<Record<string, unknown>> = {
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    layout: 'elk',
    fontFamily,
    themeVariables: { fontFamily, fontSize: '16px' },
    flowchart: { curve: 'linear', padding: 12, nodeSpacing: 36, rankSpacing: 52, htmlLabels: true, wrappingWidth: 280 },
    elk: { mergeEdges: false, nodePlacementStrategy: 'BRANDES_KOEPF' },
};

const page = `<!doctype html><html><head><meta charset="utf-8">
<style>body{font-family:${fontFamily};font-size:16px}</style>
<script type="module">
import mermaid from '/mermaid/mermaid.esm.min.mjs';
import elkLayouts from '/elk/mermaid-layout-elk.esm.min.mjs';
mermaid.registerLayoutLoaders(elkLayouts);
window.drawDiagram = async (id, source, config) => {
    mermaid.initialize(config);
    const { svg } = await mermaid.render(id, source);
    return svg;
};
window.diagramsReady = true;
</script></head><body></body></html>`;

function distFolders(): { mermaid: string; elk: string } {
    const require = createRequire(import.meta.url);
    return {
        mermaid: path.dirname(require.resolve('mermaid/dist/mermaid.esm.min.mjs')),
        elk: path.dirname(require.resolve('@mermaid-js/layout-elk/dist/mermaid-layout-elk.esm.min.mjs')),
    };
}

/** The natural size of an SVG from its viewBox. */
export function svgSize(svg: string): { width: number; height: number } {
    const viewBox = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/.exec(svg);
    return { width: Math.ceil(Number(viewBox?.[1] ?? 0)), height: Math.ceil(Number(viewBox?.[2] ?? 0)) };
}

/**
 * An SVG made ready for the site's theme: a gloss gradient for its nodes (a light top edge over the node color) and
 * its colors taken from the site's custom properties, so one drawing serves both color schemes.
 */
export function themedSvg(svg: string, id: string): string {
    const gradient =
        `<defs><linearGradient id="${id}-gloss" x1="0" y1="0" x2="0" y2="1">` +
        '<stop offset="0" style="stop-color:var(--blujay-diagram-node-top)"/>' +
        '<stop offset="0.14" style="stop-color:var(--blujay-diagram-node)"/>' +
        '<stop offset="1" style="stop-color:var(--blujay-diagram-node-bottom)"/></linearGradient></defs>';
    const style =
        `<style>#${id} .node rect,#${id} .node polygon,#${id} .node circle,#${id} .node path.basic` +
        `{fill:url(#${id}-gloss)!important}</style>`;
    return svg.replace(/<svg\b[^>]*>/, (open) => `${open}${gradient}${style}`);
}

/** A diagram to draw, and the id its SVG takes (unique on any page it's on). */
export interface DiagramToDraw {
    readonly id: string;
    readonly source: string;
}

async function drawAll(browser: Browser, diagrams: readonly DiagramToDraw[]): Promise<Result<DrawnDiagram>[]> {
    const folders = distFolders();
    const context = await browser.newContext();
    const tab = await context.newPage();
    await tab.route(`${origin}/**`, async (route) => {
        const url = new URL(route.request().url());
        if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: page });

        const [, prefix = '', rest = ''] = /^\/(mermaid|elk)\/(.*)$/.exec(url.pathname) ?? [];
        const folder = prefix === 'mermaid' ? folders.mermaid : prefix === 'elk' ? folders.elk : '';
        if (!folder) return route.fulfill({ status: 404 });

        return route.fulfill({ contentType: 'text/javascript', body: readFileSync(path.join(folder, rest)) });
    });
    await tab.goto(`${origin}/`);
    await tab.waitForFunction(() => window.diagramsReady === true);

    const results: Result<DrawnDiagram>[] = [];
    for (const { id, source } of diagrams) {
        try {
            const svg = await tab.evaluate(
                async ([diagramId, text, config]) => {
                    if (!window.drawDiagram) throw new Error('The drawing page has no drawDiagram.');
                    return window.drawDiagram(diagramId, text, config);
                },
                [id, source, mermaidConfig] as const,
            );
            results.push(ok({ svg: themedSvg(svg, id), ...svgSize(svg) }));
        } catch (error) {
            results.push(fail(`Mermaid couldn't draw a diagram: ${String(error)}`));
        }
    }

    await context.close();
    return results;
}

/** Draws each diagram, one result per diagram in the same order. */
export async function drawMermaid(diagrams: readonly DiagramToDraw[]): Promise<Result<Result<DrawnDiagram>[]>> {
    let browser: Browser | undefined;
    try {
        browser = await (await nodeModulesChromium()).launch();
        return ok(await drawAll(browser, diagrams));
    } catch (error) {
        return fail(`The browser that draws the diagrams didn't run: ${String(error)}`);
    } finally {
        await browser?.close();
    }
}
