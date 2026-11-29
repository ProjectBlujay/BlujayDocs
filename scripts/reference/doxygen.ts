// Runs Doxygen in the engine's docs folder with the engine's Doxyfile, its settings overridden on stdin so it writes
// only XML, and only into the site's cache: nothing lands in the engine's tree.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { toPosix } from '../lib/paths.ts';
import { fail, ok, type Result } from '../lib/result.ts';
import type { Settings } from '../lib/settings.ts';

/** What a Doxygen run made: the folder of its XML, and what it warns about. */
export interface DoxygenRun {
    readonly xmlFolder: string;
    readonly warnings: readonly string[];
}

// The filter names its scratch file by the header's path alone, so two Doxygen threads filtering one header at once
// delete each other's file. The copy the site runs adds a random suffix to the name.
const scratchName = 'string(SHA1 name "${path}")';
const uniqueScratchName = `${scratchName}\nstring(RANDOM LENGTH 16 salt)\nstring(APPEND name "-\${salt}")`;

/** The engine's filter, made safe to run on many threads, or unchanged with a warning if its scratch line moved. */
export function threadSafeFilter(source: string): { text: string; threadSafe: boolean } {
    const threadSafe = source.includes(scratchName);
    return { text: source.replace(scratchName, () => uniqueScratchName), threadSafe };
}

/** Runs Doxygen and returns where its XML is. */
export function runDoxygen(settings: Settings): Result<DoxygenRun> {
    const output = path.join(settings.cacheRoot, 'doxygen');
    const xmlFolder = path.join(output, 'xml');
    rmSync(xmlFolder, { recursive: true, force: true });
    mkdirSync(path.join(output, 'filter'), { recursive: true });

    // The filter runs from the cache, so its scratch files land there rather than in the engine's build tree.
    const filter = path.join(output, 'filter', 'ModuleGroups.cmake');
    const engineFilter = threadSafeFilter(readFileSync(path.join(settings.engineDocs, 'ModuleGroups.cmake'), 'utf8'));
    writeFileSync(filter, engineFilter.text);

    const overrides = [
        'GENERATE_XML = YES',
        'GENERATE_HTML = NO',
        'XML_PROGRAMLISTING = NO',
        'QUIET = YES',
        `OUTPUT_DIRECTORY = "${toPosix(output)}"`,
        `WARN_LOGFILE = "${toPosix(output)}/warnings.log"`,
        `INPUT_FILTER = "cmake -P \\"${toPosix(filter)}\\""`,
        ...(engineFilter.threadSafe ? [] : ['NUM_PROC_THREADS = 1']),
    ];
    const doxyfile = readFileSync(path.join(settings.engineDocs, 'Doxyfile'), 'utf8');
    const run = spawnSync('doxygen', ['-'], {
        cwd: settings.engineDocs,
        input: `${doxyfile}\n${overrides.join('\n')}\n`,
        encoding: 'utf8',
    });
    if (run.error) return fail(`Couldn't run Doxygen (is it on PATH?): ${run.error.message}`);
    if (run.status !== 0) return fail(`Doxygen failed with exit code ${String(run.status)}: ${run.stderr.trim()}`);

    const warnings = engineFilter.threadSafe
        ? []
        : ["The engine's ModuleGroups.cmake changed where the site patches it, so Doxygen ran on one thread."];
    const errors = run.stderr.trim();
    return ok({ xmlFolder, warnings: errors ? [...warnings, `Doxygen printed: ${errors}`] : warnings });
}
