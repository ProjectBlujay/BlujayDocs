// Small pieces of Markdown every generator writes: code spans and blocks, front matter, a page's first sentence, HTML
// text, and links into the engine's code.
import { existsSync, readFileSync } from 'node:fs';

/** A value of a front matter field: text, a number, a flag, a date (a YAML timestamp) or a map of those. */
export type FrontMatterValue = string | number | boolean | Date | { readonly [key: string]: string | number };

/** A page's front matter split from its body: its raw text, its flat `key: value` fields, and the rest. */
export interface ParsedPage {
    readonly frontMatter: string;
    readonly fields: ReadonlyMap<string, string>;
    readonly body: string;
}

/** Inline code, with a double backtick when the text holds one. */
export function codeSpan(text: string): string {
    const trimmed = text.replace(/\s+/g, ' ').trim();
    if (trimmed === '') return '';

    return trimmed.includes('`') ? `\`\` ${trimmed} \`\`` : `\`${trimmed}\``;
}

/** A fenced code block. */
export function fence(language: string, lines: readonly string[]): string {
    return [`\`\`\`${language}`, ...lines, '```'].join('\n');
}

/** Text made safe inside HTML. */
export function escapeHtml(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function formatValue(value: string | number | boolean | Date): string {
    if (value instanceof Date) return value.toISOString();
    return typeof value === 'string' ? JSON.stringify(value) : String(value);
}

/** Front matter between `---` lines; fields left undefined are left out. */
export function formatFrontMatter(fields: Readonly<Record<string, FrontMatterValue | undefined>>): string {
    const lines = ['---'];
    for (const [key, value] of Object.entries(fields)) {
        if (value === undefined) continue;

        if (typeof value === 'object' && !(value instanceof Date)) {
            lines.push(`${key}:`, ...Object.entries(value).map(([inner, item]) => `  ${inner}: ${formatValue(item)}`));
        } else {
            lines.push(`${key}: ${formatValue(value)}`);
        }
    }

    lines.push('---', '');
    return lines.join('\n');
}

/** Splits a page into its front matter and body, reading the front matter's flat fields. */
export function parsePage(source: string): ParsedPage {
    const text = source.replace(/\r\n/g, '\n');
    const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
    if (!match) return { frontMatter: '', fields: new Map(), body: text };

    const frontMatter = match[1] ?? '';
    const fields = new Map<string, string>();
    for (const line of frontMatter.split('\n')) {
        const [, key, value = ''] = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line) ?? [];
        if (key && value.trim() !== '') fields.set(key, unquote(value.trim()));
    }

    return { frontMatter, fields, body: text.slice(match[0].length) };
}

function unquote(value: string): string {
    // YAML's double quotes escape as JSON's do; a value JSON can't read (`"X" # note`) stays as written.
    if (value.startsWith('"')) {
        try {
            return String(JSON.parse(value));
        } catch {
            return value;
        }
    }

    return value.startsWith("'") && value.endsWith("'") ? value.slice(1, -1).replace(/''/g, "'") : value;
}

/** A field of a page file's front matter, or undefined when the file or the field isn't there. */
export function readPageField(file: string, name: string): string | undefined {
    return existsSync(file) ? parsePage(readFileSync(file, 'utf8')).fields.get(name) : undefined;
}

/** Markdown as plain text: links, code, emphasis and HTML reduced to their words. */
export function plainText(markdown: string): string {
    return (
        markdown
            .replace(/<!--[\s\S]*?-->/g, '')
            // HTML, but not an escaped "\<": EnumFlags\<Feature\> keeps its argument.
            .replace(/(?<!\\)<[^>]+>/g, '')
            .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
            .replace(/`+([^`]*)`+/g, '$1')
            // Emphasis, but not an escaped marker: BLU\_DEFINE\_LOGGER keeps its underscores.
            .replace(/(?<!\\)(\*\*|__|\*|_)(\S[^*_]*?)(?<!\\)\1/g, '$2')
            .replace(/\\([\\`*_[\]<>|])/g, '$1')
            .replace(/\s+/g, ' ')
            .trim()
    );
}

/**
 * A page's summary: the first sentence of its first paragraph (headings, code, lists, tables, HTML and asides
 * skipped), as plain text.
 */
export function firstSentence(markdown: string): string {
    const paragraphs = markdown.replace(/\r\n/g, '\n').split(/\n\s*\n/);
    const isProse = (paragraph: string): boolean => !/^\s*(#|```|~~~|<|[-*+] |\d+\. |\||:::|>)/.test(paragraph);
    const paragraph = paragraphs.find((item) => item.trim() !== '' && isProse(item));
    if (!paragraph) return '';

    const text = plainText(paragraph);
    const end = /[.!?](?=\s+[A-Z(`"])/.exec(text);
    return end ? text.slice(0, end.index + 1) : text;
}

/**
 * A link into the engine's code (a path from the engine's root, with an optional "#L12" anchor): a link to the source
 * browser when there is one, otherwise the path as code text, so nothing links to a page that isn't there.
 */
export function codeLink(label: string, repoPath: string, hash: string, sourceUrl: string): string {
    if (sourceUrl) return `[${label}](${sourceUrl}/${repoPath}${hash})`;

    const line = /^#L(\d+)/.exec(hash)?.[1];
    const shown = line ? `${repoPath}:${line}` : repoPath;
    const plain = label.replace(/`/g, '').trim();
    return plain === '' || shown.endsWith(plain) ? `\`${shown}\`` : `${label} (\`${shown}\`)`;
}
