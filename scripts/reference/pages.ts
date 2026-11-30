// The reference's pages as Markdown: a module's index, a page per class, enum, function group and namespace, and the
// whole engine's reference overview and coverage page. Each page is a pure function of the model and what the engine
// says about its files; reference.ts writes them.
import { domains, otherDomain, placeModule } from '../lib/domains.ts';
import { codeLink, codeSpan, escapeHtml, fence, firstSentence, formatFrontMatter } from '../lib/markdown.ts';
import { relativePosix, relativeUrl } from '../lib/paths.ts';
import type { SymbolTarget } from '../lib/site-index.ts';
import { child, childrenOf, textOf, type XmlNode } from '../lib/xml.ts';
import {
    type ClassCoverage,
    coverageKinds,
    isDeleted,
    isDocumented,
    type ModuleCoverage,
    overall,
    percentOf,
    type Tally,
} from './coverage.ts';
import { deprecationOf, describe, describeInline, hasText, type Linker } from './describe.ts';
import {
    type ClassModel,
    declarationLocation,
    type EnumModel,
    type FunctionGroup,
    isPublicHeader,
    lastPart,
    type ModuleModel,
    type NamespaceModel,
    scopeOf,
    type Target,
    textOfChild,
    withoutTemplate,
} from './model.ts';
import { type Use, usedInSection } from './uses.ts';

/** What every page of the reference reads besides the model. */
export interface PageContext {
    readonly engineRoot: string;
    readonly targets: ReadonlyMap<string, Target>;
    /** The names pages may link, from symbolsOf: a short name is there only when one declaration has it. */
    readonly symbols: Readonly<Record<string, SymbolTarget>>;
    readonly uses: readonly Use[];
    readonly sourceUrl: string;
    readonly editUrl: string;
    /** When each engine file last changed, by its path from the engine's root. */
    readonly lastChanges: ReadonlyMap<string, Date>;
}

/** A module with what its pages need beyond its declarations. */
export interface ModulePages {
    readonly module: ModuleModel;
    readonly status: string;
    readonly hasManual: boolean;
    readonly coverage: ModuleCoverage;
}

/** The route of the whole engine's coverage page. */
export const coverageRoute = 'reference/coverage';
/** The route of the reference's overview of every module. */
export const referenceRoute = 'reference';

const undocumentedNote = '<span class="undocumented">Not documented yet</span>';
const deprecatedBadge = '<span class="badge-deprecated">Deprecated</span>';

/** The anchor on the coverage page of a module's row. */
export function coverageAnchor(id: string): string {
    return `module-${id}`;
}

function linkerFor(route: string, targets: ReadonlyMap<string, Target>): Linker {
    return (refid) => {
        const target = targets.get(refid);
        return target && relativeUrl(route, target.route, target.anchor ? `#${target.anchor}` : '');
    };
}

/** The header a declaration is declared in, from the engine's root, or empty when it isn't in a public header. */
export function headerOf(declaration: XmlNode, engineRoot: string): string {
    const file = relativePosix(engineRoot, declarationLocation(declaration).file);
    return isPublicHeader(file) ? file : '';
}

const cell = (markdown: string): string => markdown.replace(/\|/g, '\\|');

function summaryTable(heading: string, rows: readonly (readonly [string, string])[]): string {
    if (rows.length === 0) return '';

    const lines = rows.map(([name, description]) => `| ${cell(name)} | ${cell(description)} |`);
    return [heading, '', '| Name | Description |', '| --- | --- |', ...lines].join('\n');
}

/** A declaration's brief for a table: its brief, "Deleted." or a quiet "Not documented yet", with its labels. */
function briefOf(declaration: XmlNode, link: Linker): string {
    const badge = deprecationOf(declaration, link) ? `${deprecatedBadge} ` : '';
    if (isDeleted(declaration) && !isDocumented(declaration)) return 'Deleted.';

    const brief = describeInline(child(declaration, 'briefdescription'), link);
    return badge + (brief || (isDocumented(declaration) ? '' : undocumentedNote));
}

