// Generates the API reference: runs Doxygen with the engine's Doxyfile (XML only, into the site's .cache), then writes
// each module's reference pages into the content folder, under modules/<id>/reference/:
//
//     index.md                  the module's namespaces, classes, structs, enums, functions, type aliases, variables
//                               and macros, with the coverage of their doc comments
//     classes/<name>.md         one page per class or struct
//     enums/<name>.md           one page per namespace-level enum
//     functions/<name>.md       one page per namespace-level function, its overloads together
//     namespaces/<name>.md      what the module declares in each namespace
//
//     node scripts/reference.ts
//
// Only the public API: declarations in namespace Blu (outside any Private or Detail namespace) in the public headers,
// which the engine's Doxygen filter puts in a group per module, and their public members.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { cacheRoot, codeLink, contentPathOf, contentRoot, engineDocs, engineRoot, relativeUrl, routeOf, toPosix, walk } from './engine.ts';
import { codeSpan, describe, describeInline, fence, hasText, type DescribeContext } from './describe.ts';
import { convertPage } from './sync.ts';
import { child, childrenOf, readXml, textOf, type XmlNode } from './xml.ts';

const doxygenRoot = path.join(cacheRoot, 'doxygen');
const xmlRoot = path.join(doxygenRoot, 'xml');
const undocumented = '<span class="undocumented">Not documented yet</span>';
const hiddenScope = /(^|::)(Private|Detail)(::|$)/;

// ---------------------------------------------------------------------------------------------------------------------
// Doxygen

function runDoxygen(): void {
    rmSync(xmlRoot, { recursive: true, force: true });
    mkdirSync(path.join(doxygenRoot, 'filter'), { recursive: true });

    // The engine's filter, run from the cache so its scratch files land there instead of the engine's build tree.
    // Each scratch file gets a random suffix: the filter names it by the header's path alone, and Doxygen's threads
    // can filter one header twice at once, so one run deleted the file the other was printing.
    const filter = path.join(doxygenRoot, 'filter', 'ModuleGroups.cmake');
    const scratchName = 'string(SHA1 name "${path}")';
    const source = readFileSync(path.join(engineDocs, 'ModuleGroups.cmake'), 'utf8');
    const threadSafe = source.includes(scratchName);
    writeFileSync(filter, source.replace(scratchName, () => `${scratchName}\nstring(RANDOM LENGTH 16 salt)\nstring(APPEND name "-\${salt}")`));
    if (!threadSafe) console.warn('ModuleGroups.cmake changed: its scratch name not found, so Doxygen runs on one thread.');

    const output = toPosix(doxygenRoot);
    const overrides = [
        'GENERATE_XML = YES',
        'GENERATE_HTML = NO',
        'XML_PROGRAMLISTING = NO',
        'QUIET = YES',
        `OUTPUT_DIRECTORY = "${output}"`,
        `WARN_LOGFILE = "${output}/warnings.log"`,
        `INPUT_FILTER = "cmake -P \\"${toPosix(filter)}\\""`,
        ...(threadSafe ? [] : ['NUM_PROC_THREADS = 1']),
    ];
    const doxyfile = readFileSync(path.join(engineDocs, 'Doxyfile'), 'utf8');
    const result = spawnSync('doxygen', ['-'], {
        cwd: engineDocs,
        input: `${doxyfile}\n${overrides.join('\n')}\n`,
        stdio: ['pipe', 'inherit', 'inherit'],
    });
    if (result.error) throw new Error(`Couldn't run Doxygen (is it on PATH?): ${result.error.message}`);
    if (result.status !== 0) throw new Error(`Doxygen failed with exit code ${String(result.status)}`);
}

const compounds = new Map<string, XmlNode>();

function compound(refid: string): XmlNode {
    let def = compounds.get(refid);
    if (!def) {
        def = child(readXml(path.join(xmlRoot, `${refid}.xml`)).find((node) => node.tag === 'doxygen'), 'compounddef');
        if (!def) throw new Error(`No compounddef in ${refid}.xml`);
        compounds.set(refid, def);
    }
    return def;
}

// ---------------------------------------------------------------------------------------------------------------------
// Names

const text = (node: XmlNode | undefined, tag: string): string => textOf(child(node, tag)).trim();

/** A qualified name's parts, "::" inside template arguments left alone. */
function splitScope(name: string): string[] {
    const parts: string[] = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < name.length; i++) {
        if (name[i] === '<') depth++;
        else if (name[i] === '>') depth--;
        else if (depth === 0 && name.startsWith('::', i)) {
            parts.push(name.slice(start, i));
            start = i + 2;
            i++;
        }
    }
    parts.push(name.slice(start));
    return parts;
}

