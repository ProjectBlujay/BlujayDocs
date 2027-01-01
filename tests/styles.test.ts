// Keeps the docs and the landing pages looking alike: what both have is styled once, in src/styles/shared.css, and
// theme.css (the docs) and landing.css (the landing pages) may size and place it but never restyle or copy it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const styles = path.resolve(import.meta.dirname, '../src/styles');
const read = (file: string): string => readFileSync(path.join(styles, file), 'utf8');

/** What gives a piece its look, as opposed to its size and place. */
const lookProperty = /^(background|border|box-shadow|text-shadow|color$|(-webkit-)?backdrop-filter)/;
/** The materials only shared.css may use: a rule elsewhere that uses one is a copy of a shared piece. */
const material =
    /var\(--blujay-(tile|tile-edge|tile-strip|tile-strip-hover|glass|glass-solid|gloss-button|gloss-border|selected|code-tab|code-tab-edge|code-tab-text)\)/;

interface Rule {
    readonly selectors: readonly string[];
    readonly properties: readonly string[];
    readonly body: string;
}

/** The rules of a style sheet, those inside an @media or @supports among them. */
function rulesOf(css: string): Rule[] {
    return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
        // Split at the commas outside parentheses.
        selectors: (selector ?? '').split(/,(?![^(]*\))/).map((each) => each.trim().replace(/\s+/g, ' ')),
        properties: [...(body ?? '').matchAll(/(?:^|;)\s*([\w-]+)\s*:/g)].map(([, property]) => property ?? ''),
        body: body ?? '',
    }));
}

/**
 * What a selector styles: the classes of its last part, or for a table's parts, which have none, their tags; with the
 * ::before or ::after it draws, which is a piece of its own.
 */
function piecesOf(selector: string): string[] {
    const last = selector.split(/[\s>+~]+(?![^([]*[)\]])/).at(-1) ?? '';
    const drawn = /::[\w-]+/.exec(last)?.[0] ?? '';
    const names = last.match(/\.[\w-]+/g) ?? last.match(/\b(table|th|td)\b/g) ?? [];
    return names.map((name) => name + drawn);
}

/** What's wrong with a sheet beside the shared one: each shared piece it restyles, and each material it uses. */
function problemsOf(sheet: string, shared: string): string[] {
    const pieces = new Set(rulesOf(shared).flatMap((rule) => rule.selectors.flatMap(piecesOf)));
    return rulesOf(sheet).flatMap((rule) => {
        const name = rule.selectors.join(', ');
        const restyled = rule.selectors.flatMap(piecesOf).some((piece) => pieces.has(piece))
            ? rule.properties.filter((property) => lookProperty.test(property))
            : [];
        const copied = material.exec(rule.body);
        return [
            ...restyled.map((property) => `${name} sets ${property}: move it to shared.css`),
            ...(copied ? [`${name} uses ${copied[0]}: only shared.css may, so list the selector there`] : []),
        ];
    });
}

test('the docs and the landing pages restyle nothing they share, and copy none of it', () => {
    for (const file of ['theme.css', 'landing.css']) assert.deepEqual(problemsOf(read(file), read('shared.css')), []);
});

test('a restyled piece and a copied one are caught, wherever they are, and a size or a place is not', () => {
    const shared = '.panel, .tile h3 { background: var(--blujay-tile); }\n.page :is(th, td) { border: 0; }';
    const problems = (sheet: string): number => problemsOf(sheet, shared).length;

    assert.equal(problems('.landing .panel:hover { color: red; }'), 1);
    assert.equal(problems('@media (min-width: 1rem) { .panel { border-color: red; } }'), 1);
    assert.equal(problems('.matrix thead th { background: red; }'), 1);
    assert.equal(problems('.card { background: var(--blujay-tile); }'), 1);
    assert.equal(problems('.panel { padding: 1rem; margin: 0; }\n.panel p { color: red; }'), 0);
});

test('both halves of the site load the shared look before their own', () => {
    const root = path.resolve(styles, '../..');
    const layout = readFileSync(path.join(root, 'src/layouts/Landing.astro'), 'utf8');
    const config = readFileSync(path.join(root, 'astro.config.ts'), 'utf8');
    for (const text of [layout, config]) {
        assert.ok(text.includes('styles/shared.css'));
        assert.ok(text.indexOf('styles/shared.css') < text.indexOf("styles/theme.css'"));
    }
});

test("the shared look puts Starlight's layers in Starlight's own order, before any rule", () => {
    // Read from the package: an update that adds a layer fails here until shared.css has it too.
    const layers = path.resolve(styles, '../../node_modules/@astrojs/starlight/dist/style/layers.css');
    const order = (css: string): string => (/@layer ([^;{]+);/.exec(css)?.[1] ?? '').replace(/\s+/g, ' ');
    const shared = read('shared.css').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.notEqual(order(readFileSync(layers, 'utf8')), '');
    assert.equal(order(shared), order(readFileSync(layers, 'utf8')));
    assert.ok(shared.trimStart().startsWith('@layer '));
});
