// Diagrams: finding a page's Mermaid blocks, their accessible names, the figure that shows a drawing (and the code
// block a diagram stays when it couldn't be drawn), the SVG's theming, and the viewer's pan and zoom.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagramFigure, diagramId, diagramLabel, mermaidSources, withDiagrams } from '../scripts/sync/diagrams.ts';
import { svgSize, themedSvg } from '../scripts/sync/mermaid-renderer.ts';
import {
    clampScale,
    distanceBetween,
    fittedView,
    maximumScale,
    midpoint,
    minimumScale,
    panBy,
    wheelFactor,
    zoomAround,
    zoomStep,
} from '../src/diagram-viewer.ts';

const page = '## The mental model\n\nBefore.\n\n```mermaid\ngraph TD\n  A --> B\n\n  B --> C\n```\n\nAfter.\n';
const source = 'graph TD\n  A --> B\n\n  B --> C';
const drawing = { svg: '<svg viewBox="0 0 400 300">\n<g/>\n</svg>', width: 400, height: 300 };

test('a page’s Mermaid blocks are found, other code blocks aren’t', () => {
    assert.deepEqual(mermaidSources(`${page}\n\`\`\`cpp\nint x;\n\`\`\`\n`), [source]);
    assert.deepEqual(mermaidSources('```mermaid\r\ngraph LR\r\n  X --> Y\r\n```\r\n'), ['graph LR\n  X --> Y']);
});

test('a diagram is named by its title, else by the heading above it', () => {
    assert.equal(diagramLabel('---\ntitle: The frame\n---\ngraph TD', 'Ignored'), 'The frame');
    assert.equal(diagramLabel('graph TD\n  accTitle: Modules\n  A --> B', ''), 'Modules');
    assert.equal(diagramLabel('graph TD', 'The mental model'), 'Diagram: The mental model');
    assert.equal(diagramLabel('graph TD', ''), 'Diagram');
});

test('a drawn diagram becomes one line of figure, with its size, name, viewer button and source', () => {
    const figure = diagramFigure(drawing, source, 'Diagram: The <model>');
    assert.equal(figure.includes('\n'), false);
    assert.match(figure, /^<figure class="diagram" data-diagram role="group" aria-label="Diagram: The &lt;model&gt;"/);
    assert.match(figure, /style="--diagram-width: 400px; --diagram-height: 300px"/);
    assert.match(figure, /<div class="diagram-canvas"><svg viewBox="0 0 400 300"> <g\/> <\/svg><\/div>/);
    assert.match(
        figure,
        /<button type="button" class="diagram-button" data-diagram-expand hidden aria-label="Open Diagram: The &lt;model&gt; full screen">/,
    );
    assert.match(
        figure,
        /<details class="diagram-source"><summary>View source<\/summary><pre><code>graph TD&#10; {2}A --&gt; B&#10;&#10; {2}B --&gt; C<\/code><\/pre><\/details>/,
    );
});

test('a page’s drawn diagram becomes its figure, named by the heading above; one not drawn stays code', () => {
    const replaced = withDiagrams(page, new Map([[source, drawing]]));
    assert.match(
        replaced,
        /Before\.\n\n<figure class="diagram"[^\n]*aria-label="Diagram: The mental model"[^\n]*<\/figure>\n\nAfter\./,
    );
    assert.equal(withDiagrams(page, new Map()), page);
});

test('a diagram’s id is the same for the same source and differs for another', () => {
    assert.equal(diagramId(source), diagramId(source));
    assert.notEqual(diagramId(source), diagramId(`${source}\n  C --> D`));
    assert.match(diagramId(source), /^diagram-[0-9a-f]{16}$/);
});

test('a drawing takes its size from its viewBox and its node colors from the site’s properties', () => {
    assert.deepEqual(svgSize('<svg id="d" viewBox="4 4 1060.6 608">'), { width: 1061, height: 608 });
    const themed = themedSvg('<svg id="d" viewBox="0 0 10 10"><g class="node"><rect/></g></svg>', 'd');
    assert.match(themed, /^<svg id="d" viewBox="0 0 10 10"><defs><linearGradient id="d-gloss"/);
    assert.match(themed, /stop-color:var\(--blujay-diagram-node-top\)/);
    assert.match(themed, /#d \.node rect,[^{]*\{fill:url\(#d-gloss\)!important\}/);
});

test('zooming keeps its point in place and stays within the limits', () => {
    const view = zoomAround({ scale: 1, x: 0, y: 0 }, 2, { x: 100, y: 50 });
    assert.deepEqual(view, { scale: 2, x: -100, y: -50 });
    assert.equal(zoomAround({ scale: maximumScale, x: 0, y: 0 }, 2, { x: 0, y: 0 }).scale, maximumScale);
    assert.equal(clampScale(0.001), minimumScale);
});

test('panning, the wheel and a pinch', () => {
    assert.deepEqual(panBy({ scale: 2, x: 10, y: 10 }, 5, -5), { scale: 2, x: 15, y: 5 });
    assert.equal(wheelFactor(-120), zoomStep);
    assert.equal(wheelFactor(120), 1 / zoomStep);
    assert.equal(wheelFactor(0), 1);
    assert.equal(distanceBetween({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
    assert.deepEqual(midpoint({ x: 0, y: 0 }, { x: 10, y: 20 }), { x: 5, y: 10 });
});

test('a reset fits the diagram in the viewport, centered, never above its natural size', () => {
    assert.deepEqual(fittedView({ width: 400, height: 300 }, { width: 800, height: 600 }), {
        scale: 1,
        x: 200,
        y: 150,
    });
    assert.deepEqual(fittedView({ width: 1000, height: 2000 }, { width: 800, height: 1000 }), {
        scale: 0.5,
        x: 150,
        y: 0,
    });
    assert.deepEqual(fittedView({ width: 0, height: 0 }, { width: 800, height: 600 }), { scale: 1, x: 0, y: 0 });
});
