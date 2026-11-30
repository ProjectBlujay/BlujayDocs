// The site's configuration: Starlight with the sidebar read from the content folder, the page banner and footer, the
// sidebar's trimming per page, and the dev server's re-sync of the engine's docs. Astro requires this file's default
// export.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@astrojs/react';
import starlight from '@astrojs/starlight';
import type { AstroUserConfig } from 'astro';
import { defineConfig } from 'astro/config';
import { headCommit } from './scripts/lib/git.ts';
import { readSettings } from './scripts/lib/settings.ts';
import { planSidebar } from './scripts/sidebar.ts';
import { headerLogo, publicLogo } from './scripts/sync/logo.ts';
import { watchEngineDocs } from './scripts/sync.ts';

const settings = readSettings(process.env, fileURLToPath(new URL('.', import.meta.url)));
const sidebar = planSidebar(settings.contentRoot);
for (const warning of sidebar.warnings) console.warn(`Warning: ${warning}`);

const commit = headCommit(settings.engineRoot);
const builtFrom = commit.ok
    ? `Built from BlujayEngine ${commit.value.hash.slice(0, 10)}, ` +
      `committed ${commit.value.date.toISOString().slice(0, 10)}.`
    : '';

// The engine's logo, which the sync copies from its Editor's resources: in the header, beside the title, since its own
// wordmark is too small to read at the header's height; and in the home page's banner. Missing, the site goes without.
const hasHeaderLogo = existsSync(path.join(settings.siteRoot, headerLogo));
const homeLogo = existsSync(path.join(settings.siteRoot, publicLogo)) ? 'favicon.png' : '';

const config: AstroUserConfig = defineConfig({
    integrations: [
        starlight({
            title: 'Blujay',
            description: 'The documentation of Blujay, a cross-platform C++23 game engine.',
            ...(hasHeaderLogo ? { logo: { src: `./${headerLogo}`, alt: '' } } : {}),
            favicon: '/favicon.ico',
            head: [
                { tag: 'link', attrs: { rel: 'icon', type: 'image/png', href: '/favicon.png' } },
                { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' } },
            ],
            customCss: ['./src/styles/theme.css'],
            // The engine's shaders are Slang, which Shiki doesn't know; HLSL's highlighting is close.
            expressiveCode: { shiki: { langAlias: { slang: 'hlsl' } } },
            sidebar: [...sidebar.sidebar],
            routeMiddleware: './src/routeData.ts',
            components: {
                PageTitle: './src/components/PageTitle.astro',
                Footer: './src/components/Footer.astro',
            },
        }),
        react(),
        {
            // The dev server re-syncs the pages when the engine's docs change.
            name: 'blujay-engine-docs',
            hooks: {
                'astro:server:setup': ({ server, logger }) => {
                    const watcher = watchEngineDocs(settings, (result) => {
                        if (!result.ok) logger.error(result.error);
                        else for (const line of [...result.value.summary, ...result.value.warnings]) logger.info(line);
                    });
                    // A config change restarts the server; its watcher goes with it rather than piling up.
                    server.httpServer?.once('close', () => watcher.close());
                },
            },
        },
    ],
    vite: {
        define: {
            'import.meta.env.BLUJAY_BUILT_FROM': JSON.stringify(builtFrom),
            'import.meta.env.BLUJAY_HOME_LOGO': JSON.stringify(homeLogo),
        },
    },
});

export default config;
