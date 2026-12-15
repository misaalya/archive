import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const lab = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/lab' }),
  schema: z.object({
    title: z.string(),
    publishedAt: z.string(),
    sortDate: z.coerce.date(),
    author: z.string().default('Reelva'),
    tag: z.enum(['MODEL', 'DATASET', 'NOTES']).default('NOTES'),
    summary: z.string(),
    draft: z.boolean().default(false),
  }),
});

export const collections = { lab };