/** A page's front matter: its title, sidebar label, summary, status, edit link and last change. */
function pageFrontMatter(
    context: PageContext,
    fields: { title: string; label: string; summary: string; status: string; header: string; order?: number },
): string {
    return formatFrontMatter({
        title: fields.title,
        description: fields.summary || undefined,
        // Each reference page's summary is the first sentence of what it shows first, so the banner leaves it out.
        excerpt: fields.summary ? true : undefined,
        status: fields.status || undefined,
        sidebar: fields.order === undefined ? { label: fields.label } : { label: fields.label, order: fields.order },
        editUrl: context.editUrl && fields.header ? `${context.editUrl}/${fields.header}` : undefined,
        lastUpdated: context.lastChanges.get(fields.header),
    });
}

function summaryOf(declaration: XmlNode): string {
    return firstSentence(describe(child(declaration, 'briefdescription'), () => undefined));
}

function templateLine(declaration: XmlNode): string {
    const list = child(declaration, 'templateparamlist');
    if (!list) return '';

    const parameters = childrenOf(list, 'param').map((parameter) => {
        const name = textOfChild(parameter, 'declname');
        const value = cleanType(textOf(child(parameter, 'defval')));
        return `${cleanType(textOf(child(parameter, 'type')))}${name ? ` ${name}` : ''}${value ? ` = ${value}` : ''}`;
    });
    return `template <${parameters.join(', ')}>\n`;
}

/** Collapses Doxygen's spacing in types ("Result< T > &" to "Result<T>&"). */
export function cleanType(type: string): string {
    return (
        type
            .replace(/\s+/g, ' ')
            .replace(/<\s+/g, '<')
            .replace(/\s+>/g, '>')
            .replace(/\s+([&*]+)(?=[\s,)>]|$)/g, '$1')
            // A named parameter: "const Desc &Desc" reads "const Desc& Desc", as the engine's code writes it.
            .replace(/(\w|>)\s+([&*]+)(?=[A-Za-z_])/g, '$1$2 ')
            .replace(/\s*=\s*(delete|default|0)$/, ' = $1')
            .trim()
    );
}

/** A member's declaration as C++. */
export function signatureOf(member: XmlNode): string {
    const type = cleanType(textOf(child(member, 'type')));
    const name = textOfChild(member, 'name');
    const parameters = cleanType(textOf(child(member, 'argsstring')));
    const initializer = textOf(child(member, 'initializer')).trim();
    const is = (attribute: string): boolean => member.attributes[attribute] === 'yes';
    const shortValue = (limit: number): string =>
        initializer && !initializer.includes('\n') && initializer.length <= limit ? ` ${initializer}` : '';
    const prefixed = (words: readonly (string | false)[]): string => {
        const prefix = words.filter(Boolean).join(' ');
        return prefix ? `${prefix} ` : '';
    };

    switch (member.attributes.kind) {
        case 'function': {
            const isVirtual = member.attributes.virt !== 'non-virtual' && !/\b(override|final)\b/.test(parameters);
            const prefix = prefixed([
                is('nodiscard') && '[[nodiscard]]',
                is('explicit') && 'explicit',
                is('static') && 'static',
                is('constexpr') && 'constexpr',
                isVirtual && 'virtual',
            ]);
            return `${templateLine(member)}${prefix}${type ? `${type} ` : ''}${name}${parameters};`;
        }
        case 'variable': {
            const prefix = prefixed([is('static') && 'static', is('constexpr') && 'constexpr']);
            return `${templateLine(member)}${prefix}${type} ${name}${parameters}${shortValue(100)};`;
        }
        case 'typedef':
            return textOfChild(member, 'definition').startsWith('using')
                ? `${templateLine(member)}using ${name} = ${type};`
                : `typedef ${type} ${name}${parameters};`;
        case 'enum':
            return `enum ${is('strong') ? 'class ' : ''}${name}${type ? ` : ${type}` : ''}`;
        case 'define': {
            const macroParameters = childrenOf(member, 'param').map((parameter) => textOfChild(parameter, 'defname'));
            const list = child(member, 'param') ? `(${macroParameters.join(', ')})` : '';
            return `#define ${name}${list}${shortValue(80)}`;
        }
        default:
            return `${type} ${name}${parameters}`;
    }
}

function enumValues(declaration: XmlNode, link: Linker): string {
    const rows = childrenOf(declaration, 'enumvalue').map((value) => {
        const initializer = cleanType(textOf(child(value, 'initializer')));
        const description = [
            describeInline(child(value, 'briefdescription'), link),
            describeInline(child(value, 'detaileddescription'), link),
        ];
        const name = codeSpan(`${textOfChild(value, 'name')}${initializer ? ` ${initializer}` : ''}`);
        return `| ${cell(name)} | ${cell(description.filter(Boolean).join(' '))} |`;
    });

    return rows.length ? ['| Value | Description |', '| --- | --- |', ...rows].join('\n') : '';
}

