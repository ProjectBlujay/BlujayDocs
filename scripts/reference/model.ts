// Reads Doxygen's XML into each module's public declarations, with the route of every page and the anchor of every
// entry. A module is a Doxygen group the engine's filter (docs/ModuleGroups.cmake) made for its public headers; only
// declarations in namespace Blu, outside any Private or Detail namespace, and their public members are kept.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fallbackModuleId, placementOfGroup } from '../lib/domains.ts';
import { fail, ok, type Result } from '../lib/result.ts';
import { child, childrenOf, readXml, textOf, type XmlNode } from '../lib/xml.ts';

/** A class, struct or union and its page. */
export interface ClassModel {
    readonly compound: XmlNode;
    readonly name: string;
    /** The name without its namespaces: "Window", or "Window::Desc" for a nested class. */
    readonly display: string;
    readonly route: string;
    /** Its public members, friends left out. */
    readonly members: readonly XmlNode[];
}

/** A namespace-level enum and its page. */
export interface EnumModel {
    readonly declaration: XmlNode;
    readonly name: string;
    readonly route: string;
}

/** A namespace-level function's overloads and their page. */
export interface FunctionGroup {
    readonly name: string;
    readonly overloads: readonly XmlNode[];
    readonly route: string;
}

/** A namespace the module declares something in, and its page. */
export interface NamespaceModel {
    readonly name: string;
    readonly route: string;
    readonly compound: XmlNode | undefined;
}

/** A module's public declarations. */
export interface ModuleModel {
    /** Doxygen's group, without "Module_". */
    readonly group: string;
    readonly id: string;
    readonly title: string;
    /** The module's folder in the engine ("Engine/Renderer/modules/Raster/"). */
    readonly codeFolder: string;
    /** The route of the module's reference index. */
    readonly route: string;
    readonly classes: readonly ClassModel[];
    readonly enums: readonly EnumModel[];
    readonly functionGroups: readonly FunctionGroup[];
    readonly typedefs: readonly XmlNode[];
    readonly variables: readonly XmlNode[];
    readonly macros: readonly XmlNode[];
    readonly namespaces: readonly NamespaceModel[];
}

/** Where a declaration's entry is: its page's route, and its anchor there (empty for the page itself). */
export interface Target {
    readonly route: string;
    readonly anchor: string;
}

/** Every module, and the target of every declaration by its Doxygen id. */
export interface ReferenceModel {
    readonly modules: readonly ModuleModel[];
    readonly targets: ReadonlyMap<string, Target>;
    readonly warnings: readonly string[];
}

const hiddenScope = /(^|::)(Private|Detail)(::|$)/;

/** The text of a node's child. */
export function textOfChild(node: XmlNode | undefined, tag: string): string {
    return textOf(child(node, tag)).trim();
}

/** A qualified name's parts, "::" inside template arguments left alone. */
export function splitScope(name: string): string[] {
    const parts: string[] = [];
    let depth = 0;
    let start = 0;
    for (let index = 0; index < name.length; index++) {
        if (name[index] === '<') depth++;
        else if (name[index] === '>') depth--;
        else if (depth === 0 && name.startsWith('::', index)) {
            parts.push(name.slice(start, index));
            start = index + 2;
            index++;
        }
    }

    parts.push(name.slice(start));
    return parts;
}

/** The last part of a qualified name. */
export function lastPart(name: string): string {
    return splitScope(name).at(-1) ?? name;
}

/** The scope a qualified name is declared in ("Blu::RHI" for "Blu::RHI::Device"). */
export function scopeOf(name: string): string {
    return splitScope(name).slice(0, -1).join('::');
}

/** A name without its template arguments; an operator's own `<` (`operator<`, `operator<<=`) stays. */
export function withoutTemplate(name: string): string {
    for (const match of name.matchAll(/operator\s*[^\w\s]*|</g)) {
        if (match[0] === '<') return name.slice(0, match.index).trim();
    }

    return name.trim();
}

// Each operator's symbols spelled as words, so every operator has its own address, which adding another never moves.
const operatorWords: Readonly<Record<string, string>> = {
    '()': 'call',
    '[]': 'index',
    '+': 'plus',
    '-': 'minus',
    '*': 'star',
    '/': 'slash',
    '%': 'percent',
    '^': 'caret',
    '&': 'amp',
    '|': 'pipe',
    '~': 'tilde',
    '!': 'not',
    '=': 'eq',
    '<': 'lt',
    '>': 'gt',
    ',': 'comma',
};

