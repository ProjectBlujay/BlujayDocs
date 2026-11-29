// Mermaid diagrams drawn when the site is synced, so its pages stay static: each ```mermaid block in an engine page
// becomes a figure holding the SVG (scripts/sync/mermaid-renderer.ts draws it), a "View source" toggle with the Mermaid
// text, and a full-screen button the viewer script (src/diagram-viewer.ts) brings to life. Each drawing is kept in
// .cache/diagrams/ by a hash of its source and the drawing settings, so only a new or changed diagram starts the
// browser. A diagram that can't be drawn stays a code block.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { escapeHtml } from '../lib/markdown.ts';
import { fail, ok, type Result } from '../lib/result.ts';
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
    const hash = createHash('sha256').update(`${drawingVersion}\n${settings}\n${source}`).digest('hex');
    return `diagram-${hash.slice(0, 16)}`;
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
        '<button type="button" class="diagram-button" data-diagram-expand hidden ' +
        `aria-label="Open ${escapeHtml(label)} full screen">Full screen</button>` +
        '<details class="diagram-source"><summary>View source</summary>' +
        `<pre><code>${sourceLines}</code></pre></details>` +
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

/** A drawing kept in the cache, or why it can't be used (a missing, truncated or stale file). */
export function readDrawnDiagram(file: string): Result<DrawnDiagram> {
    try {
        const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
        const drawing = parsed as Partial<DrawnDiagram> | null;
        const looksRight =
            typeof drawing?.svg === 'string' && typeof drawing.width === 'number' && typeof drawing.height === 'number';
        return looksRight ? ok(parsed as DrawnDiagram) : fail(`${file} isn't a drawn diagram.`);
    } catch (error) {
        return fail(`Couldn't read ${file}: ${String(error)}`);
    }
}

/** Reads each diagram's drawing from the cache, and draws (and caches) the ones it has none for. */
export async function drawDiagrams(sources: readonly string[], cacheRoot: string): Promise<DrawnDiagrams> {
    const folder = path.join(cacheRoot, 'diagrams');
    const cached = (source: string): string => path.join(folder, `${diagramId(source)}.json`);
    const drawings = new Map<string, DrawnDiagram>();
    for (const source of new Set(sources)) {
        const drawing = readDrawnDiagram(cached(source));
        if (drawing.ok) drawings.set(source, drawing.value);
    }

    // A cache file that can't be read is drawn again, so a sync killed mid-write heals itself.
    const missing = [...new Set(sources)].filter((source) => !drawings.has(source));
    if (missing.length === 0) return { drawings, warnings: [] };

    const drawn = await drawMermaid(missing.map((source) => ({ id: diagramId(source), source })));
    if (!drawn.ok) return { drawings, warnings: [`${drawn.error}: the diagrams show as code.`] };

    mkdirSync(folder, { recursive: true });
    const warnings: string[] = [];
    drawn.value.forEach((result, index) => {
        const source = missing[index] ?? '';
        if (!result.ok) {
            warnings.push(`${result.error}; it shows as code.`);
            return;
        }

        writeFileSync(cached(source), JSON.stringify(result.value));
        drawings.set(source, result.value);
    });
    return { drawings, warnings };
}
