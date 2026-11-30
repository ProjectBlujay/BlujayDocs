// Fenced code blocks in a page's Markdown, read as CommonMark reads them, so the sync's line-by-line transforms leave
// code alone. A fence may follow an indent, a list marker or a blockquote's ">"; it closes only on a line of the same
// character, at least as many, and nothing else; a block left open runs to the end of the page.

/** A line that opens a fenced code block: what comes before the fence, the fence, and its info string. */
export interface FenceOpening {
    readonly prefix: string;
    readonly fence: string;
    readonly info: string;
}

/** What a line is to the code blocks around it. */
export type FenceRole = 'text' | 'opening' | 'code' | 'closing';

const openingLine = /^((?:\s*(?:>|[-*+]\s|\d{1,9}[.)]\s))*\s*)(`{3,}|~{3,})(.*)$/;
const closingLine = /^(?:\s*>)*\s*(`{3,}|~{3,})\s*$/;

/** The fence a line opens, or undefined if it opens none. */
export function fenceOpeningOf(line: string): FenceOpening | undefined {
    const [, prefix = '', fence = '', info = ''] = openingLine.exec(line) ?? [];
    // A backtick fence's info string can't hold a backtick: such a line is inline code.
    if (!fence || (fence.startsWith('`') && info.includes('`'))) return undefined;

    return { prefix, fence, info };
}

function closes(line: string, fence: string): boolean {
    const [, closing = ''] = closingLine.exec(line) ?? [];
    return closing.startsWith(fence.charAt(0)) && closing.length >= fence.length;
}

/** Each line's role: plain text, a fence that opens or closes a block, or code inside one. */
export function fenceRoles(lines: readonly string[]): FenceRole[] {
    let open: string | undefined;
    return lines.map((line) => {
        if (open !== undefined) {
            if (!closes(line, open)) return 'code';

            open = undefined;
            return 'closing';
        }

        open = fenceOpeningOf(line)?.fence;
        return open === undefined ? 'text' : 'opening';
    });
}
