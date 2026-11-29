// Doxygen's description XML (a brief or a detailed description) as Markdown for Starlight: paragraphs, code blocks,
// inline code, bold and emphasis, lists, tables, @note and @warning as asides, @param and @return as short lists,
// and references to documented entities as links to their pages.
import { child, childrenOf, textOf, type XmlNode } from './xml.ts';

export interface DescribeContext {
    /** The URL of a documented entity's page (relative to the page being written), or undefined if it has none. */
    link: (refid: string) => string | undefined;
    /** Tags the converter met and doesn't know, reported after a run so the converter can learn them. */
    unknown: Set<string>;
}

/** A description as Markdown blocks. */
export function describe(node: XmlNode | undefined, context: DescribeContext): string {
    return node ? blocks(node.children, context).join('\n\n') : '';
}

/** A description on one line, for a brief or a table cell. */
export function describeInline(node: XmlNode | undefined, context: DescribeContext): string {
    return describe(node, context).replace(/\s*\n+\s*/g, ' ').trim();
}

/** Whether a description holds any text. */
export function hasText(node: XmlNode | undefined): boolean {
    return textOf(node).trim() !== '';
}

const symbols: Record<string, string> = {
    ndash: '–', mdash: '—', nonbreakablespace: ' ', lsquo: '‘', rsquo: '’', ldquo: '“',
    rdquo: '”', laquo: '«', raquo: '»', copy: '©', trademark: '™', registered: '®',
    times: '×', deg: '°', plusmn: '±', middot: '·', bull: '•', larr: '←', rarr: '→',
    uarr: '↑', darr: '↓', harr: '↔', le: '≤', ge: '≥', ne: '≠', minus: '−',
    hellip: '…', zwj: '', zwnj: '', lrm: '', rlm: '', sp: ' ',
};

const asides: Record<string, string> = {
    note: 'note', remark: 'note', remarks: 'note', warning: 'caution', attention: 'caution', important: 'caution',
};

const labels: Record<string, string> = {
    return: 'Returns', since: 'Since', version: 'Version', date: 'Date', author: 'Author', authors: 'Authors',
    pre: 'Precondition', post: 'Postcondition', invariant: 'Invariant', copyright: 'Copyright', see: 'See also',
};

const parameterLabels: Record<string, string> = {
    param: 'Parameters', templateparam: 'Template parameters', retval: 'Return values', exception: 'Throws',
};

const languages: Record<string, string> = {
    '.cpp': 'cpp', '.h': 'cpp', '.hpp': 'cpp', '.mm': 'objective-cpp', '.cmake': 'cmake', '.json': 'json',
    '.sh': 'sh', '.ps1': 'powershell', '.md': 'markdown', '.txt': 'text', '.hlsl': 'hlsl', '.slang': 'hlsl',
};

