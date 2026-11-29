// Mermaid diagrams drawn when the site is synced, so its pages stay static: each ```mermaid block in an engine page
// becomes a figure holding the SVG (scripts/sync/mermaid-renderer.ts draws it), a "View source" toggle with the Mermaid
// text, and a full-screen button the viewer script (src/diagram-viewer.ts) brings to life. Each drawing is kept in
// .cache/diagrams/ by a hash of its source and the drawing settings, so only a new or changed diagram starts the
// browser. A diagram that can't be drawn stays a code block.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { escapeHtml } from '../lib/markdown.ts';
import { type DrawnDiagram, drawMermaid, mermaidConfig } from './mermaid-renderer.ts';

/** The drawing of each diagram source that could be drawn, and why the others couldn't. */
export interface DrawnDiagrams {
    readonly drawings: ReadonlyMap<string, DrawnDiagram>;
    readonly warnings: readonly string[];
}

const mermaidBlock = /^([ \t]*)```mermaid[ \t]*\n([\s\S]*?)\n\1```[ \t]*$/gm;

// Bumped when the drawing or its markup changes, so cached drawings are drawn again.
const drawingVersion = 2;

/** The source of each ```mermaid block in a page. */
export function mermaidSources(text: string): string[] {
    return [...text.replace(/\r\n/g, '\n').matchAll(mermaidBlock)].map((match) => match[2] ?? '');
}

/** The id a diagram's SVG takes: the same on every page and every run, and unique per source. */
export function diagramId(source: string): string {
    const settings = JSON.stringify(mermaidConfig);
    return `diagram-${createHash('sha256').update(`${drawingVersion}\n${settings}\n${source}`).digest('hex').slice(0, 16)}`;
}

/** A diagram's accessible name: the title its source gives (`title:` or `accTitle:`), or the heading above it. */
export function diagramLabel(source: string, headingAbove: string): string {
    const title = /^\s*(?:title|accTitle):\s*(.+?)\s*$/m.exec(source)?.[1];
    return title ?? (headingAbove ? `Diagram: ${headingAbove}` : 'Diagram');
}

/**
 * The figure that shows a drawn diagram, on one line so Markdown keeps it one HTML block: the SVG at its natural
 * width (never shrunk so far its text gets small; it scrolls instead), the full-screen button the viewer script
 * shows, and the source behind a "View source" toggle that works without scripts.
 */
export function diagramFigure(drawing: DrawnDiagram, source: string, label: string): string {
    const svg = drawing.svg.replace(/\s*\n\s*/g, ' ');
    const sourceLines = escapeHtml(source).replace(/\n/g, '&#10;');
    return (
        `<figure class="diagram" data-diagram role="group" aria-label="${escapeHtml(label)}" ` +
        `style="--diagram-width: ${drawing.width}px; --diagram-height: ${drawing.height}px">` +
        `<div class="diagram-canvas">${svg}</div>` +
        '<figcaption class="diagram-toolbar">' +
        `<button type="button" class="diagram-button" data-diagram-expand hidden aria-label="Open ${escapeHtml(label)} full screen">Full screen</button>` +
        `<details class="diagram-source"><summary>View source</summary><pre><code>${sourceLines}</code></pre></details>` +
        '</figcaption></figure>'
    );
}

/** A page with each drawn ```mermaid block replaced by its figure; one not drawn stays a code block. */
export function withDiagrams(text: string, drawings: ReadonlyMap<string, DrawnDiagram>): string {
    return text.replace(mermaidBlock, (block, indent: string, source: string, offset: number) => {
        const drawing = drawings.get(source);
        if (!drawing) return block;

        const headings = [...text.slice(0, offset).matchAll(/^#{1,6}\s+(.+?)\s*$/gm)];
        const headingAbove = headings.at(-1)?.[1] ?? '';
        return `${indent}${diagramFigure(drawing, source, diagramLabel(source, headingAbove))}`;
    });
}

/** Draws every diagram not drawn before and reads the rest from the cache. */
export async function drawDiagrams(sources: readonly string[], cacheRoot: string): Promise<DrawnDiagrams> {
    const folder = path.join(cacheRoot, 'diagrams');
    const cached = (source: string): string => path.join(folder, `${diagramId(source)}.json`);
    const unique = [...new Set(sources)];
    const missing = unique.filter((source) => !existsSync(cached(source)));
    const warnings: string[] = [];

    if (missing.length) {
        const drawn = await drawMermaid(missing.map((source) => ({ id: diagramId(source), source })));
        if (!drawn.ok) warnings.push(`${drawn.error}: the diagrams show as code.`);
        else {
            mkdirSync(folder, { recursive: true });
            drawn.value.forEach((result, index) => {
                const source = missing[index] ?? '';
                if (result.ok) writeFileSync(cached(source), JSON.stringify(result.value));
                else warnings.push(`${result.error}; it shows as code.`);
            });
        }
    }

    const drawings = new Map(
        unique
            .filter((source) => existsSync(cached(source)))
            .map((source) => [source, JSON.parse(readFileSync(cached(source), 'utf8')) as DrawnDiagram]),
    );
    return { drawings, warnings };
}
