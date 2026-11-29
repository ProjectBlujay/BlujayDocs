// Doxygen's XML as a plain tree: each element's tag, attributes and children in document order, which the
// descriptions need (their text and markup interleave).
import { existsSync, readFileSync } from 'node:fs';
import { XMLParser } from 'fast-xml-parser';
import { fail, ok, type Result } from './result.ts';

/** An element (or a text node, tag "#text") with its attributes and children in document order. */
export interface XmlNode {
    readonly tag: string;
    readonly attributes: Readonly<Record<string, string>>;
    readonly children: readonly XmlNode[];
    readonly text: string;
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
        if ('#text' in entry) return { tag: '#text', attributes: {}, children: [], text: String(entry['#text']) };

        const tag = Object.keys(entry).find((key) => key !== ':@') ?? '';
        const attributes = (entry[':@'] ?? {}) as Record<string, string>;
        return { tag, attributes, children: convert((entry[tag] ?? []) as RawEntry[]), text: '' };
    });
}

/** An XML document's top-level nodes. */
export function parseXml(text: string): XmlNode[] {
    return convert(parser.parse(text) as RawEntry[]);
}

/** An XML file's top-level nodes, or an error if it isn't there. */
export function readXml(file: string): Result<XmlNode[]> {
    if (!existsSync(file)) return fail(`No such XML file: ${file}`);
    return ok(parseXml(readFileSync(file, 'utf8')));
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
