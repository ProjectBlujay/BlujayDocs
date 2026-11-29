// Doxygen's description XML (a brief or a detailed description) as Markdown for Starlight: paragraphs, code blocks,
// inline code, bold and emphasis, lists, tables, @note and @warning as asides, @deprecated as a caution, @param and
// @return as short lists, and references to documented entities as links to their pages.
import { codeSpan, fence } from '../lib/markdown.ts';
import { child, childrenOf, textOf, type XmlNode } from '../lib/xml.ts';

/** The URL of a documented entity's page, relative to the page being written, or undefined if it has none. */
export type Linker = (refid: string) => string | undefined;

/** What a deprecated declaration says when its @deprecated gives no reason. */
export const defaultDeprecation = 'Deprecated: it will be removed in a later version, so new code shouldn’t use it.';

const symbols: Readonly<Record<string, string>> = {
    ndash: '–',
    mdash: '—',
    nonbreakablespace: ' ',
    lsquo: '‘',
    rsquo: '’',
    ldquo: '“',
    rdquo: '”',
    laquo: '«',
    raquo: '»',
    copy: '©',
    trademark: '™',
    registered: '®',
    times: '×',
    deg: '°',
    plusmn: '±',
    middot: '·',
    bull: '•',
    larr: '←',
    rarr: '→',
    uarr: '↑',
    darr: '↓',
    harr: '↔',
    le: '≤',
    ge: '≥',
    ne: '≠',
    minus: '−',
    hellip: '…',
    zwj: '',
    zwnj: '',
    lrm: '',
    rlm: '',
    sp: ' ',
};

const asides: Readonly<Record<string, string>> = {
    note: 'note',
    remark: 'note',
    remarks: 'note',
    warning: 'caution',
    attention: 'caution',
    important: 'caution',
};

const labels: Readonly<Record<string, string>> = {
    return: 'Returns',
    since: 'Since',
    version: 'Version',
    date: 'Date',
    author: 'Author',
    authors: 'Authors',
    pre: 'Precondition',
    post: 'Postcondition',
    invariant: 'Invariant',
    copyright: 'Copyright',
    see: 'See also',
};

const parameterLabels: Readonly<Record<string, string>> = {
    param: 'Parameters',
    templateparam: 'Template parameters',
    retval: 'Return values',
    exception: 'Throws',
};

const languages: Readonly<Record<string, string>> = {
    '.cpp': 'cpp',
    '.h': 'cpp',
    '.hpp': 'cpp',
    '.mm': 'objective-cpp',
    '.cmake': 'cmake',
    '.json': 'json',
    '.sh': 'sh',
    '.ps1': 'powershell',
    '.md': 'markdown',
    '.txt': 'text',
    '.hlsl': 'hlsl',
    '.slang': 'hlsl',
};

// Tags whose content is dropped: output for other formats, and pictures the site can't show yet.
const droppedTags = new Set([
    'image',
    'htmlonly',
    'rtfonly',
    'latexonly',
    'manonly',
    'docbookonly',
    'xmlonly',
    'dot',
    'msc',
    'plantuml',
]);

// Every other tag the converter reads: blocks, inline markup, and the parts their parents read.
const knownTags = new Set([
    'briefdescription',
    'detaileddescription',
    'para',
    'internal',
    'details',
    'summary',
    'programlisting',
    'codeline',
    'highlight',
    'verbatim',
    'preformatted',
    'itemizedlist',
    'orderedlist',
    'listitem',
    'simplesect',
    'title',
    'parameterlist',
    'parameteritem',
    'parameternamelist',
    'parametername',
    'parametertype',
    'parameterdescription',
    'heading',
    'sect1',
    'sect2',
    'sect3',
    'sect4',
    'sect5',
    'sect6',
    'table',
    'row',
    'entry',
    'blockquote',
    'hruler',
    'xrefsect',
    'xreftitle',
    'xrefdescription',
    '#text',
    'computeroutput',
    'ref',
    'ulink',
    'bold',
    'emphasis',
    'cite',
    'strike',
    'del',
    's',
    'superscript',
    'subscript',
    'linebreak',
    'anchor',
    'formula',
    'emoji',
    'underline',
    'ins',
    'small',
    'center',
]);

/** A description as Markdown blocks. */
export function describe(node: XmlNode | undefined, link: Linker): string {
    return node ? blocks(node.children, link).join('\n\n') : '';
}

/** A description on one line, for a brief or a table cell. */
export function describeInline(node: XmlNode | undefined, link: Linker): string {
    return describe(node, link)
        .replace(/\s*\n+\s*/g, ' ')
        .trim();
}

