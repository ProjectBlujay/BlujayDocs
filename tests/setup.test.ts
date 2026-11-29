// The test setup itself: a warning a test didn't expect fails it, even when the code under test catches the throw,
// and so does a process warning. Each case runs in a child test run, since it must fail.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { temporaryFolder, writeFiles } from './helpers.ts';

const setup = pathToFileURL(path.join(import.meta.dirname, 'setup.ts')).href;

function runTest(context: Parameters<typeof temporaryFolder>[0], body: string): number | null {
    const folder = writeFiles(temporaryFolder(context), {
        'probe.test.mjs': `import { test } from 'node:test';\ntest('probe', async () => {\n${body}\n});\n`,
    });
    // Without NODE_TEST_CONTEXT, which would make the child report to this run instead of failing on its own.
    const { NODE_TEST_CONTEXT: _, ...environment } = process.env;
    const run = spawnSync(process.execPath, ['--test', '--import', setup, path.join(folder, 'probe.test.mjs')], {
        encoding: 'utf8',
        env: environment,
    });
    return run.status;
}

test('a clean test passes', (context) => {
    assert.equal(runTest(context, ''), 0);
});

test('a warning fails its test, even when the code catches the throw', (context) => {
    assert.notEqual(runTest(context, "console.warn('x');"), 0);
    assert.notEqual(runTest(context, "try { console.error('x'); } catch {}"), 0);
});

test('a process warning fails its test', (context) => {
    assert.notEqual(
        runTest(context, "process.emitWarning('w'); await new Promise((resolve) => setImmediate(resolve));"),
        0,
    );
});
