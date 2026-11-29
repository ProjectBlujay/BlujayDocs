// Doxygen's XML as a plain tree: each element's tag, attributes and children in document order, which the
// descriptions need (their text and markup interleave).
import { readFileSync } from 'node:fs';
import { XMLParser } from 'fast-xml-parser';

export interface XmlNode {
    tag: string;
    attrs: Record<string, string>;
    children: XmlNode[];
    text: string;
}

const parser = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: '',
    trimValues: false,
    parseTagValue: false,
    parseAttributeValue: false,
    htmlEntities: true,
});

type RawEntry = Record<string, unknown>;

function convert(entries: RawEntry[]): XmlNode[] {
    return entries.map((entry) => {
        if ('#text' in entry) return { tag: '#text', attrs: {}, children: [], text: String(entry['#text']) };
        const tag = Object.keys(entry).find((key) => key !== ':@') ?? '';
        const attrs = (entry[':@'] ?? {}) as Record<string, string>;
        return { tag, attrs, children: convert((entry[tag] ?? []) as RawEntry[]), text: '' };
    });
}

export function readXml(file: string): XmlNode[] {
    return convert(parser.parse(readFileSync(file, 'utf8')) as RawEntry[]);
}

export function child(node: XmlNode | undefined, tag: string): XmlNode | undefined {
    return node?.children.find((item) => item.tag === tag);
}

export function childrenOf(node: XmlNode | undefined, tag: string): XmlNode[] {
    return node?.children.filter((item) => item.tag === tag) ?? [];
}

/** All the text inside a node, a <sp/> counting as a space (as in code listings). */
export function textOf(node: XmlNode | undefined): string {
    if (!node) return '';
    if (node.tag === '#text') return node.text;
    if (node.tag === 'sp') return ' ';
    return node.children.map(textOf).join('');
}
