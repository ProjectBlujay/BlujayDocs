// File tabs for code blocks: an engine page's example often opens with a comment that names its file
// (`// Inventory/InventoryLog.h: the module's one public logger.`). The sync gives such a block a title, which
// Expressive Code draws as a tab, and keeps the rest of the comment as the code's first line. Only a plain path
// counts: one word of path characters with a slash or a lowercase extension, then a colon. The engine's Markdown stays.
import { fenceOpeningOf, fenceRoles } from '../lib/fences.ts';

/** A comment line that names a file: the file, and what the comment says after it. */
export interface FileTitle {
    readonly file: string;
    readonly rest: string;
}

// Path characters only, so the title written into the fence's info string never holds a backtick or a quote.
const commentNamingAFile = /^(\s*)(\/\/\/?|#)\s+([\w./-]+):(?:\s+(.*))?$/;

function isPath(word: string): boolean {
    return word.includes('/') || /\.[a-z][a-z0-9]*$/.test(word);
}

/** The file a code block's first line names, or undefined if the line is any other code or comment. */
export function fileTitleOf(line: string): FileTitle | undefined {
    const [, , , word = '', rest = ''] = commentNamingAFile.exec(line) ?? [];
    if (!word || !isPath(word)) return undefined;

    return { file: word, rest: rest.trim() };
}

/**
 * The first line a block keeps once its file is in the tab: the comment's rest, or none. A rest that opens on a plain
 * word starts with a capital; one that opens on code (`m_Count is ...`) is kept as it is.
 */
function keptLine(line: string, title: FileTitle): string | undefined {
    const [, indent = '', marker = '//'] = commentNamingAFile.exec(line) ?? [];
    if (!title.rest) return undefined;

    const rest = /^[a-z]+ /.test(title.rest)
        ? `${title.rest.charAt(0).toUpperCase()}${title.rest.slice(1)}`
        : title.rest;
    return `${indent}${marker} ${rest}`;
}

/** A page's body with each code block that opens on a file-naming comment titled by that file. */
export function withFileTitles(body: string): string {
    const lines = body.split('\n');
    const roles = fenceRoles(lines);
    const out: string[] = [];

    for (let index = 0; index < lines.length; index++) {
        const line = lines[index] ?? '';
        const opening = roles[index] === 'opening' ? fenceOpeningOf(line) : undefined;
        const next = lines[index + 1] ?? '';
        const title = opening && !/\btitle=/.test(opening.info) ? fileTitleOf(next) : undefined;
        if (!opening || !title) {
            out.push(line);
            continue;
        }

        out.push(`${opening.prefix}${opening.fence}${opening.info.trimEnd()} title=${JSON.stringify(title.file)}`);
        const kept = keptLine(next, title);
        if (kept !== undefined) out.push(kept);
        index++;
    }

    return out.join('\n');
}
