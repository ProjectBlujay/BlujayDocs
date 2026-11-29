// Installs the headless Chromium that draws the Mermaid diagrams into node_modules, where the sync looks for it, so
// nothing lands in a user folder. npm install runs it.
//
//     node scripts/install-browser.ts
import { spawnSync } from 'node:child_process';
import { fail, ok } from './lib/result.ts';
import { finishRun } from './lib/run.ts';

const install = spawnSync('npx', ['playwright', 'install', 'chromium-headless-shell'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: '0' },
});
const failure = `Playwright couldn't install the browser that draws the diagrams (exit code ${String(install.status)}).`;
finishRun(install.status === 0 ? ok({ summary: [], warnings: [] }) : fail(failure));