function escapeText(text: string): string {
    return text.replace(/[\\`*_[\]<>]/g, '\\$&');
}

export function codeSpan(text: string): string {
    const trimmed = text.replace(/\s+/g, ' ').trim();
    if (trimmed === '') return '';
    return trimmed.includes('`') ? `\`\` ${trimmed} \`\`` : `\`${trimmed}\``;
}

export function fence(language: string, lines: string[]): string {
    return [`\`\`\`${language}`, ...lines, '```'].join('\n');
}

function blocks(nodes: XmlNode[], context: DescribeContext): string[] {
    const out: string[] = [];
    let line = '';
    const flush = (): void => {
        const text = line.replace(/\s+/g, ' ').trim();
        if (text !== '') out.push(text);
        line = '';
    };
    for (const node of nodes) {
        const block = blockOf(node, context);
        if (block === undefined) {
            line += inline([node], context);
        } else {
            flush();
            if (block !== '') out.push(block);
        }
    }
    flush();
    return out;
}

/** A node as a Markdown block, or undefined if it's inline. */
function blockOf(node: XmlNode, context: DescribeContext): string | undefined {
    switch (node.tag) {
        case 'para':
        case 'internal':
        case 'details':
            return blocks(node.children, context).join('\n\n');
        case 'summary':
            return `**${inline(node.children, context).trim()}**`;
        case 'programlisting': {
            const language = languages[node.attrs.filename ?? ''] ?? 'cpp';
            return fence(language, childrenOf(node, 'codeline').map((line) => textOf(line).trimEnd()));
        }
        case 'verbatim':
        case 'preformatted':
            return fence('text', textOf(node).replace(/^\n+|\s+$/g, '').split('\n'));
        case 'itemizedlist':
        case 'orderedlist':
            return childrenOf(node, 'listitem').map((item, index) => {
                const marker = node.tag === 'orderedlist' ? `${index + 1}. ` : '- ';
                const body = blocks(item.children, context).join('\n\n');
                return marker + body.split('\n').join(`\n${' '.repeat(marker.length)}`);
            }).join('\n');
        case 'simplesect': {
            const kind = node.attrs.kind ?? '';
            const body = blocks(node.children.filter((item) => item.tag !== 'title'), context);
            if (asides[kind]) return `:::${asides[kind]}\n${body.join('\n\n')}\n:::`;
            if (kind === 'par') return `**${inline(child(node, 'title')?.children ?? [], context).trim()}** ${body.join(' ')}`;
            if (kind === 'rcs') return '';
            if (!labels[kind]) context.unknown.add(`simplesect kind="${kind}"`);
            return `**${labels[kind] ?? kind}:** ${body.join(' ')}`;
        }
        case 'parameterlist': {
            const items = childrenOf(node, 'parameteritem').map((item) => {
                const names = childrenOf(child(item, 'parameternamelist'), 'parametername').map((name) => {
                    const direction = name.attrs.direction ? ` (${name.attrs.direction})` : '';
                    return `${codeSpan(textOf(name))}${direction}`;
                });
                const description = blocks(child(item, 'parameterdescription')?.children ?? [], context).join(' ');
                return `- ${names.join(', ')}${description ? `: ${description}` : ''}`;
            });
            return `**${parameterLabels[node.attrs.kind ?? ''] ?? 'Parameters'}**\n\n${items.join('\n')}`;
        }
        case 'heading':
            return `#### ${inline(node.children, context).trim()}`;
        case 'sect1':
        case 'sect2':
        case 'sect3':
        case 'sect4':
        case 'sect5':
        case 'sect6': {
            const title = inline(child(node, 'title')?.children ?? [], context).trim();
            const body = blocks(node.children.filter((item) => item.tag !== 'title'), context);
            return [title ? `#### ${title}` : '', ...body].filter(Boolean).join('\n\n');
        }
        case 'table':
            return table(node, context);
        case 'blockquote':
            return blocks(node.children, context).join('\n\n').split('\n').map((line) => `> ${line}`).join('\n');
        case 'hruler':
            return '---';
        case 'xrefsect': {
            const title = textOf(child(node, 'xreftitle')).trim();
            const body = blocks(child(node, 'xrefdescription')?.children ?? [], context).join('\n\n');
            return `:::${/deprecated/i.test(title) ? 'caution' : 'note'}[${title}]\n${body}\n:::`;
        }
        case 'image':
        case 'htmlonly':
        case 'rtfonly':
        case 'latexonly':
        case 'manonly':
        case 'docbookonly':
        case 'xmlonly':
        case 'dot':
        case 'msc':
        case 'plantuml':
            context.unknown.add(node.tag);
            return '';
        default:
            return undefined;
    }
}

function table(node: XmlNode, context: DescribeContext): string {
    const rows = childrenOf(node, 'row').map((row) => childrenOf(row, 'entry').map((entry) => cell(entry, context)));
    if (rows.length === 0) return '';
    const width = Math.max(...rows.map((row) => row.length));
    const line = (row: string[]): string => `| ${Array.from({ length: width }, (_, i) => row[i] ?? '').join(' | ')} |`;
    return [line(rows[0]), `|${' --- |'.repeat(width)}`, ...rows.slice(1).map(line)].join('\n');
}

function cell(entry: XmlNode, context: DescribeContext): string {
    return blocks(entry.children, context).join('<br />').replace(/\n+/g, ' ').replace(/\|/g, '\\|');
}

function inline(nodes: XmlNode[], context: DescribeContext): string {
    let out = '';
    for (const node of nodes) {
        if (node.tag === '#text') {
            out += escapeText(node.text);
            continue;
        }
        if (node.tag in symbols) {
            out += symbols[node.tag];
            continue;
        }
        const inner = (): string => inline(node.children, context).trim();
        switch (node.tag) {
            case 'computeroutput': {
                const elements = node.children.filter((item) => item.tag !== '#text' || item.text.trim() !== '');
                const url = elements.length === 1 && elements[0].tag === 'ref' ? context.link(elements[0].attrs.refid ?? '') : undefined;
                out += url ? `[${codeSpan(textOf(node))}](${url})` : codeSpan(textOf(node));
                break;
            }
            case 'ref': {
                const url = context.link(node.attrs.refid ?? '');
                out += url ? `[${inner()}](${url})` : inner();
                break;
            }
            case 'ulink':
                out += `[${inner()}](${node.attrs.url ?? ''})`;
                break;
            case 'bold':
                out += inner() ? `**${inner()}**` : '';
                break;
            case 'emphasis':
            case 'cite':
                out += inner() ? `*${inner()}*` : '';
                break;
            case 'strike':
            case 'del':
            case 's':
                out += inner() ? `~~${inner()}~~` : '';
                break;
            case 'superscript':
                out += `<sup>${inner()}</sup>`;
                break;
            case 'subscript':
                out += `<sub>${inner()}</sub>`;
                break;
            case 'linebreak':
                out += '<br />';
                break;
            case 'anchor':
                break;
            case 'formula':
                out += codeSpan(textOf(node).replace(/^\$|\$$/g, ''));
                break;
            case 'emoji':
                out += node.attrs.unicode ?? node.attrs.name ?? '';
                break;
            case 'underline':
            case 'ins':
            case 'small':
            case 'center':
                out += inline(node.children, context);
                break;
            default: {
                const block = blockOf(node, context);
                if (block !== undefined) {
                    out += ` ${block.replace(/\n+/g, ' ')} `;
                } else {
                    context.unknown.add(node.tag);
                    out += inline(node.children, context);
                }
            }
        }
    }
    return out;
}
