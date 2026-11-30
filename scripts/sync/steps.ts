// Step blocks for how-tos: a run of h2 sections numbered 1, 2, 3 in order ("## 1. Declare the logger") becomes a list
// of steps, each a numbered circle joined to the next by a line, its heading beside the circle and its content under
// it. The sync does it, so the engine's Markdown stays plain and reads the same on GitHub. A heading keeps its number
// in a span the site hides beside the circle, so its anchor ("#2-make-the-project") and "On this page" are unchanged.

/** An h2 heading numbered as a step: its line's index, its number and its title. */
interface NumberedHeading {
    readonly line: number;
    readonly number: number;
    readonly title: string;
}

const fenceLine = /^\s*(```|~~~)/;
const levelTwo = /^## (?!#)/;
const numberedLevelTwo = /^## (\d+)\.\s+(.+?)\s*$/;

/** The lines of each h2 heading outside code blocks, with its step number when it has one. */
function levelTwoHeadings(lines: readonly string[]): { line: number; numbered: NumberedHeading | undefined }[] {
    const headings: { line: number; numbered: NumberedHeading | undefined }[] = [];
    let inFence = false;
    lines.forEach((text, line) => {
        if (fenceLine.test(text)) inFence = !inFence;
        if (inFence || !levelTwo.test(text)) return;

        const [, number = '', title = ''] = numberedLevelTwo.exec(text) ?? [];
        headings.push({ line, numbered: number ? { line, number: Number(number), title } : undefined });
    });
    return headings;
}

/**
 * Each run of steps: h2 headings next to each other (no other h2 between) numbered 1, 2, 3 and on, two or more. A lone
 * "1." or numbers in another order are no run. Each run ends where the h2 after its last step starts, or at the end.
 */
export function stepRuns(lines: readonly string[]): { steps: NumberedHeading[]; end: number }[] {
    const headings = levelTwoHeadings(lines);
    const runs: { steps: NumberedHeading[]; end: number }[] = [];
    let index = 0;
    while (index < headings.length) {
        const steps: NumberedHeading[] = [];
        while (headings[index + steps.length]?.numbered?.number === steps.length + 1) {
            const step = headings[index + steps.length]?.numbered;
            if (step) steps.push(step);
        }

        if (steps.length >= 2) {
            runs.push({ steps, end: headings[index + steps.length]?.line ?? lines.length });
            index += steps.length;
        } else {
            index++;
        }
    }

    return runs;
}

/** A page's body with each run of numbered h2 sections made a list of steps. */
export function withSteps(body: string): string {
    const lines = body.split('\n');
    const runs = stepRuns(lines);
    if (runs.length === 0) return body;

    const starts = new Map(runs.flatMap((run) => run.steps.map((step, index) => [step.line, { run, index }] as const)));
    const ends = new Set(runs.map((run) => run.end));
    const out: string[] = [];
    lines.forEach((text, line) => {
        if (ends.has(line)) out.push('</li>', '</ol>', '');

        const start = starts.get(line);
        if (!start) {
            out.push(text);
            return;
        }

        const step = start.run.steps[start.index];
        if (start.index === 0) out.push('<ol class="steps">');
        else out.push('</li>');
        out.push('<li class="step">', '', `## <span class="step-number">${step?.number}.</span> ${step?.title}`);
    });

    if (ends.has(lines.length)) out.push('', '</li>', '</ol>');
    return out.join('\n');
}
