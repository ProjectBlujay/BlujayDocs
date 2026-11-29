// What the page banner shows under the title: the page's summary, only when its front matter gives one of its own. A
// description the site took from the page's first sentence (marked `excerpt`) would repeat the paragraph below.

/** The front matter fields the banner's summary reads. */
export interface SummaryFields {
    readonly description?: string | undefined;
    readonly excerpt?: boolean | undefined;
}

/** The summary line the banner shows, or undefined for none. */
export function bannerSummary(fields: SummaryFields): string | undefined {
    if (fields.excerpt || !fields.description) return undefined;

    return fields.description;
}
