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
const plannedSidebar = JSON.stringify(sidebar.sidebar);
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

// Published addresses that moved, each reference entry to the module that has it now.
const movedEntries = [
    {
        from: 'application',
        to: 'application-windowing',
        entries: [
            'classes/inputevent',
            'classes/textinputarea',
            'classes/window',
            'classes/windowdesc',
            'enums/cursorshape',
            'enums/inputeventkind',
            'enums/key',
            'enums/keymodifier',
            'enums/mousebutton',
            'enums/windowerror',
            'functions/getprimarymodifier',
        ],
    },
    { from: 'tags', to: 'tags-attributes', entries: ['classes/tagname', 'functions/tags-istagname'] },
];
const redirects = Object.fromEntries(
    // Astro puts the base path before the old address, but not before the new one.
    movedEntries.flatMap(({ from, to, entries }) =>
        entries.map((entry) => [
            `/docs/modules/${from}/reference/${entry}`,
            `${settings.basePath}docs/modules/${to}/reference/${entry}/`,
        ]),
    ),
);

const config: AstroUserConfig = defineConfig({
    // Where the site is published, from the environment the deploy sets: GitHub Pages serves it under /BlujayDocs/.
    // Locally both are unset, and the site is served from the root.
    ...(settings.siteAddress ? { site: settings.siteAddress } : {}),
    base: settings.basePath,
    redirects,
    integrations: [
        starlight({
            title: 'Blujay',
            description: 'The documentation of Blujay, a cross-platform C++23 game engine.',
            ...(hasHeaderLogo ? { logo: { src: `./${headerLogo}`, alt: '' } } : {}),
            // Its PNG and apple-touch icons go in each page's head in src/routeData.ts, under the site's base path.
            favicon: '/favicon.ico',
            customCss: ['./src/styles/shared.css', './src/styles/theme.css'],
            // The engine's shaders are Slang, which Shiki doesn't know; HLSL's highlighting is close.
            expressiveCode: { shiki: { langAlias: { slang: 'hlsl' } } },
            sidebar: [...sidebar.sidebar],
            routeMiddleware: './src/routeData.ts',
            // The site's own 404 page (src/pages/404.astro) is a landing page, since a missing address may be anywhere.
            disable404Route: true,
            components: {
                PageTitle: './src/components/PageTitle.astro',
                Footer: './src/components/Footer.astro',
                Header: './src/components/SiteHeader.astro',
                MobileMenuFooter: './src/components/MenuFooter.astro',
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

                    // The sidebar is planned when the config loads, so a page added or removed in the content folder
                    // (a sync, a reference run) that changes it restarts the server, as a config change does.
                    let replan: ReturnType<typeof setTimeout> | undefined;
                    const onContentChange = (file: string): void => {
                        if (path.relative(settings.contentRoot, file).startsWith('..')) return;
                        clearTimeout(replan);
                        replan = setTimeout(() => {
                            if (JSON.stringify(planSidebar(settings.contentRoot).sidebar) === plannedSidebar) return;
                            logger.info('The content folder changed the sidebar: restarting to show it.');
                            server.watcher.emit('change', fileURLToPath(import.meta.url));
                        }, 1000);
                    };
                    server.watcher.on('add', onContentChange).on('unlink', onContentChange);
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
