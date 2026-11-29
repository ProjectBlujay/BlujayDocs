// The values astro.config.ts gives the pages at build time.
interface ImportMetaEnv {
    /** "Built from BlujayEngine <commit>, ..." for the footer, or empty when the engine's git couldn't be read. */
    readonly BLUJAY_BUILT_FROM: string;
}
