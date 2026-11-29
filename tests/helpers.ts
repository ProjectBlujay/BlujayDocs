// What the tests share: a temporary folder removed when its test ends, and settings for a site and engine in it.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { TestContext } from 'node:test';
import { readSettings, type Settings } from '../scripts/lib/settings.ts';

/** A new empty folder, removed after the test. */
export function temporaryFolder(test: TestContext): string {
    const folder = mkdtempSync(path.join(tmpdir(), 'blujay-docs-test-'));
    test.after(() => rmSync(folder, { recursive: true, force: true }));
    return folder;
}

/** Writes files (paths relative to a root, with their text) and returns the root. */
export function writeFiles(root: string, files: Readonly<Record<string, string>>): string {
    for (const [file, text] of Object.entries(files)) {
        const full = path.join(root, file);
        mkdirSync(path.dirname(full), { recursive: true });
        writeFileSync(full, text);
    }

    return root;
}

/** Settings for a site in `root/site` and an engine in `root/engine`. */
export function testSettings(root: string, environment: NodeJS.ProcessEnv = {}): Settings {
    return readSettings({ BLUJAY_ENGINE: path.join(root, 'engine'), ...environment }, path.join(root, 'site'));
}

/** The fixtures folder of Doxygen's XML. */
export const doxygenFixtures: string = path.join(import.meta.dirname, 'fixtures', 'doxygen');
