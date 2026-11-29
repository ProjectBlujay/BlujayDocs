// Keeps each page's sidebar small: a module's generated reference lists its classes, enums, functions and namespaces
// only on that module's own pages. Elsewhere its Reference group holds just its overview, so a page doesn't carry a
// link to every page of the reference (over a thousand) in its sidebar.
import {
    defineRouteMiddleware,
    type RouteMiddlewareHandler,
    type StarlightRouteData,
} from '@astrojs/starlight/route-data';

type Entry = StarlightRouteData['sidebar'][number];

function currentHref(entries: readonly Entry[]): string | undefined {
    for (const entry of entries) {
        const href = entry.type === 'link' ? (entry.isCurrent ? entry.href : undefined) : currentHref(entry.entries);
        if (href) return href;
    }

    return undefined;
}

/** An entry with every Reference group trimmed to its links unless the current page is in its module. */
export function trimReferences(entry: Entry, current: string): Entry {
    if (entry.type === 'link') return entry;

    if (entry.label === 'Reference') {
        const overview = entry.entries.find((item) => item.type === 'link');
        const modulePrefix = overview?.type === 'link' ? overview.href.replace(/reference\/?$/, '') : '';
        if (modulePrefix && current.startsWith(modulePrefix)) return entry;

        return { ...entry, entries: entry.entries.filter((item) => item.type === 'link') };
    }

    return { ...entry, entries: entry.entries.map((item) => trimReferences(item, current)) };
}

/** A sidebar with each Reference group trimmed but the current page's module's; with no current page, all of them. */
export function trimmedSidebar(sidebar: readonly Entry[]): Entry[] {
    const current = currentHref(sidebar) ?? '';
    return sidebar.map((entry) => trimReferences(entry, current));
}

export const onRequest: RouteMiddlewareHandler = defineRouteMiddleware((context) => {
    const route = context.locals.starlightRoute;
    route.sidebar = trimmedSidebar(route.sidebar);
});
