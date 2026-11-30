// Checks that the site's own files are written in American English: each British spelling of a word list is an error
// with its American one. A word list, not a dictionary, so names and code never need an allowlist.
//
//     node scripts/check-spelling.ts
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { relativePosix, walk } from './lib/paths.ts';
import { fail, ok, type Result } from './lib/result.ts';
import { finishRun, type RunReport } from './lib/run.ts';
import { readSettings } from './lib/settings.ts';

// British stems and their American spellings; a match is a whole word starting with the stem.
const britishToAmerican: Readonly<Record<string, string>> = {
    colour: 'color',
    favour: 'favor',
    behaviour: 'behavior',
    honour: 'honor',
    armour: 'armor',
    neighbour: 'neighbor',
    flavour: 'flavor',
    labour: 'labor',
    humour: 'humor',
    grey: 'gray',
    centre: 'center',
    metre: 'meter',
    theatre: 'theater',
    litre: 'liter',
    fibre: 'fiber',
    defence: 'defense',
    offence: 'offense',
    licence: 'license',
    catalogue: 'catalog',
    dialogue: 'dialog',
    analyse: 'analyze',
    paralyse: 'paralyze',
    realise: 'realize',
    organise: 'organize',
    recognise: 'recognize',
    initialise: 'initialize',
    optimise: 'optimize',
    normalise: 'normalize',
    serialise: 'serialize',
    summarise: 'summarize',
    customise: 'customize',
    prioritise: 'prioritize',
    synchronise: 'synchronize',
    categorise: 'categorize',
    emphasise: 'emphasize',
    minimise: 'minimize',
    maximise: 'maximize',
    utilise: 'utilize',
    visualise: 'visualize',
    travelled: 'traveled',
    travelling: 'traveling',
    modelling: 'modeling',
    labelled: 'labeled',
    labelling: 'labeling',
    cancelled: 'canceled',
    cancelling: 'canceling',
    signalled: 'signaled',
    programme: 'program',
    whilst: 'while',
    amongst: 'among',
};

const checkedFile = /\.(ts|tsx|astro|css|md|json|mjs)$/;
const skippedTopLevel = new Set(['node_modules', 'dist', '.astro', '.cache', '.git']);
const generatedContent = /^src\/content\/docs\//;
// This file names the British spellings it looks for.
const namesBritishSpellings = 'scripts/check-spelling.ts';

/** Each British spelling in a text, as "line: word (write american)". */
export function britishSpellings(text: string): string[] {
    const stems = Object.keys(britishToAmerican).join('|');
    // HTML's own attribute names, such as aria-labelledby, keep the standard's spelling.
    const pattern = new RegExp(`(?<!aria-)\\b(${stems})[a-z]*`, 'gi');
    return text.split('\n').flatMap((line, index) =>
        [...line.matchAll(pattern)].map((match) => {
            const stem = (match[1] ?? '').toLowerCase();
            return `${index + 1}: ${match[0]} (write ${britishToAmerican[stem] ?? ''})`;
        }),
    );
}

/** Checks every file of the site's own that's text. */
export function checkSpelling(siteRoot: string): Result<RunReport> {
    const files = readdirSync(siteRoot, { withFileTypes: true })
        .filter((entry) => !skippedTopLevel.has(entry.name))
        .flatMap((entry) => {
            const full = path.join(siteRoot, entry.name);
            return entry.isDirectory() ? walk(full) : [full];
        })
        .map((file) => relativePosix(siteRoot, file))
        .filter((file) => checkedFile.test(file) && !generatedContent.test(file) && file !== 'package-lock.json');

    const findings = files
        .filter((file) => file !== namesBritishSpellings)
        .flatMap((file) =>
            britishSpellings(readFileSync(path.join(siteRoot, file), 'utf8')).map((line) => `${file}:${line}`),
        );
    if (findings.length)
        return fail(`British spellings (the site is in American English):\n  ${findings.join('\n  ')}`);

    return ok({ summary: [`Checked the spelling of ${files.length} files.`], warnings: [] });
}

if (import.meta.main) finishRun(checkSpelling(readSettings().siteRoot));
