// The one place a script ends its run: it prints the summary and the warnings its work returned, or the error, and
// sets the exit code. Nothing below a script's top level prints or exits.
import type { Result } from './result.ts';

/** What a script's work reports when it succeeds. */
export interface RunReport {
    readonly summary: readonly string[];
    readonly warnings: readonly string[];
}

/** Prints a run's report or its error, and fails the process on an error. */
export function finishRun(result: Result<RunReport>): void {
    if (!result.ok) {
        console.error(result.error);
        process.exitCode = 1;
        return;
    }

    for (const line of result.value.summary) console.log(line);
    for (const warning of result.value.warnings) console.warn(`Warning: ${warning}`);
}
