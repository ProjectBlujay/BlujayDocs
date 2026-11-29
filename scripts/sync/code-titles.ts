// File tabs for code blocks: an engine page's example often opens with a comment that names its file
// (`// Inventory/InventoryLog.h: the module's one public logger.`). The sync gives such a block a title, which
// Expressive Code draws as a tab, and keeps the rest of the comment as the code's first line. Only a plain path counts:
// one word with a slash or a file extension, then a colon. The engine's Markdown is never changed.

/** A comment line that names a file: the file, and what the comment says after it. */
export interface FileTitle {
    readonly file: string;
    readonly rest: string;
}

const commentNamingAFile = /^(\s*)(\/\/\/?|#)\s+([^\s:]+):(?:\s+(.*))?$/;
const fenceOpening = /^(\s*)(`{3,}|~{3,})(.*)$/;

function isPath(word: string): boolean {
    return word.includes('/') || /\.[A-Za-z][A-Za-z0-9]*$/.test(word);
}

/** The file a code block's first line names, or undefined if the line is any other code or comment. */
export function fileTitleOf(line: string): FileTitle | undefined {
    const [, , , word = '', rest = ''] = commentNamingAFile.exec(line) ?? [];
    if (!word || !isPath(word)) return undefined;

    return { file: word, rest: rest.trim() };
}

/** The first line a block keeps once its file is in the tab: the comment's rest, starting with a capital, or none. */
function keptLine(line: string, title: FileTitle): string | undefined {
    const [, indent = '', marker = '//'] = commentNamingAFile.exec(line) ?? [];
    if (!title.rest) return undefined;

    return `${indent}${marker} ${title.rest.charAt(0).toUpperCase()}${title.rest.slice(1)}`;
}

/** A page's body with each code block that opens on a file-naming comment titled by that file. */
export function withFileTitles(body: string): string {
    const lines = body.split('\n');
    const out: string[] = [];
    let closing: string | undefined;

    for (let index = 0; index < lines.length; index++) {
        const line = lines[index] ?? '';
        if (closing !== undefined) {
            // A closing fence is the opening's characters alone, at least as many: "```cpp" inside a block is content.
            const trimmed = line.trim();
            if (trimmed.startsWith(closing) && /^(`+|~+)$/.test(trimmed)) closing = undefined;
            out.push(line);
            continue;
        }

        const [, indent = '', fence = '', info = ''] = fenceOpening.exec(line) ?? [];
        if (!fence) {
            out.push(line);
            continue;
        }

        closing = fence;
        const next = lines[index + 1] ?? '';
        const title = /\btitle=/.test(info) ? undefined : fileTitleOf(next);
        if (!title) {
            out.push(line);
            continue;
        }

        out.push(`${indent}${fence}${info.trimEnd()} title=${JSON.stringify(title.file)}`);
        const kept = keptLine(next, title);
        if (kept !== undefined) out.push(kept);
        index++;
    }

    return out.join('\n');
}