const withoutTemplate = (name: string): string => name.replace(/<.*$/, '').trim();

function slugify(name: string): string {
    return name.replace(/^Blu::/, '').replace(/::/g, '-').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'unnamed';
}

/** Hands out names that are unique within one folder or page. */
class Names {
    private readonly used = new Set<string>();
    take(base: string): string {
        let name = base;
        for (let n = 2; this.used.has(name); n++) name = `${base}-${n}`;
        this.used.add(name);
        return name;
    }
}

/** Collapses Doxygen's spacing in types ("Result< T > &" to "Result<T>&"). */
function cleanType(type: string): string {
    return type.replace(/\s+/g, ' ').replace(/<\s+/g, '<').replace(/\s+>/g, '>').replace(/\s+([&*]+)(?=[\s,)>]|$)/g, '$1')
        .replace(/\s*=\s*(delete|default|0)$/, ' = $1').trim();
}

// ---------------------------------------------------------------------------------------------------------------------
// The model: each module's public declarations

interface ClassInfo {
    def: XmlNode;
    name: string;
    /** The name without its namespaces: "Window", or "Window::Desc" for a nested class. */
    display: string;
    route: string;
}

interface Module {
    group: string;
    id: string;
    title: string;
    route: string;
    hasManual: boolean;
    classes: ClassInfo[];
    enums: { def: XmlNode; name: string; route: string }[];
    functions: { name: string; overloads: XmlNode[]; route: string }[];
    typedefs: XmlNode[];
    variables: XmlNode[];
    macros: XmlNode[];
    namespaces: { name: string; route: string }[];
}

interface Target {
    route: string;
    anchor: string;
}

const targets = new Map<string, Target>();
const namespaceRefids = new Map<string, string>();

/** The module id of a Doxygen group: its docs folder from DocMap.txt, or its name in lowercase. */
function moduleIds(): (group: string) => string {
    const docMap = path.join(engineRoot, 'ai', 'scripts', 'DocMap.txt');
    const byFolder = new Map<string, string>();
    if (existsSync(docMap)) {
        for (const line of readFileSync(docMap, 'utf8').split(/\r?\n/)) {
            const [folder, ...docs] = line.trim().split(/\s+/);
            const manual = docs.map((doc) => /^docs\/modules\/([^/]+)\/index\.md$/.exec(doc)?.[1]).find(Boolean);
            if (folder && !folder.startsWith('#') && manual) byFolder.set(folder, manual);
        }
    }
    return (group) => {
        let folder = `Engine/${group}/`;
        if (group === 'Framework' || group === 'Editor') folder = `${group}/`;
        else if (group.startsWith('Editor_')) folder = `Editor/modules/${group.slice(7)}/`;
        else if (group.startsWith('Tools_')) folder = `Tools/${group.slice(6)}/`;
        else if (group.includes('_')) folder = `Engine/${group.replace('_', '/modules/')}/`;
        return byFolder.get(folder) ?? group.toLowerCase().replace(/_/g, '-');
    };
}

function publicMembers(def: XmlNode): XmlNode[] {
    return childrenOf(def, 'sectiondef').flatMap((section) => childrenOf(section, 'memberdef'))
        .filter((member) => member.attrs.prot === 'public' && member.attrs.kind !== 'friend');
}