/** Whether a description holds any text. */
export function hasText(node: XmlNode | undefined): boolean {
    return textOf(node).trim() !== '';
}

/** The tags under a node that the converter doesn't know, so a run can report the markup it renders badly. */
export function unknownTagsIn(node: XmlNode | undefined): string[] {
    if (!node) return [];

    const known = knownTags.has(node.tag) || droppedTags.has(node.tag) || node.tag in symbols;
    return [...(known ? [] : [node.tag]), ...node.children.flatMap(unknownTagsIn)];
}

/** Why a declaration is deprecated (its @deprecated text, or the default sentence), or undefined if it isn't. */
export function deprecationOf(declaration: XmlNode, link: Linker): string | undefined {
    const section = findDeprecation(child(declaration, 'detaileddescription'));
    if (!section) return undefined;

    return describeInline(child(section, 'xrefdescription'), link) || defaultDeprecation;
}

function findDeprecation(node: XmlNode | undefined): XmlNode | undefined {
    if (!node) return undefined;
    if (node.tag === 'xrefsect' && isDeprecation(node)) return node;

    for (const item of node.children) {
        const found = findDeprecation(item);
        if (found) return found;
    }

    return undefined;
}

function isDeprecation(section: XmlNode): boolean {
    return /^deprecated$/i.test(textOf(child(section, 'xreftitle')).trim());
}

function blocks(nodes: readonly XmlNode[], link: Linker): string[] {
    const out: string[] = [];
    let line = '';
    const flush = (): void => {
        const text = line.replace(/\s+/g, ' ').trim();
        if (text !== '') out.push(text);
        line = '';
    };

    for (const node of nodes) {
        const block = blockOf(node, link);
        if (block === undefined) {
            line += inlineOf(node, link);
        } else {
            flush();
            if (block !== '') out.push(block);
        }
    }

    flush();
    return out;
}

/** A node as a Markdown block, or undefined if it's inline. */
function blockOf(node: XmlNode, link: Linker): string | undefined {
    if (droppedTags.has(node.tag)) return '';

    switch (node.tag) {
        case 'para':
        case 'internal':
        case 'details':
            return blocks(node.children, link).join('\n\n');
        case 'summary':
            return `**${inline(node.children, link).trim()}**`;
        case 'programlisting': {
            const language = languages[node.attributes.filename ?? ''] ?? 'cpp';
            const lines = childrenOf(node, 'codeline').map((line) => textOf(line).trimEnd());
            return fence(language, lines);
        }
        case 'verbatim':
        case 'preformatted':
            return fence(
                'text',
                textOf(node)
                    .replace(/^\n+|\s+$/g, '')
                    .split('\n'),
            );
        case 'itemizedlist':
        case 'orderedlist':
            return listOf(node, link);
        case 'simplesect':
            return simpleSection(node, link);
        case 'parameterlist':
            return parameterList(node, link);
        case 'heading':
            return `#### ${inline(node.children, link).trim()}`;
        case 'sect1':
        case 'sect2':
        case 'sect3':
        case 'sect4':
        case 'sect5':
        case 'sect6':
            return section(node, link);
        case 'table':
            return table(node, link);
        case 'blockquote':
            return blocks(node.children, link)
                .join('\n\n')
                .split('\n')
                .map((line) => `> ${line}`)
                .join('\n');
        case 'hruler':
            return '---';
        case 'xrefsect':
            return crossReferenceSection(node, link);
        default:
            return undefined;
    }
}

function listOf(node: XmlNode, link: Linker): string {
    const items = childrenOf(node, 'listitem').map((item, index) => {
        const marker = node.tag === 'orderedlist' ? `${index + 1}. ` : '- ';
        const body = blocks(item.children, link).join('\n\n');
        return marker + body.split('\n').join(`\n${' '.repeat(marker.length)}`);
    });

    return items.join('\n');
}

function withoutTitle(node: XmlNode): XmlNode[] {
    return node.children.filter((item) => item.tag !== 'title');
}

function simpleSection(node: XmlNode, link: Linker): string {
    const kind = node.attributes.kind ?? '';
    const body = blocks(withoutTitle(node), link);
    if (asides[kind]) return `:::${asides[kind]}\n${body.join('\n\n')}\n:::`;
    if (kind === 'rcs') return '';

    if (kind === 'par') {
        const title = inline(child(node, 'title')?.children ?? [], link).trim();
        return `**${title}** ${body.join(' ')}`;
    }

    return `**${labels[kind] ?? kind}:** ${body.join(' ')}`;
}

