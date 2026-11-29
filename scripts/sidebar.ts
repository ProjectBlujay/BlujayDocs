// The sidebar, from the content folder as the sync and the reference left it: Home, Learn, then one collapsible group
// per module with its overview, its hand-written groups and its generated reference. Read when the config loads, so
// a module added while the dev server runs shows after a restart.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { StarlightUserConfig } from '@astrojs/starlight/types';
import { contentRoot } from './engine.ts';

type Sidebar = NonNullable<StarlightUserConfig['sidebar']>;
type Group = Extract<Sidebar[number], { items: unknown }>;

const manualSections = [['concepts', 'Concepts'], ['guides', 'Guides'], ['tutorials', 'Tutorials'], ['internals', 'Internals']];
const referenceSections = [['namespaces', 'Namespaces'], ['classes', 'Classes'], ['enums', 'Enums'], ['functions', 'Functions']];

function titleOf(file: string): string | undefined {
    if (!existsSync(file)) return undefined;
    const title = /^title:\s*(.+)$/m.exec(readFileSync(file, 'utf8'))?.[1].trim();
    return title?.startsWith('"') ? String(JSON.parse(title)) : title;
}

const hasPages = (dir: string): boolean => existsSync(dir) && readdirSync(dir).some((file) => file.endsWith('.md'));

function moduleGroup(id: string): Group {
    const dir = path.join(contentRoot, 'modules', id);
    const manual = titleOf(path.join(dir, 'index.md'));
    const items: Sidebar = [];
    if (manual) items.push({ label: 'Overview', slug: `modules/${id}` });
    for (const [folder, label] of manualSections) {
        if (hasPages(path.join(dir, folder))) items.push({ label, items: [{ autogenerate: { directory: `modules/${id}/${folder}` } }] });
    }
    const reference = titleOf(path.join(dir, 'reference', 'index.md'));
    if (reference) {
        items.push({
            label: 'Reference',
            collapsed: true,
            items: [
                { label: 'Overview', slug: `modules/${id}/reference` },
                ...referenceSections.filter(([folder]) => hasPages(path.join(dir, 'reference', folder))).map(([folder, label]) => ({
                    label, collapsed: true, items: [{ autogenerate: { directory: `modules/${id}/reference/${folder}` } }],
                })),
            ],
        });
    }
    return { label: manual ?? reference?.replace(/ API reference$/, '') ?? id, collapsed: true, items };
}

export function sidebar(): Sidebar {
    const modules = path.join(contentRoot, 'modules');
    const groups = existsSync(modules) ? readdirSync(modules).map(moduleGroup).filter((group) => group.items.length > 0) : [];
    return [
        { label: 'Home', link: '/' },
        ...(hasPages(path.join(contentRoot, 'learn')) ? [{ label: 'Learn', items: [{ autogenerate: { directory: 'learn' } }] }] : []),
        { label: 'Modules', items: groups.sort((a, b) => a.label.localeCompare(b.label)) },
    ];
}
