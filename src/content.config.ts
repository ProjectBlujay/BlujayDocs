// The docs collection: Starlight's schema, with the status the engine's pages give their module (Experimental, Beta
// or Stable), which the page banner shows.

import { defineCollection } from 'astro:content';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';
import { z } from 'astro/zod';

export const collections = {
    docs: defineCollection({
        loader: docsLoader(),
        schema: docsSchema({
            extend: z.object({
                status: z.enum(['Experimental', 'Beta', 'Stable']).optional(),
                module: z.string().optional(),
            }),
        }),
    }),
};