/** The quiet note on an entry with no doc comment, saying where to add one. */
export function undocumentedCallout(header: string): string {
    const where = header ? ` in <code>${escapeHtml(header)}</code>` : '';
    return (
        '<p class="undocumented-callout">Not documented yet. Add a <code>///</code> comment above its declaration' +
        `${where}.</p>`
    );
}

/** A member's full entry: its anchor, heading, signature, brief and detailed description. */
function entry(member: XmlNode, anchor: string, level: string, link: Linker, context: PageContext): string {
    const deprecated = deprecationOf(member, link) !== undefined;
    const parts = [
        `<a id="${anchor}"></a>`,
        `${level} ${codeSpan(textOfChild(member, 'name'))}${deprecated ? ` ${deprecatedBadge}` : ''}`,
        fence('cpp', signatureOf(member).split('\n')),
    ];

    if (isDeleted(member) && !isDocumented(member)) parts.push('Deleted.');
    else if (!isDocumented(member)) parts.push(undocumentedCallout(headerOf(member, context.engineRoot)));
    else {
        parts.push(
            describe(child(member, 'briefdescription'), link),
            describe(child(member, 'detaileddescription'), link),
        );
    }

    if (member.attributes.kind === 'enum') parts.push(enumValues(member, link));
    return parts.filter(Boolean).join('\n\n');
}

/** The include line, the module and the header of a page's declaration. */
function definitionBlock(declaration: XmlNode, pages: ModulePages, route: string, context: PageContext): string {
    const header = headerOf(declaration, context.engineRoot);
    const includeAt = header.lastIndexOf('/include/');
    const include = includeAt >= 0 ? header.slice(includeAt + '/include/'.length) : '';
    const moduleRoute = pages.hasManual ? `modules/${pages.module.id}` : pages.module.route;
    // The source browser opens the header at the declaration's line; as code text, the header reads alone.
    const line = declarationLocation(declaration).line;
    const hash = context.sourceUrl && line ? `#L${line}` : '';
    const headerLink = header ? ` · **Header:** ${codeLink(codeSpan(header), header, hash, context.sourceUrl)}` : '';
    return [
        include ? fence('cpp', [`#include "${include}"`]) : '',
        `**Module:** [${pages.module.title}](${relativeUrl(route, moduleRoute)})${headerLink}`,
    ]
        .filter(Boolean)
        .join('\n\n');
}

/** A description, or the quiet note that it has none. */
function overview(declaration: XmlNode, link: Linker, context: PageContext): string[] {
    if (!isDocumented(declaration)) return [undocumentedCallout(headerOf(declaration, context.engineRoot))];
    if (!hasText(child(declaration, 'detaileddescription'))) return [];

    return ['## Overview', describe(child(declaration, 'detaileddescription'), link)];
}

const memberGroups = [
    'Construction',
    'Functions',
    'Static functions',
    'Operators',
    'Data',
    'Nested types',
    'Enums',
] as const;
type MemberGroup = (typeof memberGroups)[number];

function memberGroupOf(member: XmlNode, shortName: string): MemberGroup {
    const name = textOfChild(member, 'name');
    switch (member.attributes.kind) {
        case 'function':
            if (name === shortName || name === `~${shortName}`) return 'Construction';
            if (name.startsWith('operator')) return 'Operators';
            return member.attributes.static === 'yes' ? 'Static functions' : 'Functions';
        case 'variable':
            return 'Data';
        case 'enum':
            return 'Enums';
        default:
            return 'Nested types';
    }
}

/**
 * The name "Used in" looks for: the short name when one declaration has it, otherwise the name without Blu::
 * ("Json::Write"), so a page that writes another module's `Write` isn't counted.
 */
function usedInName(name: string, symbols: Readonly<Record<string, SymbolTarget>>): string {
    const shortName = withoutTemplate(lastPart(name));
    return Object.hasOwn(symbols, shortName) ? shortName : withoutTemplate(name.replace(/^Blu::/, ''));
}

