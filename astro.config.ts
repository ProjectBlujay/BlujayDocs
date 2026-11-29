import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import react from '@astrojs/react';
import { sidebar } from './scripts/sidebar.ts';
import { watchEngineDocs } from './scripts/sync.ts';

// https://astro.build/config
export default defineConfig({
    integrations: [
        starlight({
            title: 'Blujay',
            description: "The documentation of Blujay, a cross-platform C++23 game engine.",
            customCss: ['./src/styles/theme.css'],
            sidebar: sidebar(),
            routeMiddleware: './src/routeData.ts',
        }),
        react(),
        {
            // The dev server re-syncs the pages when the engine's docs change.
            name: 'blujay-engine-docs',
            hooks: {
                'astro:server:setup': ({ logger }) => watchEngineDocs((message) => logger.info(message)),
            },
        },
    ],
});
