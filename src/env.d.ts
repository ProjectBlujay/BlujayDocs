// The values astro.config.ts gives the pages at build time, beside Astro's own (BASE_URL and the rest).
/// <reference types="astro/client" />

interface ImportMetaEnv {
    /** "Built from BlujayEngine <commit>, ..." for the footer, or empty when the engine's git couldn't be read. */
    readonly BLUJAY_BUILT_FROM: string;
    /** The logo's file in public/ for the home page's banner, or empty when the engine had none to copy. */
    readonly BLUJAY_HOME_LOGO: string;
}
