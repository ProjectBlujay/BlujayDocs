// The page banner's breadcrumbs, from the sidebar Starlight gives each page: the groups from the top down to the
// page's own link, each linking its first page, the domain groups left out (Docs > Modules > Application > Guides).
import type { StarlightRouteData } from '@astrojs/starlight/route-data';
import { domains, otherDomain } from '../scripts/lib/domains.ts';

type Entry = StarlightRouteData['sidebar'][number];
type Group = Extract<Entry, { type: 'group' }>;

/** A step of the path to a page. */
export interface Crumb {
    readonly label: string;
    readonly href: string;
}

const domainNames: ReadonlySet<string> = new Set([...domains.map((domain) => domain.name), otherDomain]);

function groupsTo(entries: readonly Entry[]): Group[] | undefined {
    for (const entry of entries) {
        if (entry.type === 'link') {
            if (entry.isCurrent) return [];
            continue;
        }

        const below = groupsTo(entry.entries);
        if (below) return [entry, ...below];
    }

    return undefined;
}

function firstHref(entries: readonly Entry[]): string | undefined {
    for (const entry of entries) {
        const href = entry.type === 'link' ? entry.href : firstHref(entry.entries);
        if (href) return href;
    }

    return undefined;
}

/** The breadcrumbs of the page the sidebar marks current; none on the home page. */
export function breadcrumbsOf(sidebar: readonly Entry[], homeHref: string): Crumb[] {
    const groups = groupsTo(sidebar);
    if (!groups || groups.length === 0) return [];

    const crumbs = groups
        .filter((group) => !domainNames.has(group.label))
        .map((group) => ({
            label: group.label,
            href: group.label === 'Modules' ? `${homeHref}#the-modules` : (firstHref(group.entries) ?? homeHref),
        }));
    return [{ label: 'Docs', href: homeHref }, ...crumbs];
}