function parameterList(node: XmlNode, link: Linker): string {
    const items = childrenOf(node, 'parameteritem').map((item) => {
        const names = childrenOf(child(item, 'parameternamelist'), 'parametername').map((name) => {
            const direction = name.attributes.direction ? ` (${name.attributes.direction})` : '';
            return `${codeSpan(textOf(name))}${direction}`;
        });
        const description = blocks(child(item, 'parameterdescription')?.children ?? [], link).join(' ');
        return `- ${names.join(', ')}${description ? `: ${description}` : ''}`;
    });

    return `**${parameterLabels[node.attributes.kind ?? ''] ?? 'Parameters'}**\n\n${items.join('\n')}`;
}

function section(node: XmlNode, link: Linker): string {
    const title = inline(child(node, 'title')?.children ?? [], link).trim();
    const body = blocks(withoutTitle(node), link);
    return [title ? `#### ${title}` : '', ...body].filter(Boolean).join('\n\n');
}

function crossReferenceSection(node: XmlNode, link: Linker): string {
    const title = textOf(child(node, 'xreftitle')).trim();
    const body = blocks(child(node, 'xrefdescription')?.children ?? [], link).join('\n\n');
    if (isDeprecation(node)) return `:::caution[Deprecated]\n${body || defaultDeprecation}\n:::`;

    return `:::note[${title}]\n${body}\n:::`;
}

function table(node: XmlNode, link: Linker): string {
    const rows = childrenOf(node, 'row').map((row) => childrenOf(row, 'entry').map((entry) => cell(entry, link)));
    if (rows.length === 0) return '';

    const width = Math.max(...rows.map((row) => row.length));
    const line = (row: readonly string[]): string => {
        const cells = Array.from({ length: width }, (_, index) => row[index] ?? '');
        return `| ${cells.join(' | ')} |`;
    };
    return [line(rows[0] ?? []), `|${' --- |'.repeat(width)}`, ...rows.slice(1).map(line)].join('\n');
}

function cell(entry: XmlNode, link: Linker): string {
    return blocks(entry.children, link).join('<br />').replace(/\n+/g, ' ').replace(/\|/g, '\\|');
}

function escapeText(text: string): string {
    return text.replace(/[\\`*_[\]<>]/g, '\\$&');
}

function wrapped(marker: string, text: string): string {
    return text ? `${marker}${text}${marker}` : '';
}

function inline(nodes: readonly XmlNode[], link: Linker): string {
    return nodes.map((node) => inlineOf(node, link)).join('');
}

function inlineOf(node: XmlNode, link: Linker): string {
    if (node.tag === '#text') return escapeText(node.text);
    if (node.tag in symbols) return symbols[node.tag] ?? '';

    const inner = inline(node.children, link).trim();
    switch (node.tag) {
        case 'computeroutput':
            return inlineCode(node, link);
        case 'ref': {
            const url = link(node.attributes.refid ?? '');
            return url ? `[${inner}](${url})` : inner;
        }
        case 'ulink':
            return `[${inner}](${node.attributes.url ?? ''})`;
        case 'bold':
            return wrapped('**', inner);
        case 'emphasis':
        case 'cite':
            return wrapped('*', inner);
        case 'strike':
        case 'del':
        case 's':
            return wrapped('~~', inner);
        case 'superscript':
            return `<sup>${inner}</sup>`;
        case 'subscript':
            return `<sub>${inner}</sub>`;
        case 'linebreak':
            return '<br />';
        case 'anchor':
            return '';
        case 'formula':
            return codeSpan(textOf(node).replace(/^\$|\$$/g, ''));
        case 'emoji':
            return node.attributes.unicode ?? node.attributes.name ?? '';
        default: {
            // A block inside a sentence (a list in a table cell) flattens onto the line; an unknown tag keeps its text.
            const block = blockOf(node, link);
            return block === undefined ? inline(node.children, link) : ` ${block.replace(/\n+/g, ' ')} `;
        }
    }
}

// Inline code that is only a reference links the whole span to the entity's page.
function inlineCode(node: XmlNode, link: Linker): string {
    const elements = node.children.filter((item) => item.tag !== '#text' || item.text.trim() !== '');
    const only = elements.length === 1 ? elements[0] : undefined;
    const url = only?.tag === 'ref' ? link(only.attributes.refid ?? '') : undefined;
    return url ? `[${codeSpan(textOf(node))}](${url})` : codeSpan(textOf(node));
}
