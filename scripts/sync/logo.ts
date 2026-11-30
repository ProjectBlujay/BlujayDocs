// The engine's logo on the site: the Editor's app icon (Editor/resources/AppIcon.ico and AppIcon.png, which the
// Doxyfile uses too) copied into the site's generated, git-ignored places: favicon.ico and favicon.png in public/, an
// apple-touch-icon drawn from the .png at 180 px, and the header's logo in src/assets/. The engine stays the source: a
// file it lacks is a warning, and the site builds without that icon.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

/** One icon the site takes from the engine: where from, where to, and the size to draw it at, if not its own. */
export interface LogoCopy {
    readonly from: string;
    readonly to: string;
    readonly size?: number;
}

/** The engine's icon files, from its root. */
export const engineIcon = { ico: 'Editor/resources/AppIcon.ico', png: 'Editor/resources/AppIcon.png' } as const;

/** Where the header's logo goes, from the site's root (git-ignored, as every copy here). */
export const headerLogo = 'src/assets/logo.png';

/** Where the home page's banner and browsers find the logo as a PNG, from the site's root. */
export const publicLogo = 'public/favicon.png';

/** The icons the site takes from the engine. */
export function logoCopies(engineRoot: string, siteRoot: string): LogoCopy[] {
    const engine = (file: string): string => path.join(engineRoot, file);
    const site = (file: string): string => path.join(siteRoot, file);
    return [
        { from: engine(engineIcon.ico), to: site('public/favicon.ico') },
        { from: engine(engineIcon.png), to: site(publicLogo) },
        { from: engine(engineIcon.png), to: site('public/apple-touch-icon.png'), size: 180 },
        { from: engine(engineIcon.png), to: site(headerLogo) },
    ];
}

/** Copies (or draws) each icon whose source exists and whose copy differs; warns once of each missing source. */
export async function copyLogo(copies: readonly LogoCopy[]): Promise<string[]> {
    const missing = new Map<string, string[]>();
    for (const copy of copies) {
        if (!existsSync(copy.from)) {
            missing.set(copy.from, [...(missing.get(copy.from) ?? []), path.basename(copy.to)]);
            continue;
        }

        const source = readFileSync(copy.from);
        const bytes = copy.size ? await sharp(source).resize(copy.size, copy.size).png().toBuffer() : source;
        if (existsSync(copy.to) && readFileSync(copy.to).equals(bytes)) continue;

        mkdirSync(path.dirname(copy.to), { recursive: true });
        writeFileSync(copy.to, bytes);
    }

    return [...missing].map(
        ([from, targets]) => `The engine has no ${from}, so the site goes without ${targets.join(', ')}.`,
    );
}
