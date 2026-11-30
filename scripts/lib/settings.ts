// Where the engine and the site's generated files are, and the URLs pages link to, read once from the environment so
// every script and test passes the same settings around instead of reading globals.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The folders and URLs every script works with. */
export interface Settings {
    /** The site's own folder. */
    readonly siteRoot: string;
    /** The engine's repository (BLUJAY_ENGINE). */
    readonly engineRoot: string;
    /** The engine's docs folder, the source of every page. */
    readonly engineDocs: string;
    /** Where the sync and the reference write the docs: the docs/ folder of Starlight's content, generated and
     * git-ignored, so every page's route starts with /docs/. Routes the scripts compute are relative to it. */
    readonly contentRoot: string;
    /** Doxygen's output and the reference's index, git-ignored. */
    readonly cacheRoot: string;
    /** A source browser's base URL for links into the engine's code (BLUJAY_SOURCE_URL), or empty. */
    readonly sourceUrl: string;
    /** The base URL of an editor for the engine's files (BLUJAY_EDIT_URL), or empty. */
    readonly editUrl: string;
    /** The path the site is served under (BLUJAY_BASE), with a slash at each end: "/" locally, "/BlujayDocs/" on
     * GitHub Pages. */
    readonly basePath: string;
    /** The site's address when it's published (BLUJAY_SITE, as https://projectblujay.github.io), or empty. */
    readonly siteAddress: string;
}

/** The route the docs live under: the landing pages have the site's root, the docs and the reference /docs/. */
export const docsBase = 'docs';

const defaultSiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The settings for a site folder, from an environment (the process's by default). */
export function readSettings(
    environment: NodeJS.ProcessEnv = process.env,
    siteRoot: string = defaultSiteRoot,
): Settings {
    const engineRoot = path.resolve(siteRoot, environment.BLUJAY_ENGINE ?? '../BlujayEngine');
    const trimSlashes = (url: string | undefined): string => (url ?? '').replace(/\/+$/, '');
    const base = (environment.BLUJAY_BASE ?? '').replace(/^\/+|\/+$/g, '');

    return {
        siteRoot,
        engineRoot,
        engineDocs: path.join(engineRoot, 'docs'),
        contentRoot: path.join(siteRoot, 'src', 'content', 'docs', docsBase),
        cacheRoot: path.join(siteRoot, '.cache'),
        sourceUrl: trimSlashes(environment.BLUJAY_SOURCE_URL),
        editUrl: trimSlashes(environment.BLUJAY_EDIT_URL),
        basePath: base ? `/${base}/` : '/',
        siteAddress: trimSlashes(environment.BLUJAY_SITE),
    };
}
