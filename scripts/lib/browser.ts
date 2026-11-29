// Playwright's Chromium from node_modules, where npm install puts it, never from a user folder. Playwright reads
// PLAYWRIGHT_BROWSERS_PATH once, when it's first imported, so it's imported here only after that's set.
import type { BrowserType } from 'playwright';

/** Playwright's Chromium, looked for in node_modules. */
export async function nodeModulesChromium(): Promise<BrowserType> {
    process.env.PLAYWRIGHT_BROWSERS_PATH ??= '0';
    const { chromium } = await import('playwright');
    return chromium;
}