/** A class's declaration as C++: its template line, its kind and name, and the bases it shows. */
export function classDeclaration(item: ClassModel): string {
    const { compound } = item;
    const bases = childrenOf(compound, 'basecompoundref').filter((base) => base.attributes.prot !== 'private');
    const baseList = bases.map((base) => `${base.attributes.prot ?? 'public'} ${cleanType(textOf(base))}`).join(', ');
    const kind = compound.attributes.kind ?? 'class';
    return (
        `${templateLine(compound)}${kind} ${item.name}${compound.attributes.final === 'yes' ? ' final' : ''}` +
        (bases.length ? ` : ${baseList}` : '')
    );
}

/** A class's page. */
export function classPage(item: ClassModel, pages: ModulePages, context: PageContext): string {
    const { compound, route } = item;
    const link = linkerFor(route, context.targets);
    const shortName = withoutTemplate(lastPart(item.name));
    const linkTo = (refid: string, label: string): string => {
        const target = context.targets.get(refid);
        return target ? `[${codeSpan(label)}](${relativeUrl(route, target.route)})` : codeSpan(label);
    };

    const bases = childrenOf(compound, 'basecompoundref').filter((base) => base.attributes.prot !== 'private');
    const declaration = classDeclaration(item);
    const derived = childrenOf(compound, 'derivedcompoundref').filter((derivedClass) =>
        context.targets.has(derivedClass.attributes.refid ?? ''),
    );

    const header = headerOf(compound, context.engineRoot);
    const deprecation = deprecationOf(compound, link);
    const parts = [
        pageFrontMatter(context, {
            title: item.name,
            label: item.display,
            summary: summaryOf(compound),
            status: pages.status,
            header,
        }),
        deprecation ? `${deprecatedBadge} ` : '',
        describe(child(compound, 'briefdescription'), link),
        definitionBlock(compound, pages, route, context),
        ...overview(compound, link, context),
        '## Declaration',
        fence('cpp', declaration.split('\n')),
    ];

    if (bases.length) {
        const list = bases.map((base) =>
            base.attributes.refid
                ? linkTo(base.attributes.refid, cleanType(textOf(base)))
                : codeSpan(cleanType(textOf(base))),
        );
        parts.push(`**Derives from:** ${list.join(', ')}`);
    }

    if (derived.length) {
        const list = derived.map((derivedClass) =>
            linkTo(derivedClass.attributes.refid ?? '', textOf(derivedClass).replace(/^Blu::/, '')),
        );
        parts.push(`**Derived classes:** ${list.join(', ')}`);
    }

    parts.push(...memberSections(item, pages, shortName, link, context, linkTo));
    parts.push(
        usedInSection(
            item.display.includes('::') ? item.display : usedInName(item.name, context.symbols),
            context.uses,
            route,
            context.sourceUrl,
        ),
    );
    return `${parts.filter(Boolean).join('\n\n')}\n`;
}

function memberSections(
    item: ClassModel,
    pages: ModulePages,
    shortName: string,
    link: Linker,
    context: PageContext,
    linkTo: (refid: string, label: string) => string,
): string[] {
    const anchorOf = (member: XmlNode): string => context.targets.get(member.attributes.id ?? '')?.anchor ?? '';
    const nested = childrenOf(item.compound, 'innerclass').filter(
        (inner) => inner.attributes.prot === 'public' && context.targets.has(inner.attributes.refid ?? ''),
    );
    if (item.members.length + nested.length === 0) return [];

    const sections = ['## Members'];
    for (const group of memberGroups) {
        const rows = item.members
            .filter((member) => memberGroupOf(member, shortName) === group)
            .map(
                (member) =>
                    [
                        `[${codeSpan(textOfChild(member, 'name'))}](#${anchorOf(member)})`,
                        briefOf(member, link),
                    ] as const,
            );
        const nestedRows =
            group === 'Nested types'
                ? nested.map((inner) => {
                      const innerClass = pages.module.classes.find(
                          (candidate) => candidate.compound.attributes.id === inner.attributes.refid,
                      );
                      const brief = innerClass ? briefOf(innerClass.compound, link) : '';
                      return [linkTo(inner.attributes.refid ?? '', lastPart(textOf(inner))), brief] as const;
                  })
                : [];
        sections.push(summaryTable(`### ${group}`, [...rows, ...nestedRows]));
    }

    if (item.members.length) {
        sections.push('## Member details');
        for (const group of memberGroups) {
            for (const member of item.members.filter((candidate) => memberGroupOf(candidate, shortName) === group)) {
                sections.push(entry(member, anchorOf(member), '###', link, context));
            }
        }
    }

    return sections;
}