function loadModules(): Module[] {
    const index = readXml(path.join(xmlRoot, 'index.xml')).find((node) => node.tag === 'doxygenindex');
    const entries = childrenOf(index, 'compound');
    for (const entry of entries) {
        if (entry.attrs.kind === 'namespace') namespaceRefids.set(text(entry, 'name'), entry.attrs.refid ?? '');
    }
    const files = entries.filter((entry) => entry.attrs.kind === 'file');
    const idOf = moduleIds();
    const modules: Module[] = [];

    for (const entry of entries.filter((item) => item.attrs.kind === 'group' && text(item, 'name').startsWith('Module_'))) {
        const def = compound(entry.attrs.refid ?? '');
        const group = text(def, 'compoundname').replace(/^Module_/, '');
        const id = idOf(group);
        const module: Module = {
            group, id, title: text(def, 'title') || group, route: `modules/${id}/reference`,
            hasManual: existsSync(path.join(engineDocs, 'modules', id, 'index.md')),
            classes: [], enums: [], functions: [], typedefs: [], variables: [], macros: [], namespaces: [],
        };
        const headers = new Set<string>();
        const addClass = (refid: string): void => {
            const classDef = compound(refid);
            const name = text(classDef, 'compoundname');
            if (!name.startsWith('Blu::') || hiddenScope.test(name)) return;
            module.classes.push({ def: classDef, name, display: '', route: '' });
            headers.add(child(classDef, 'location')?.attrs.file ?? '');
            for (const inner of childrenOf(classDef, 'innerclass')) {
                if (inner.attrs.prot === 'public') addClass(inner.attrs.refid ?? '');
            }
        };
        for (const inner of childrenOf(def, 'innerclass')) addClass(inner.attrs.refid ?? '');

        const functions = new Map<string, XmlNode[]>();
        const macroIds = new Set<string>();
        const addMember = (member: XmlNode): void => {
            const name = text(member, 'qualifiedname') || text(member, 'name');
            const kind = member.attrs.kind;
            if (kind !== 'define' && (!name.startsWith('Blu::') || hiddenScope.test(name))) return;
            // A macro's use at namespace scope (BLU_DECLARE_LOGGER(LogRHI)) reads to Doxygen as a function.
            if (kind === 'function' && /^BLU_[A-Z0-9_]+$/.test(text(member, 'name'))) return;
            headers.add(child(member, 'location')?.attrs.file ?? '');
            if (kind === 'function') functions.set(name, [...(functions.get(name) ?? []), member]);
            else if (kind === 'enum') module.enums.push({ def: member, name, route: '' });
            else if (kind === 'typedef') module.typedefs.push(member);
            else if (kind === 'variable') module.variables.push(member);
            else if (kind === 'define' && !macroIds.has(member.attrs.id ?? '')) {
                macroIds.add(member.attrs.id ?? '');
                module.macros.push(member);
            }
        };
        publicMembers(def).forEach(addMember);

        // Macros sit outside the namespaces the filter groups, so they come from the module's headers' own pages.
        const headerNames = new Set([...headers].map((file) => path.posix.basename(file)));
        for (const file of files.filter((item) => headerNames.has(text(item, 'name')))) {
            const fileDef = compound(file.attrs.refid ?? '');
            const location = child(fileDef, 'location')?.attrs.file ?? '';
            if (!headers.has(location) || !location.includes('/include/')) continue;
            publicMembers(fileDef).filter((member) => member.attrs.kind === 'define').forEach(addMember);
        }
        module.functions = [...functions].map(([name, overloads]) => ({ name, overloads, route: '' }));
        if (module.classes.length + module.enums.length + functions.size + module.typedefs.length + module.variables.length + module.macros.length > 0) {
            modules.push(module);
        }
    }
    return modules;
}

/** Gives every page its route and every documented entity its link target. */
function assignRoutes(module: Module): void {
    const folders = { classes: new Names(), enums: new Names(), functions: new Names(), namespaces: new Names() };
    const indexAnchors = new Names();
    const namespaces = new Set<string>();
    const scopeOf = (name: string): string => splitScope(name).slice(0, -1).join('::');

    for (const info of module.classes) {
        const parts = splitScope(info.name);
        let depth = parts.length - 1;
        while (depth > 0 && !namespaceRefids.has(parts.slice(0, depth).join('::'))) depth--;
        info.display = parts.slice(depth).join('::');
        if (depth === parts.length - 1) namespaces.add(parts.slice(0, depth).join('::'));
        info.route = `${module.route}/classes/${folders.classes.take(slugify(info.display))}`;
        targets.set(info.def.attrs.id ?? '', { route: info.route, anchor: '' });
        const anchors = new Names();
        for (const member of publicMembers(info.def)) {
            const anchor = anchors.take(`m-${slugify(text(member, 'name'))}`);
            targets.set(member.attrs.id ?? '', { route: info.route, anchor });
            for (const value of childrenOf(member, 'enumvalue')) targets.set(value.attrs.id ?? '', { route: info.route, anchor });
        }
    }
    for (const item of module.enums) {
        namespaces.add(scopeOf(item.name));
        item.route = `${module.route}/enums/${folders.enums.take(slugify(splitScope(item.name).at(-1) ?? ''))}`;
        targets.set(item.def.attrs.id ?? '', { route: item.route, anchor: '' });
        for (const value of childrenOf(item.def, 'enumvalue')) targets.set(value.attrs.id ?? '', { route: item.route, anchor: '' });
    }
    for (const group of module.functions) {
        namespaces.add(scopeOf(group.name));
        group.route = `${module.route}/functions/${folders.functions.take(slugify(group.name.replace(/^Blu::/, '')))}`;
        const anchors = new Names();
        for (const overload of group.overloads) {
            targets.set(overload.attrs.id ?? '', { route: group.route, anchor: anchors.take(`m-${slugify(text(overload, 'name'))}`) });
        }
    }
    for (const member of [...module.typedefs, ...module.variables, ...module.macros]) {
        if (member.attrs.kind !== 'define') namespaces.add(scopeOf(text(member, 'qualifiedname')));
        targets.set(member.attrs.id ?? '', { route: module.route, anchor: indexAnchors.take(`m-${slugify(text(member, 'name'))}`) });
    }
    module.namespaces = [...namespaces].filter(Boolean).sort().map((name) => ({ name, route: `${module.route}/namespaces/${folders.namespaces.take(slugify(name) === 'unnamed' ? 'blu' : slugify(name))}` }));
}

