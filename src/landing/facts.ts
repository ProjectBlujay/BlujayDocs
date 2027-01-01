// What the landing pages need besides the engine's facts: reading those facts safely, the repository's address, and
// URLs under the site's base. Pure, so the tests run it; src/landing/data.ts reads the facts' file.
import type { LandingData } from '../../scripts/sync/landing.ts';

/** No facts: what the pages show before the first sync. */
export const noFacts: LandingData = {
    modules: [],
    demos: [],
    sample: undefined,
    diagram: undefined,
    commit: undefined,
    roadmap: [],
};

/** The facts in a parsed JSON value, or none if it isn't a landing file. */
export function landingDataOf(value: unknown): LandingData {
    if (typeof value !== 'object' || value === null) return noFacts;

    const { modules, demos, roadmap } = value as { modules?: unknown; demos?: unknown; roadmap?: unknown };
    if (!Array.isArray(modules) || !Array.isArray(demos)) return noFacts;

    // A file from before the roadmap was synced has none: its pages show no steps until the next sync.
    return Array.isArray(roadmap) ? (value as LandingData) : { ...(value as LandingData), roadmap: [] };
}

/**
 * The repository the GitHub buttons open: this site's, since the engine's is private and would show visitors a 404.
 * shortcut: point it at https://github.com/ProjectBlujay/BlujayEngine once the engine's repository is public.
 */
export const repositoryUrl = 'https://github.com/ProjectBlujay/BlujayDocs';

/** A route from the site's root as a URL under the site's base, with a trailing slash before its anchor, if it has one ("" is the root). */
export function siteUrl(base: string, route: string): string {
    const root = base.endsWith('/') ? base : `${base}/`;
    const [page = '', anchor] = route.split('#');
    const trimmed = page.replace(/^\/+|\/+$/g, '');
    return `${root}${trimmed && `${trimmed}/`}${anchor ? `#${anchor}` : ''}`;
}
