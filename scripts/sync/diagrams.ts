// Mermaid diagrams drawn when the site is synced, so its pages stay static: each ```mermaid block becomes the SVG
// Mermaid draws for it in a headless browser (mermaid-isomorphic, on Playwright's Chromium in node_modules). Each SVG is
// kept in .cache/diagrams/ by its source's hash, so only a new or changed diagram starts the browser.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createMermaidRenderer } from 'mermaid-isomorphic';

/** The SVG of each diagram source that could be drawn, and why the others couldn't. */
export interface DrawnDiagrams {
    readonly svgs: ReadonlyMap<string, string>;
    readonly warnings: readonly string[];
}

const mermaidBlock = /^([ \t]*)```mermaid[ \t]*\n([\s\S]*?)\n\1```[ \t]*$/gm;

/** The source of each ```mermaid block in a page. */
export function mermaidSources(text: string): string[] {
    return [...text.replace(/\r\n/g, '\n').matchAll(mermaidBlock)].map((match) => match[2] ?? '');
}

/** A page with each drawn ```mermaid block replaced by its SVG, on one line so Markdown keeps it a single HTML block. */
export function withDiagrams(text: string, svgs: ReadonlyMap<string, string>): string {
    return text.replace(mermaidBlock, (block, indent: string, source: string) => {
        const svg = svgs.get(source);
        return svg ? `${indent}<div class="mermaid-diagram">${svg.replace(/\s*\n\s*/g, ' ')}</div>` : block;
    });
}

function hashOf(source: string): string {
    return createHash('sha256').update(source).digest('hex').slice(0, 24);
}

/** Draws every diagram not drawn before and reads the rest from the cache; one that can't be drawn stays code. */
export async function drawDiagrams(sources: readonly string[], cacheRoot: string): Promise<DrawnDiagrams> {
    const folder = path.join(cacheRoot, 'diagrams');
    const cached = (source: string): string => path.join(folder, `${hashOf(source)}.svg`);
    const unique = [...new Set(sources)];
    const missing = unique.filter((source) => !existsSync(cached(source)));
    const warnings: string[] = [];

    if (missing.length) {
        // The browser lives in node_modules (npm install puts it there), never in a user folder.
        process.env.PLAYWRIGHT_BROWSERS_PATH ??= '0';
        try {
            const render = createMermaidRenderer();
            const results = await render(missing, { mermaidConfig: { theme: 'neutral' } });
            mkdirSync(folder, { recursive: true });
            results.forEach((result, index) => {
                const source = missing[index] ?? '';
                if (result.status === 'fulfilled') writeFileSync(cached(source), result.value.svg);
                else
                    warnings.push(`A Mermaid diagram couldn't be drawn, so it shows as code: ${String(result.reason)}`);
            });
        } catch (error) {
            warnings.push(`Mermaid's browser didn't start (${String(error)}), so the diagrams show as code.`);
        }
    }

    const svgs = new Map(
        unique
            .filter((source) => existsSync(cached(source)))
            .map((source) => [source, readFileSync(cached(source), 'utf8')]),
    );
    return { svgs, warnings };
}
