// The docs collection: Starlight's schema, with the status the engine's pages give their module (Experimental, Beta
// or Stable), which the page banner shows, and whether a page's description is only an excerpt of its text.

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
                // The description is the page's own first sentence, not a summary of its own: the banner hides it.
                excerpt: z.boolean().optional(),
            }),
        }),
    }),
};
