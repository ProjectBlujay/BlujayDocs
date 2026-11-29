// The site's configuration: Starlight with the sidebar read from the content folder, the page banner and footer, the
// sidebar's trimming per page, and the dev server's re-sync of the engine's docs. Astro requires this file's default
// export.
import { fileURLToPath } from 'node:url';
import react from '@astrojs/react';
import starlight from '@astrojs/starlight';
import type { AstroUserConfig } from 'astro';
import { defineConfig } from 'astro/config';
import { headCommit } from './scripts/lib/git.ts';
import { readSettings } from './scripts/lib/settings.ts';
import { planSidebar } from './scripts/sidebar.ts';
import { watchEngineDocs } from './scripts/sync.ts';

const settings = readSettings(process.env, fileURLToPath(new URL('.', import.meta.url)));
const sidebar = planSidebar(settings.contentRoot);
for (const warning of sidebar.warnings) console.warn(`Warning: ${warning}`);

const commit = headCommit(settings.engineRoot);
const builtFrom = commit.ok
    ? `Built from BlujayEngine ${commit.value.hash.slice(0, 10)}, ` +
      `committed ${commit.value.date.toISOString().slice(0, 10)}.`
    : '';

const config: AstroUserConfig = defineConfig({
    integrations: [
        starlight({
            title: 'Blujay',
            description: 'The documentation of Blujay, a cross-platform C++23 game engine.',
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
    vite: { define: { 'import.meta.env.BLUJAY_BUILT_FROM': JSON.stringify(builtFrom) } },
});

export default config;
