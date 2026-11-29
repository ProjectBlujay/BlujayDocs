// Keeps each page's sidebar small: every module's generated reference lists its classes, enums, functions and
// namespaces only on the pages of that module. Elsewhere its Reference group holds just its overview, so a page
// doesn't carry a link to every page of the reference (over a thousand) in its sidebar.
import { defineRouteMiddleware, type StarlightRouteData } from '@astrojs/starlight/route-data';

type Entry = StarlightRouteData['sidebar'][number];

const hasCurrent = (entry: Entry): boolean => (entry.type === 'link' ? entry.isCurrent : entry.entries.some(hasCurrent));

function trimReference(module: Entry): Entry {
    if (module.type !== 'group' || hasCurrent(module)) return module;
    return {
        ...module,
        entries: module.entries.map((section) => section.type === 'group' && section.label === 'Reference'
            ? { ...section, entries: section.entries.filter((entry) => entry.type === 'link') }
            : section),
    };
}

export const onRequest = defineRouteMiddleware((context) => {
    const route = context.locals.starlightRoute;
    route.sidebar = route.sidebar.map((entry) => entry.type === 'group' && entry.label === 'Modules'
        ? { ...entry, entries: entry.entries.map(trimReference) }
        : entry);
});