/** A namespace-level enum's page. */
export function enumPage(item: EnumModel, pages: ModulePages, context: PageContext): string {
    const link = linkerFor(item.route, context.targets);
    const shortName = lastPart(item.name);
    const parts = [
        pageFrontMatter(context, {
            title: item.name,
            label: shortName,
            summary: summaryOf(item.declaration),
            status: pages.status,
            header: headerOf(item.declaration, context.engineRoot),
        }),
        deprecationOf(item.declaration, link) ? deprecatedBadge : '',
        describe(child(item.declaration, 'briefdescription'), link),
        definitionBlock(item.declaration, pages, item.route, context),
        ...overview(item.declaration, link, context),
        '## Declaration',
        fence('cpp', [signatureOf(item.declaration)]),
        '## Values',
        enumValues(item.declaration, link),
        usedInSection(usedInName(item.name, context.symbols), context.uses, item.route, context.sourceUrl),
    ];
    return `${parts.filter(Boolean).join('\n\n')}\n`;
}

/** A namespace-level function's page, its overloads together. */
export function functionPage(group: FunctionGroup, pages: ModulePages, context: PageContext): string {
    const link = linkerFor(group.route, context.targets);
    const shortName = withoutTemplate(lastPart(group.name));
    const first = group.overloads[0];
    if (!first) return '';

    const parts = [
        pageFrontMatter(context, {
            title: group.name,
            label: shortName,
            summary: summaryOf(first),
            status: pages.status,
            header: headerOf(first, context.engineRoot),
        }),
        definitionBlock(first, pages, group.route, context),
        group.overloads.length > 1 ? `${group.overloads.length} overloads.` : '',
        ...group.overloads.map((overload) =>
            entry(overload, context.targets.get(overload.attributes.id ?? '')?.anchor ?? '', '##', link, context),
        ),
        usedInSection(usedInName(group.name, context.symbols), context.uses, group.route, context.sourceUrl),
    ];
    return `${parts.filter(Boolean).join('\n\n')}\n`;
}

/** The summary tables of what a module declares: all of it, or one namespace's part. */
function contentsTables(
    module: ModuleModel,
    route: string,
    link: Linker,
    context: PageContext,
    inNamespace?: string,
): string[] {
    const keep = (name: string): boolean => inNamespace === undefined || scopeOf(name) === inNamespace;
    const linkTo = (target: string, label: string, anchor = ''): string =>
        `[${codeSpan(label)}](${relativeUrl(route, target, anchor)})`;
    const memberRow = (member: XmlNode): readonly [string, string] => {
        const target = context.targets.get(member.attributes.id ?? '');
        const name = linkTo(target?.route ?? module.route, textOfChild(member, 'name'), `#${target?.anchor ?? ''}`);
        return [name, briefOf(member, link)];
    };
    const classRows = (kinds: readonly string[]): (readonly [string, string])[] =>
        module.classes
            .filter((item) => kinds.includes(item.compound.attributes.kind ?? ''))
            .filter((item) => inNamespace === undefined || item.name === `${inNamespace}::${item.display}`)
            .map((item) => [linkTo(item.route, item.display), briefOf(item.compound, link)]);

    return [
        summaryTable('## Classes', classRows(['class', 'union'])),
        summaryTable('## Structs', classRows(['struct'])),
        summaryTable(
            '## Enums',
            module.enums
                .filter((item) => keep(item.name))
                .map((item) => [linkTo(item.route, lastPart(item.name)), briefOf(item.declaration, link)] as const),
        ),
        summaryTable(
            '## Functions',
            module.functionGroups
                .filter((group) => keep(group.name))
                .map((group) => {
                    const first = group.overloads[0];
                    return [linkTo(group.route, lastPart(group.name)), first ? briefOf(first, link) : ''] as const;
                }),
        ),
        summaryTable(
            '## Type aliases',
            module.typedefs.filter((member) => keep(textOfChild(member, 'qualifiedname'))).map(memberRow),
        ),
        summaryTable(
            '## Variables',
            module.variables.filter((member) => keep(textOfChild(member, 'qualifiedname'))).map(memberRow),
        ),
        inNamespace === undefined ? summaryTable('## Macros', module.macros.map(memberRow)) : '',
    ];
}