function spelledOperator(name: string): string {
    return name.replace(/operator\s*(\(\)|\[\]|[-+*/%^&|~!=<>,]+)$/, (_, symbols: string) => {
        const parts = operatorWords[symbols] ? [symbols] : [...symbols];
        return `operator-${parts.map((part) => operatorWords[part]).join('-')}`;
    });
}

/** A name as a page's file name or an anchor: lowercase words joined by hyphens, an operator's symbols spelled out. */
export function slugify(name: string): string {
    const slug = spelledOperator(name)
        .replace(/^Blu::/, '')
        .replace(/::/g, '-')
        .replace(/[^A-Za-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .toLowerCase();
    return slug || 'unnamed';
}

/** Where a declaration is declared: its file (absolute, as Doxygen gives it) and line. */
export interface DeclarationLocation {
    readonly file: string;
    readonly line: string;
}

/**
 * Where a declaration is declared. Doxygen's `file` is where a member is defined when its definition is elsewhere (a
 * function declared in a public header and defined per platform in source/Platform/<OS>/), and `declfile` and
 * `declline` where it's declared, so those win whenever they're there.
 */
export function declarationLocation(declaration: XmlNode): DeclarationLocation {
    const location = child(declaration, 'location')?.attributes ?? {};
    return location.declfile
        ? { file: location.declfile, line: location.declline ?? '' }
        : { file: location.file ?? '', line: location.line ?? '' };
}

/** Whether a file is a public header: one under a module's include/ folder. */
export function isPublicHeader(file: string): boolean {
    return /(^|\/)include\//.test(file.replaceAll('\\', '/'));
}

/**
 * Whether a class or member is declared in a public header, which public API is. A type a header only forward-declares
 * in its private section (a pimpl's `struct State;`) and its .cpp defines (`struct Session::State { ... }`) reads to
 * Doxygen as public, since the definition outside the class has no access of its own; its declaration, in the .cpp,
 * says what it is. A namespace-level declaration isn't judged here: one outside include/ is a gap the run warns of.
 */
export function isDeclaredInHeader(declaration: XmlNode): boolean {
    return isPublicHeader(declarationLocation(declaration).file);
}

/** A class's (or a group's or a file's) public members, friends left out. */
export function publicMembers(compound: XmlNode): XmlNode[] {
    return childrenOf(compound, 'sectiondef')
        .flatMap((section) => childrenOf(section, 'memberdef'))
        .filter((member) => member.attributes.prot === 'public' && member.attributes.kind !== 'friend');
}

/** The engine folder a Doxygen group's headers are in (the filter's rule, reversed). */
export function codeFolderOf(group: string): string {
    if (group === 'Framework' || group === 'Editor') return `${group}/`;
    if (group.startsWith('Editor_')) return `Editor/modules/${group.slice('Editor_'.length)}/`;
    if (group.startsWith('Tools_')) return `Tools/${group.slice('Tools_'.length)}/`;
    if (group.includes('_')) return `Engine/${group.replace('_', '/modules/')}/`;

    return `Engine/${group}/`;
}

/** Hands out names that are unique within one folder or one page. */
function uniqueNames(): (base: string) => string {
    const used = new Set<string>();
    return (base) => {
        let name = base;
        for (let count = 2; used.has(name); count++) name = `${base}-${count}`;
        used.add(name);
        return name;
    };
}

function makeReader(xmlFolder: string): (refid: string) => Result<XmlNode> {
    const cache = new Map<string, XmlNode>();
    return (refid) => {
        const cached = cache.get(refid);
        if (cached) return ok(cached);

        const nodes = readXml(path.join(xmlFolder, `${refid}.xml`));
        if (!nodes.ok) return nodes;

        const compound = child(
            nodes.value.find((node) => node.tag === 'doxygen'),
            'compounddef',
        );
        if (!compound) return fail(`No compounddef in ${refid}.xml`);

        cache.set(refid, compound);
        return ok(compound);
    };
}

interface ModuleSource {
    readonly group: string;
    readonly title: string;
    readonly classes: readonly XmlNode[];
    readonly members: readonly XmlNode[];
}

/** Reads every module of Doxygen's XML; docsIds maps a code folder to the docs folder its module's pages are in. */
export function loadModel(xmlFolder: string, docsIds: ReadonlyMap<string, string>): Result<ReferenceModel> {
    const read = makeReader(xmlFolder);
    const indexNodes = readXml(path.join(xmlFolder, 'index.xml'));
    if (!indexNodes.ok) return fail(`Doxygen wrote no index.xml: ${indexNodes.error}`);

    const entries = childrenOf(
        indexNodes.value.find((node) => node.tag === 'doxygenindex'),
        'compound',
    );
    const namespaceRefids = new Map(
        entries
            .filter((entry) => entry.attributes.kind === 'namespace')
            .map((entry) => [textOfChild(entry, 'name'), entry.attributes.refid ?? '']),
    );
    const files = entries.filter((entry) => entry.attributes.kind === 'file');
    const groups = entries.filter(
        (entry) => entry.attributes.kind === 'group' && textOfChild(entry, 'name').startsWith('Module_'),
    );

    const misread = misreadHeaders(read, entries, groups);
    if (!misread.ok) return misread;
    if (misread.value.length > 0) {
        return fail(
            `Doxygen misread these headers, and the pages of what they declare would be missing: ` +
                `${misread.value.join(', ')}. No page was changed. It can happen once by chance: run it again. If it ` +
                "doesn't stop, look at what the engine's docs/doxygen/ModuleGroups.cmake prints for them.",
        );
    }

    const modules: ModuleModel[] = [];
    const warnings: string[] = [];
    for (const entry of groups) {
        const source = readModuleSource(read, entry.attributes.refid ?? '', files);
        if (!source.ok) return source;

        const identity = moduleIdentity(source.value.group, source.value.title, docsIds);
        warnings.push(...identity.warnings);

        const module = buildModule(source.value, identity.id, identity.title, namespaceRefids, read);
        if (module) modules.push(module);
    }

    return ok({ modules, targets: targetsOf(modules), warnings });
}

/**
 * The public headers that declare something while nothing of theirs is in any module. The filter marks each header's
 * module, so Doxygen read such a one without its marks, or read nothing of it, and would leave its pages out unsaid.
 */
function misreadHeaders(
    read: (refid: string) => Result<XmlNode>,
    entries: readonly XmlNode[],
    groups: readonly XmlNode[],
): Result<string[]> {
    const inModules = new Set<string>();
    const declaring = new Set<string>();
    const addMembers = (compound: XmlNode, files: Set<string>): void => {
        for (const member of publicMembers(compound)) files.add(declarationLocation(member).file);
    };

    for (const entry of groups) {
        const group = read(entry.attributes.refid ?? '');
        if (!group.ok) return group;

        addMembers(group.value, inModules);
        for (const inner of [...childrenOf(group.value, 'innerclass'), ...childrenOf(group.value, 'innernamespace')]) {
            const compound = read(inner.attributes.refid ?? '');
            if (!compound.ok) return compound;

            if (inner.tag === 'innerclass') inModules.add(declarationLocation(compound.value).file);
            else addMembers(compound.value, inModules);
        }
    }

    for (const entry of entries) {
        const name = textOfChild(entry, 'name');
        const kind = entry.attributes.kind ?? '';
        const isHeader = kind === 'file' && /\.(h|hpp|inl)$/.test(name);
        if (!isHeader && !(/^(class|struct|union|namespace)$/.test(kind) && isPublicName(`${name}::`))) continue;

        const compound = read(entry.attributes.refid ?? '');
        if (!compound.ok) return compound;

        const { file } = declarationLocation(compound.value);
        if (kind === 'namespace') addMembers(compound.value, declaring);
        else if (!isHeader || isReadAsEmpty(compound.value, file)) declaring.add(file);
    }

    return ok(
        [...declaring]
            .filter((file) => isPublicHeader(file) && !inModules.has(file))
            .map((file) => file.replace(/^.*?\/(Engine|Framework|Tools|Editor)\//, '$1/'))
            .sort(),
    );
}

/** Whether Doxygen found nothing in a header that does open one of the engine's namespaces. */
function isReadAsEmpty(compound: XmlNode, file: string): boolean {
    const hasContent = compound.children.some((node) => /^(inner|sectiondef)/.test(node.tag));
    return !hasContent && existsSync(file) && /^namespace Blu\b/m.test(readFileSync(file, 'utf8'));
}

function moduleIdentity(
    group: string,
    doxygenTitle: string,
    docsIds: ReadonlyMap<string, string>,
): { id: string; title: string; warnings: string[] } {
    const placement = placementOfGroup(group);
    const docsId = docsIds.get(codeFolderOf(group));
    const id = docsId ?? placement?.entry.id ?? fallbackModuleId(group);
    const title = placement?.entry.title ?? doxygenTitle;
    const warnings: string[] = [];
    if (!placement) {
        warnings.push(`Module ${title} (Doxygen group ${group}) isn't in scripts/lib/domains.ts: it goes under Other.`);
    } else if (docsId && docsId !== placement.entry.id) {
        warnings.push(
            `Module ${title}'s docs are in modules/${docsId}/ ` +
                `but scripts/lib/domains.ts names it ${placement.entry.id}.`,
        );
    }

    return { id, title, warnings };
}

function isPublicName(name: string): boolean {
    return name.startsWith('Blu::') && !hiddenScope.test(name);
}

function readModuleSource(
    read: (refid: string) => Result<XmlNode>,
    refid: string,
    files: readonly XmlNode[],
): Result<ModuleSource> {
    const group = read(refid);
    if (!group.ok) return group;

    // The classes the group names, and their public nested classes.
    const classes: XmlNode[] = [];
    const addClass = (classRefid: string): Result<true> => {
        const compound = read(classRefid);
        if (!compound.ok) return compound;
        if (!isPublicName(textOfChild(compound.value, 'compoundname'))) return ok(true);
        if (!isDeclaredInHeader(compound.value)) return ok(true);

        classes.push(compound.value);
        for (const inner of childrenOf(compound.value, 'innerclass')) {
            if (inner.attributes.prot !== 'public') continue;

            const added = addClass(inner.attributes.refid ?? '');
            if (!added.ok) return added;
        }

        return ok(true);
    };
    for (const inner of childrenOf(group.value, 'innerclass')) {
        const added = addClass(inner.attributes.refid ?? '');
        if (!added.ok) return added;
    }

    // Macros sit outside the namespaces the filter groups, so they come from the module's headers' own pages.
    const headers = new Set([...classes, ...publicMembers(group.value)].map((node) => declarationLocation(node).file));
    const headerNames = new Set([...headers].map((file) => path.posix.basename(file)));
    const macros: XmlNode[] = [];
    for (const file of files.filter((item) => headerNames.has(textOfChild(item, 'name')))) {
        const compound = read(file.attributes.refid ?? '');
        if (!compound.ok) return compound;

        const location = child(compound.value, 'location')?.attributes.file ?? '';
        if (!headers.has(location) || !location.includes('/include/')) continue;

        macros.push(...publicMembers(compound.value).filter((member) => member.attributes.kind === 'define'));
    }

    return ok({
        group: textOfChild(group.value, 'compoundname').replace(/^Module_/, ''),
        title: textOfChild(group.value, 'title'),
        classes,
        members: [...publicMembers(group.value), ...macros],
    });
}

function buildModule(
    source: ModuleSource,
    id: string,
    title: string,
    namespaceRefids: ReadonlyMap<string, string>,
    read: (refid: string) => Result<XmlNode>,
): ModuleModel | undefined {
    const route = `modules/${id}/reference`;
    const pageName = { classes: uniqueNames(), enums: uniqueNames(), functions: uniqueNames() };
    const namespaces = new Set<string>();

    const classes = source.classes.map((compound): ClassModel => {
        const name = textOfChild(compound, 'compoundname');
        const parts = splitScope(name);
        let depth = parts.length - 1;
        while (depth > 0 && !namespaceRefids.has(parts.slice(0, depth).join('::'))) depth--;
        if (depth === parts.length - 1) namespaces.add(scopeOf(name));

        const display = parts.slice(depth).join('::');
        return {
            compound,
            name,
            display,
            route: `${route}/classes/${pageName.classes(slugify(display))}`,
            members: publicMembers(compound).filter(isDeclaredInHeader),
        };
    });

    const enums: EnumModel[] = [];
    const functions = new Map<string, XmlNode[]>();
    const typedefs: XmlNode[] = [];
    const variables: XmlNode[] = [];
    const macros: XmlNode[] = [];
    const macroIds = new Set<string>();
    for (const member of source.members) {
        const kind = member.attributes.kind;
        const name = textOfChild(member, 'qualifiedname') || textOfChild(member, 'name');
        if (kind === 'define') {
            if (macroIds.has(member.attributes.id ?? '')) continue;

            macroIds.add(member.attributes.id ?? '');
            macros.push(member);
            continue;
        }

        // A macro's use at namespace scope (BLU_DECLARE_LOGGER(LogRHI)) reads to Doxygen as a function.
        if (!isPublicName(name) || (kind === 'function' && /^BLU_[A-Z0-9_]+$/.test(textOfChild(member, 'name')))) {
            continue;
        }

        namespaces.add(scopeOf(name));
        if (kind === 'function') functions.set(name, [...(functions.get(name) ?? []), member]);
        else if (kind === 'enum') {
            enums.push({
                declaration: member,
                name,
                route: `${route}/enums/${pageName.enums(slugify(lastPart(name)))}`,
            });
        } else if (kind === 'typedef') typedefs.push(member);
        else if (kind === 'variable') variables.push(member);
    }

    const functionGroups = [...functions].map(([name, overloads]) => ({
        name,
        overloads,
        route: `${route}/functions/${pageName.functions(slugify(name))}`,
    }));
    const declarationCount =
        classes.length + enums.length + functionGroups.length + typedefs.length + variables.length + macros.length;
    if (declarationCount === 0) return undefined;

    const namespacePage = uniqueNames();
    const namespaceModels = [...namespaces]
        .filter(Boolean)
        .sort()
        .map((name): NamespaceModel => {
            const refid = namespaceRefids.get(name);
            const compound = refid ? read(refid) : undefined;
            return {
                name,
                route: `${route}/namespaces/${namespacePage(name === 'Blu' ? 'blu' : slugify(name))}`,
                compound: compound?.ok ? compound.value : undefined,
            };
        });

    return {
        group: source.group,
        id,
        title,
        codeFolder: codeFolderOf(source.group),
        route,
        classes,
        enums,
        functionGroups,
        typedefs,
        variables,
        macros,
        namespaces: namespaceModels,
    };
}

/** The anchor of each of a page's members, unique on the page. */
export function memberAnchors(members: readonly XmlNode[]): Map<string, string> {
    const anchorName = uniqueNames();
    return new Map(
        members.map((member) => [member.attributes.id ?? '', anchorName(`m-${slugify(textOfChild(member, 'name'))}`)]),
    );
}

function targetsOf(modules: readonly ModuleModel[]): Map<string, Target> {
    const targets = new Map<string, Target>();
    const add = (refid: string | undefined, target: Target): void => {
        if (refid) targets.set(refid, target);
    };

    for (const module of modules) {
        for (const item of module.classes) {
            add(item.compound.attributes.id, { route: item.route, anchor: '' });
            const anchors = memberAnchors(item.members);
            for (const member of item.members) {
                const target = { route: item.route, anchor: anchors.get(member.attributes.id ?? '') ?? '' };
                add(member.attributes.id, target);
                for (const value of childrenOf(member, 'enumvalue')) add(value.attributes.id, target);
            }
        }

        for (const item of module.enums) {
            add(item.declaration.attributes.id, { route: item.route, anchor: '' });
            for (const value of childrenOf(item.declaration, 'enumvalue')) {
                add(value.attributes.id, { route: item.route, anchor: '' });
            }
        }

        for (const group of module.functionGroups) {
            const anchors = memberAnchors(group.overloads);
            for (const overload of group.overloads) {
                add(overload.attributes.id, {
                    route: group.route,
                    anchor: anchors.get(overload.attributes.id ?? '') ?? '',
                });
            }
        }

        const indexMembers = [...module.typedefs, ...module.variables, ...module.macros];
        const anchors = memberAnchors(indexMembers);
        for (const member of indexMembers) {
            add(member.attributes.id, { route: module.route, anchor: anchors.get(member.attributes.id ?? '') ?? '' });
        }
    }

    return targets;
}

/** Every declaration of a module that has an entry: its classes and their members, enums, functions and the rest. */
export function declarationsOf(module: ModuleModel): XmlNode[] {
    return [
        ...module.classes.flatMap((item) => [item.compound, ...item.members]),
        ...module.enums.map((item) => item.declaration),
        ...module.functionGroups.flatMap((group) => group.overloads),
        ...module.typedefs,
        ...module.variables,
        ...module.macros,
    ];
}

/**
 * A module's warning, if it has declarations Doxygen places outside a public header: a namespace-level one whose
 * header Doxygen lost (classes and members outside include/ aren't public API, and are left out before this). Their
 * pages then name no header rather than a source file. One line per module, the declarations listed.
 */
export function outsideHeaderWarnings(module: ModuleModel): string[] {
    const outside = declarationsOf(module).flatMap((declaration) => {
        const location = declarationLocation(declaration);
        if (isPublicHeader(location.file)) return [];

        const name =
            textOfChild(declaration, 'compoundname') ||
            textOfChild(declaration, 'qualifiedname') ||
            textOfChild(declaration, 'name');
        const file = location.file.replace(/^.*?\/(Engine|Framework|Tools|Editor)\//, '$1/');
        return [`${name} (${file ? `${file}:${location.line}` : 'no file'})`];
    });
    if (outside.length === 0) return [];

    const [count, pages] =
        outside.length === 1
            ? ['One declaration is', 'its page names']
            : [`${outside.length} declarations are`, 'their pages name'];
    return [
        `${module.title}: ${count} declared outside a public header, so ${pages} no header: ${outside.join(', ')}.`,
    ];
}