// ---------------------------------------------------------------------------------------------------------------------
// "Used in": the docs pages and demos whose code names a declaration

interface Use {
    label: string;
    route?: string;
    repoPath?: string;
    names: Set<string>;
}

/** Every name a piece of code mentions, with each run of its qualified parts ("A::B::C" gives A, B, C, A::B, ...). */
function namesIn(code: string, into: Set<string>): void {
    for (const match of code.matchAll(/~?[A-Za-z_]\w*(?:::~?[A-Za-z_]\w*)*/g)) {
        const parts = match[0].split('::');
        for (let start = 0; start < parts.length; start++) {
            for (let end = start + 1; end <= parts.length; end++) into.add(parts.slice(start, end).join('::'));
        }
    }
}

function collectUses(): Use[] {
    const uses: Use[] = [];
    for (const file of walk(engineDocs).filter((item) => item.endsWith('.md'))) {
        const docsPath = toPosix(path.relative(engineDocs, file));
        const source = readFileSync(file, 'utf8');
        const names = new Set<string>();
        for (const match of source.matchAll(/^\s*(```|~~~)[^\n]*\n([\s\S]*?)^\s*\1/gm)) namesIn(match[2], names);
        for (const match of source.replace(/^\s*(```|~~~)[^\n]*\n[\s\S]*?^\s*\1/gm, '').matchAll(/`([^`\n]+)`/g)) namesIn(match[1], names);
        const title = /^title: (.*)$/m.exec(convertPage(docsPath, source))?.[1] ?? docsPath;
        uses.push({ label: title.startsWith('"') ? String(JSON.parse(title)) : title, route: routeOf(contentPathOf(docsPath)), names });
    }
    const demos = path.join(engineRoot, 'Demos');
    if (existsSync(demos)) {
        for (const file of walk(demos).filter((item) => /\.(cpp|h|hpp|inl|mm)$/.test(item) && !/[\\/](build|thirdparty)[\\/]/.test(item))) {
            const names = new Set<string>();
            namesIn(readFileSync(file, 'utf8').replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, ''), names);
            const repoPath = toPosix(path.relative(engineRoot, file));
            uses.push({ label: repoPath, repoPath, names });
        }
    }
    return uses;
}

function usedIn(key: string, uses: Use[], route: string): string {
    const found = uses.filter((use) => use.names.has(key));
    if (found.length === 0) return '';
    const items = found.map((use) => use.route !== undefined
        ? `- [${use.label}](${relativeUrl(route, use.route)})`
        : `- Demo: ${codeLink(codeSpan(use.label), use.repoPath ?? '')}`);
    return `## Used in\n\n${items.join('\n')}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Rendering

const unknownTags = new Set<string>();

function contextFor(route: string): DescribeContext {
    return {
        unknown: unknownTags,
        link: (refid) => {
            const target = targets.get(refid);
            return target && relativeUrl(route, target.route, target.anchor ? `#${target.anchor}` : '');
        },
    };
}

const isDeleted = (member: XmlNode): boolean => /=\s*delete$/.test(text(member, 'argsstring'));
const isDocumented = (def: XmlNode): boolean => hasText(child(def, 'briefdescription')) || hasText(child(def, 'detaileddescription'));

function brief(def: XmlNode, context: DescribeContext): string {
    if (def.attrs.kind === 'function' && isDeleted(def) && !isDocumented(def)) return 'Deleted.';
    return describeInline(child(def, 'briefdescription'), context) || (isDocumented(def) ? '' : undocumented);
}

const cell = (markdown: string): string => markdown.replace(/\|/g, '\\|');

function summaryTable(heading: string, rows: [string, string][]): string {
    if (rows.length === 0) return '';
    return [heading, '', '| Name | Description |', '| --- | --- |', ...rows.map(([name, description]) => `| ${cell(name)} | ${cell(description)} |`)].join('\n');
}

function templateLine(def: XmlNode): string {
    const list = child(def, 'templateparamlist');
    if (!list) return '';
    const params = childrenOf(list, 'param').map((param) => {
        const declname = text(param, 'declname');
        const defval = cleanType(textOf(child(param, 'defval')));
        return `${cleanType(textOf(child(param, 'type')))}${declname ? ` ${declname}` : ''}${defval ? ` = ${defval}` : ''}`;
    });
    return `template <${params.join(', ')}>\n`;
}

function signature(member: XmlNode): string {
    const kind = member.attrs.kind;
    const type = cleanType(textOf(child(member, 'type')));
    const name = text(member, 'name');
    const args = cleanType(textOf(child(member, 'argsstring')));
    const initializer = textOf(child(member, 'initializer')).trim();
    const yes = (attr: string): boolean => member.attrs[attr] === 'yes';
    switch (kind) {
        case 'function': {
            const virt = member.attrs.virt !== 'non-virtual' && !/\b(override|final)\b/.test(args);
            const prefix = [yes('nodiscard') && '[[nodiscard]]', yes('explicit') && 'explicit', yes('static') && 'static',
                yes('constexpr') && 'constexpr', virt && 'virtual'].filter(Boolean).join(' ');
            return `${templateLine(member)}${prefix ? `${prefix} ` : ''}${type ? `${type} ` : ''}${name}${args};`;
        }
        case 'variable': {
            const prefix = [yes('static') && 'static', yes('constexpr') && 'constexpr'].filter(Boolean).join(' ');
            const value = initializer && !initializer.includes('\n') && initializer.length <= 100 ? ` ${initializer}` : '';
            return `${templateLine(member)}${prefix ? `${prefix} ` : ''}${type} ${name}${args}${value};`;
        }
        case 'typedef':
            return text(member, 'definition').startsWith('using')
                ? `${templateLine(member)}using ${name} = ${type};`
                : `typedef ${type} ${name}${args};`;
        case 'enum':
            return `enum ${yes('strong') ? 'class ' : ''}${name}${type ? ` : ${type}` : ''}`;
        case 'define': {
            const params = childrenOf(member, 'param').map((param) => text(param, 'defname'));
            const value = initializer && !initializer.includes('\n') && initializer.length <= 80 ? ` ${initializer}` : '';
            return `#define ${name}${child(member, 'param') ? `(${params.join(', ')})` : ''}${value}`;
        }
        default:
            return `${type} ${name}${args}`;
    }
}

function enumValues(def: XmlNode, context: DescribeContext): string {
    const rows = childrenOf(def, 'enumvalue').map((value) => {
        const initializer = cleanType(textOf(child(value, 'initializer')));
        const description = [describeInline(child(value, 'briefdescription'), context), describeInline(child(value, 'detaileddescription'), context)].filter(Boolean).join(' ');
        return `| ${cell(codeSpan(`${text(value, 'name')}${initializer ? ` ${initializer}` : ''}`))} | ${cell(description)} |`;
    });
    return rows.length ? ['| Value | Description |', '| --- | --- |', ...rows].join('\n') : '';
}

/** A member's full entry: its anchor, heading, signature, brief and detailed description. */
function entry(member: XmlNode, anchor: string, level: string, context: DescribeContext): string {
    const parts = [`<a id="${anchor}"></a>`, `${level} ${codeSpan(text(member, 'name'))}`, fence('cpp', signature(member).split('\n'))];
    parts.push(brief(member, context), describe(child(member, 'detaileddescription'), context));
    if (member.attrs.kind === 'enum') parts.push(enumValues(member, context));
    return parts.filter(Boolean).join('\n\n');
}

function headerOf(def: XmlNode): string {
    return toPosix(path.relative(engineRoot, child(def, 'location')?.attrs.file ?? ''));
}

/** The include line, the module and the header of a page's declaration. */
function where(def: XmlNode, module: Module, route: string): string {
    const header = headerOf(def);
    const include = header.includes('/include/') ? header.slice(header.lastIndexOf('/include/') + 9) : '';
    const moduleRoute = module.hasManual ? `modules/${module.id}` : module.route;
    return [
        include ? fence('cpp', [`#include "${include}"`]) : '',
        `**Module:** [${module.title}](${relativeUrl(route, moduleRoute)}) · **Header:** ${codeLink(codeSpan(header), header)}`,
    ].filter(Boolean).join('\n\n');
}

function frontMatter(title: string, label: string, order?: number): string {
    return ['---', `title: ${JSON.stringify(title)}`, 'sidebar:', `  label: ${JSON.stringify(label)}`,
        ...(order === undefined ? [] : [`  order: ${order}`]), '---', ''].join('\n');
}

const memberGroups = ['Construction', 'Functions', 'Static functions', 'Operators', 'Data', 'Nested types', 'Enums'] as const;
type MemberGroup = (typeof memberGroups)[number];

function groupOf(member: XmlNode, shortName: string): MemberGroup {
    const name = text(member, 'name');
    switch (member.attrs.kind) {
        case 'function':
            if (name === shortName || name === `~${shortName}`) return 'Construction';
            if (name.startsWith('operator')) return 'Operators';
            return member.attrs.static === 'yes' ? 'Static functions' : 'Functions';
        case 'variable':
            return 'Data';
        case 'enum':
            return 'Enums';
        default:
            return 'Nested types';
    }
}

function classPage(info: ClassInfo, module: Module, uses: Use[]): string {
    const { def, route } = info;
    const context = contextFor(route);
    const kind = def.attrs.kind ?? 'class';
    const shortName = withoutTemplate(splitScope(info.name).at(-1) ?? '');
    const link = (refid: string, label: string): string => {
        const target = targets.get(refid);
        return target ? `[${codeSpan(label)}](${relativeUrl(route, target.route)})` : codeSpan(label);
    };

    const bases = childrenOf(def, 'basecompoundref').filter((base) => base.attrs.prot !== 'private');
    const declaration = `${templateLine(def)}${kind} ${info.name}${def.attrs.final === 'yes' ? ' final' : ''}`
        + (bases.length ? ` : ${bases.map((base) => `${base.attrs.prot ?? 'public'} ${cleanType(textOf(base))}`).join(', ')}` : '');
    const derived = childrenOf(def, 'derivedcompoundref').filter((item) => targets.has(item.attrs.refid ?? ''));

    const parts = [frontMatter(info.name, info.display), brief(def, context), where(def, module, route)];
    if (hasText(child(def, 'detaileddescription'))) parts.push('## Overview', describe(child(def, 'detaileddescription'), context));
    parts.push('## Declaration', fence('cpp', declaration.split('\n')));
    if (bases.length) parts.push(`**Derives from:** ${bases.map((base) => base.attrs.refid ? link(base.attrs.refid, cleanType(textOf(base))) : codeSpan(cleanType(textOf(base)))).join(', ')}`);
    if (derived.length) parts.push(`**Derived classes:** ${derived.map((item) => link(item.attrs.refid ?? '', textOf(item).replace(/^Blu::/, ''))).join(', ')}`);

    const members = publicMembers(def);
    const nested = childrenOf(def, 'innerclass').filter((inner) => inner.attrs.prot === 'public' && targets.has(inner.attrs.refid ?? ''));
    if (members.length + nested.length > 0) {
        parts.push('## Members');
        for (const group of memberGroups) {
            const rows: [string, string][] = members.filter((member) => groupOf(member, shortName) === group).map((member) => {
                const target = targets.get(member.attrs.id ?? '');
                return [`[${codeSpan(text(member, 'name'))}](#${target?.anchor ?? ''})`, brief(member, context)];
            });
            if (group === 'Nested types') {
                for (const inner of nested) {
                    const innerInfo = module.classes.find((item) => item.def.attrs.id === inner.attrs.refid);
                    rows.push([link(inner.attrs.refid ?? '', splitScope(textOf(inner)).at(-1) ?? ''), innerInfo ? brief(innerInfo.def, context) : '']);
                }
            }
            parts.push(summaryTable(`### ${group}`, rows));
        }
        if (members.length) {
            parts.push('## Member details');
            for (const group of memberGroups) {
                for (const member of members.filter((item) => groupOf(item, shortName) === group)) {
                    parts.push(entry(member, targets.get(member.attrs.id ?? '')?.anchor ?? '', '###', context));
                }
            }
        }
    }
    const key = info.display.includes('::') ? info.display : shortName;
    parts.push(usedIn(key, uses, route));
    return parts.filter(Boolean).join('\n\n') + '\n';
}

function enumPage(item: Module['enums'][number], module: Module, uses: Use[]): string {
    const context = contextFor(item.route);
    const short = splitScope(item.name).at(-1) ?? '';
    const parts = [frontMatter(item.name, short), brief(item.def, context), where(item.def, module, item.route)];
    if (hasText(child(item.def, 'detaileddescription'))) parts.push('## Overview', describe(child(item.def, 'detaileddescription'), context));
    parts.push('## Declaration', fence('cpp', [signature(item.def)]), '## Values', enumValues(item.def, context), usedIn(short, uses, item.route));
    return parts.filter(Boolean).join('\n\n') + '\n';
}

function functionPage(group: Module['functions'][number], module: Module, uses: Use[]): string {
    const context = contextFor(group.route);
    const short = withoutTemplate(splitScope(group.name).at(-1) ?? '');
    const parts = [frontMatter(group.name, short), where(group.overloads[0], module, group.route)];
    if (group.overloads.length > 1) parts.push(`${group.overloads.length} overloads.`);
    for (const overload of group.overloads) parts.push(entry(overload, targets.get(overload.attrs.id ?? '')?.anchor ?? '', '##', context));
    parts.push(usedIn(short, uses, group.route));
    return parts.filter(Boolean).join('\n\n') + '\n';
}

/** The summary tables of what a module declares, all of it or one namespace's part. */
function contentsTables(module: Module, route: string, inNamespace?: string): string[] {
    const context = contextFor(route);
    const scopeOf = (name: string): string => splitScope(name).slice(0, -1).join('::');
    const keep = (name: string): boolean => inNamespace === undefined || scopeOf(name) === inNamespace;
    const linkTo = (target: string, label: string, anchor = ''): string => `[${codeSpan(label)}](${relativeUrl(route, target, anchor)})`;
    const memberRow = (member: XmlNode): [string, string] => {
        const target = targets.get(member.attrs.id ?? '');
        return [linkTo(target?.route ?? module.route, text(member, 'name'), `#${target?.anchor ?? ''}`), brief(member, context)];
    };
    const classRows = (kinds: string[]): [string, string][] => module.classes
        .filter((info) => kinds.includes(info.def.attrs.kind ?? '') && (inNamespace === undefined ? true : info.name === `${inNamespace}::${info.display}`))
        .map((info) => [linkTo(info.route, info.display), brief(info.def, context)]);
    return [
        summaryTable('## Classes', classRows(['class', 'union'])),
        summaryTable('## Structs', classRows(['struct'])),
        summaryTable('## Enums', module.enums.filter((item) => keep(item.name)).map((item) => [linkTo(item.route, splitScope(item.name).at(-1) ?? ''), brief(item.def, context)])),
        summaryTable('## Functions', module.functions.filter((group) => keep(group.name)).map((group) => [linkTo(group.route, splitScope(group.name).at(-1) ?? ''), brief(group.overloads[0], context)])),
        summaryTable('## Type aliases', module.typedefs.filter((member) => keep(text(member, 'qualifiedname'))).map(memberRow)),
        summaryTable('## Variables', module.variables.filter((member) => keep(text(member, 'qualifiedname'))).map(memberRow)),
        inNamespace === undefined ? summaryTable('## Macros', module.macros.map(memberRow)) : '',
    ];
}

function namespacePage(namespace: Module['namespaces'][number], module: Module): string {
    const context = contextFor(namespace.route);
    const refid = namespaceRefids.get(namespace.name);
    const def = refid && existsSync(path.join(xmlRoot, `${refid}.xml`)) ? compound(refid) : undefined;
    const parts = [frontMatter(namespace.name, namespace.name.replace(/^Blu::/, '') || namespace.name)];
    if (def) parts.push(describeInline(child(def, 'briefdescription'), context), describe(child(def, 'detaileddescription'), context));
    parts.push(`What the [${module.title}](${relativeUrl(namespace.route, module.route)}) module declares in \`${namespace.name}\`.`);
    parts.push(...contentsTables(module, namespace.route, namespace.name));
    return parts.filter(Boolean).join('\n\n') + '\n';
}

interface Coverage {
    documented: number;
    missing: string[];
}

function coverageOf(module: Module): Coverage {
    const route = module.route;
    const coverage: Coverage = { documented: 0, missing: [] };
    const count = (def: XmlNode, label: string): void => {
        if (def.attrs.kind === 'function' && isDeleted(def)) return;
        if (isDocumented(def)) {
            coverage.documented++;
            return;
        }
        const target = targets.get(def.attrs.id ?? '');
        coverage.missing.push(target ? `[${codeSpan(label)}](${relativeUrl(route, target.route, target.anchor ? `#${target.anchor}` : '')})` : codeSpan(label));
    };
    for (const info of module.classes) {
        count(info.def, info.display);
        for (const member of publicMembers(info.def)) count(member, `${info.display}::${text(member, 'name')}`);
    }
    for (const item of module.enums) count(item.def, item.name.replace(/^Blu::/, ''));
    for (const group of module.functions) group.overloads.forEach((overload) => count(overload, `${group.name.replace(/^Blu::/, '')}()`));
    for (const member of [...module.typedefs, ...module.variables]) count(member, text(member, 'qualifiedname').replace(/^Blu::/, ''));
    for (const member of module.macros) count(member, text(member, 'name'));
    return coverage;
}

function moduleIndexPage(module: Module, coverage: Coverage): string {
    const route = module.route;
    const context = contextFor(route);
    const total = coverage.documented + coverage.missing.length;
    const percent = total ? Math.round((coverage.documented / total) * 100) : 100;
    const parts = [frontMatter(`${module.title} API reference`, 'Overview', 0)];
    parts.push(`The public API of the ${module.title} module, generated from the doc comments in its headers.`
        + (module.hasManual ? ` [The module's manual](${relativeUrl(route, `modules/${module.id}`)}) explains how to use it.` : ''));
    parts.push(`**Coverage:** ${coverage.documented} of ${total} public declarations are documented (${percent}%)`
        + (coverage.missing.length ? `; ${coverage.missing.length} aren't yet.` : '.'));
    if (coverage.missing.length) {
        parts.push(`<details>\n<summary>The ${coverage.missing.length} not documented yet</summary>`, coverage.missing.map((item) => `- ${item}`).join('\n'), '</details>');
    }
    parts.push(summaryTable('## Namespaces', module.namespaces.map((namespace) => {
        const refid = namespaceRefids.get(namespace.name);
        const def = refid && existsSync(path.join(xmlRoot, `${refid}.xml`)) ? compound(refid) : undefined;
        return [`[${codeSpan(namespace.name)}](${relativeUrl(route, namespace.route)})`, def ? describeInline(child(def, 'briefdescription'), context) : ''];
    })));
    parts.push(...contentsTables(module, route));
    const details = [...module.typedefs, ...module.variables, ...module.macros];
    if (details.length) {
        parts.push('## Details');
        for (const member of details) parts.push(entry(member, targets.get(member.attrs.id ?? '')?.anchor ?? '', '###', context));
    }
    return parts.filter(Boolean).join('\n\n') + '\n';
}

// ---------------------------------------------------------------------------------------------------------------------

function write(route: string, page: string): void {
    const file = path.join(contentRoot, `${route}.md`);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, page);
}

export function generateReference(): void {
    const started = Date.now();
    runDoxygen();
    const modules = loadModules();
    modules.forEach(assignRoutes);
    const uses = collectUses();

    const moduleFolders = path.join(contentRoot, 'modules');
    if (existsSync(moduleFolders)) {
        for (const id of readdirSync(moduleFolders)) rmSync(path.join(moduleFolders, id, 'reference'), { recursive: true, force: true });
    }

    let pages = 0;
    const lines: string[] = [];
    for (const module of modules) {
        const coverage = coverageOf(module);
        write(`${module.route}/index`, moduleIndexPage(module, coverage));
        for (const info of module.classes) write(info.route, classPage(info, module, uses));
        for (const item of module.enums) write(item.route, enumPage(item, module, uses));
        for (const group of module.functions) write(group.route, functionPage(group, module, uses));
        for (const namespace of module.namespaces) write(namespace.route, namespacePage(namespace, module));
        pages += 1 + module.classes.length + module.enums.length + module.functions.length + module.namespaces.length;
        const total = coverage.documented + coverage.missing.length;
        lines.push(`  ${module.id.padEnd(20)} ${String(coverage.documented).padStart(5)} of ${String(total).padStart(5)} documented`);
    }
    console.log(`Wrote ${pages} reference pages for ${modules.length} modules in ${((Date.now() - started) / 1000).toFixed(1)} s:`);
    console.log(lines.join('\n'));
    if (unknownTags.size) console.warn(`Doxygen markup the converter doesn't handle yet: ${[...unknownTags].join(', ')}`);
}

if (import.meta.main) generateReference();