/** A page of what a module declares in one namespace. */
export function namespacePage(namespace: NamespaceModel, pages: ModulePages, context: PageContext): string {
    const link = linkerFor(namespace.route, context.targets);
    const parts = [
        pageFrontMatter(context, {
            title: namespace.name,
            label: namespace.name.replace(/^Blu::/, ''),
            summary: namespace.compound ? summaryOf(namespace.compound) : '',
            status: pages.status,
            header: '',
        }),
        namespace.compound ? describe(child(namespace.compound, 'briefdescription'), link) : '',
        namespace.compound ? describe(child(namespace.compound, 'detaileddescription'), link) : '',
        `What the [${pages.module.title}](${relativeUrl(namespace.route, pages.module.route)}) module declares in ` +
            `${codeSpan(namespace.name)}.`,
        ...contentsTables(pages.module, namespace.route, link, context, namespace.name),
    ];
    return `${parts.filter(Boolean).join('\n\n')}\n`;
}

function coverageLine(pages: ModulePages): string {
    const total = overall(pages.coverage.tallies);
    const missing = total.total - total.documented;
    const link = relativeUrl(pages.module.route, coverageRoute, `#${coverageAnchor(pages.module.id)}`);
    return (
        `**[Coverage](${link}):** ${total.documented} of ${total.total} public declarations are documented ` +
        `(${percentOf(total)}%)${missing ? `; ${missing} aren't yet.` : '.'}`
    );
}

/** A module's reference index: its coverage and every declaration by kind. */
export function moduleIndexPage(pages: ModulePages, context: PageContext): string {
    const { module, coverage } = pages;
    const link = linkerFor(module.route, context.targets);
    const missing = coverage.missing.map((item) => {
        if (!item.target) return `- ${codeSpan(item.label)}`;

        const hash = item.target.anchor ? `#${item.target.anchor}` : '';
        return `- [${codeSpan(item.label)}](${relativeUrl(module.route, item.target.route, hash)})`;
    });

    const parts = [
        pageFrontMatter(context, {
            title: `${module.title} API reference`,
            label: 'Overview',
            summary: `The public API of the ${module.title} module, generated from the doc comments in its headers.`,
            status: pages.status,
            header: '',
            order: 0,
        }),
        `The public API of the ${module.title} module, generated from the doc comments in its headers.` +
            (pages.hasManual
                ? ` [The module's page](${relativeUrl(module.route, `modules/${module.id}`)}) explains how to use it.`
                : ''),
        coverageLine(pages),
        missing.length
            ? `<details>\n<summary>The ${missing.length} not documented yet</summary>\n\n` +
              `${missing.join('\n')}\n\n</details>`
            : '',
        summaryTable(
            '## Namespaces',
            module.namespaces.map((namespace) => {
                const brief = namespace.compound
                    ? describeInline(child(namespace.compound, 'briefdescription'), link)
                    : '';
                return [`[${codeSpan(namespace.name)}](${relativeUrl(module.route, namespace.route)})`, brief] as const;
            }),
        ),
        ...contentsTables(module, module.route, link, context),
    ];

    const details = [...module.typedefs, ...module.variables, ...module.macros];
    if (details.length) {
        parts.push('## Details');
        for (const member of details) {
            parts.push(
                entry(member, context.targets.get(member.attributes.id ?? '')?.anchor ?? '', '###', link, context),
            );
        }
    }

    return `${parts.filter(Boolean).join('\n\n')}\n`;
}

function tallyCell(tally: Tally): string {
    return tally.total === 0 ? '' : `${tally.documented}/${tally.total}`;
}

const missingCount = (tallies: ModuleCoverage['tallies']): number => {
    const total = overall(tallies);
    return total.total - total.documented;
};

/** The whole engine's coverage: each module's and each class's documented and total declarations by kind. */
export function coveragePage(allPages: readonly ModulePages[]): string {
    const route = coverageRoute;
    const kindHeadings = '| Classes | Functions | Data | Types | Enums | Macros | Overall |';
    const kindCells = (tallies: ModuleCoverage['tallies']): string => {
        const total = overall(tallies);
        const cells = coverageKinds.map((kind) => tallyCell(tallies[kind])).join(' | ');
        return `${cells} | **${percentOf(total)}%** ${total.documented}/${total.total}`;
    };

    const modules = [...allPages].sort(
        (first, second) => missingCount(second.coverage.tallies) - missingCount(first.coverage.tallies),
    );
    const moduleRows = modules.map((pages) => {
        const anchor = `<span id="${coverageAnchor(pages.module.id)}"></span>`;
        const name = `${anchor}[${pages.module.title}](${relativeUrl(route, pages.module.route)})`;
        return `| ${name} | ${kindCells(pages.coverage.tallies)} |`;
    });

    const classes = allPages
        .flatMap((pages) => pages.coverage.classes.map((item) => ({ pages, item })))
        .sort(
            (first, second) =>
                missingCount(second.item.tallies) - missingCount(first.item.tallies) ||
                first.item.display.localeCompare(second.item.display),
        );
    const classRow = ({ pages, item }: { pages: ModulePages; item: ClassCoverage }): string => {
        const name = `[${codeSpan(item.display)}](${relativeUrl(route, item.route)})`;
        return `| ${cell(name)} | ${pages.module.title} | ${kindCells(item.tallies)} |`;
    };

    const totals = allPages.map((pages) => overall(pages.coverage.tallies));
    const documented = totals.reduce((sum, tally) => sum + tally.documented, 0);
    const total = totals.reduce((sum, tally) => sum + tally.total, 0);

    const parts = [
        formatFrontMatter({
            title: 'Coverage',
            description: 'How much of each module and class has a doc comment, the biggest gaps first.',
            sidebar: { label: 'Coverage', order: 1 },
        }),
        `How much of the engine's public API has a doc comment: ${documented} of ${total} declarations ` +
            `(${percentOf({ documented, total })}%). Each count is documented/total; ` +
            `a class's "Classes" count is its own description. The biggest gaps come first, so this is the to-do ` +
            'list for the doc comments: a declaration gets one as a `///` comment above it in its header.',
        '## Modules',
        [`| Module ${kindHeadings}`, `| --- ${'| --- '.repeat(7)}|`, ...moduleRows].join('\n'),
        '## Classes',
        [`| Class | Module ${kindHeadings}`, `| --- | --- ${'| --- '.repeat(7)}|`, ...classes.map(classRow)].join('\n'),
    ];
    return `${parts.join('\n\n')}\n`;
}

/** The reference's overview: every module's API reference, by domain, with its coverage. */
export function referenceOverviewPage(allPages: readonly ModulePages[]): string {
    const route = referenceRoute;
    const domainNames = [...domains.map((domain) => domain.name), otherDomain];
    const sections = domainNames.flatMap((domainName) => {
        const inDomain = allPages.filter(
            (pages) => placeModule(pages.module.id, pages.module.title).domain === domainName,
        );
        if (inDomain.length === 0) return [];

        const rows = inDomain.map((pages) => {
            const total = overall(pages.coverage.tallies);
            const name = `[${pages.module.title}](${relativeUrl(route, pages.module.route)})`;
            return `| ${name} | ${pages.module.classes.length} | ${percentOf(total)}% |`;
        });
        return [`## ${domainName}`, ['| Module | Classes | Documented |', '| --- | --- | --- |', ...rows].join('\n')];
    });

    const parts = [
        formatFrontMatter({
            title: 'API reference',
            description: "Every module's API, generated from the doc comments in the engine's public headers.",
            excerpt: true,
            sidebar: { label: 'Overview', order: 0 },
        }),
        "Every module's API, generated from the doc comments in the engine's public headers. " +
            `[Coverage](${relativeUrl(route, coverageRoute)}) lists what isn't documented yet.`,
        ...sections,
    ];
    return `${parts.join('\n\n')}\n`;
}

/** A plain one-line summary of a module from its namespace's doc comment, or empty. */
export function moduleOverview(module: ModuleModel): string {
    const lastGroupPart = (module.group.split('_').at(-1) ?? module.group).toLowerCase();
    const namespace = module.namespaces.find((item) => lastPart(item.name).toLowerCase() === lastGroupPart);
    if (!namespace?.compound) return '';

    const link: Linker = () => undefined;
    return [
        describe(child(namespace.compound, 'briefdescription'), link),
        describe(child(namespace.compound, 'detaileddescription'), link),
    ]
        .filter(Boolean)
        .join('\n\n');
}

/** A class's brief without links, for lists outside the reference. */
export function plainBrief(compound: XmlNode): string {
    return describeInline(child(compound, 'briefdescription'), () => undefined);
}

/** Whether a declaration is deprecated. */
export function isDeprecated(declaration: XmlNode): boolean {
    return deprecationOf(declaration, () => undefined) !== undefined;
}
