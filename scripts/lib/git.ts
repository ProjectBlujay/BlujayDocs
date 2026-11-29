// What the engine's git says about its files: when each last changed (a page's "Last updated") and which commit the
// site is built from (the footer). One `git log` reads every file's last change at once.
import { spawnSync } from 'node:child_process';
import { fail, ok, type Result } from './result.ts';

/** A commit: its full hash and when it was made. */
export interface Commit {
    readonly hash: string;
    readonly date: Date;
}

function git(repoRoot: string, args: readonly string[]): Result<string> {
    const run = spawnSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (run.error) return fail(`Couldn't run git (is it on PATH?): ${run.error.message}`);
    if (run.status !== 0) return fail(`git ${args[0] ?? ''} failed in ${repoRoot}: ${run.stderr.trim()}`);

    return ok(run.stdout);
}

/** When each file under the given folders (paths from the repository's root) last changed in a commit. */
export function lastChanges(repoRoot: string, folders: readonly string[]): Result<ReadonlyMap<string, Date>> {
    const log = git(repoRoot, ['log', '--format=@%cI', '--name-only', '--no-renames', '--', ...folders]);
    if (!log.ok) return log;

    // The log is newest first, so a file's first appearance is its last change.
    const changes = new Map<string, Date>();
    let date = new Date(0);
    for (const line of log.value.split('\n')) {
        if (line.startsWith('@')) date = new Date(line.slice(1));
        else if (line !== '' && !changes.has(line)) changes.set(line, date);
    }

    return ok(changes);
}

/** The commit a repository's work tree is on. */
export function headCommit(repoRoot: string): Result<Commit> {
    const log = git(repoRoot, ['log', '-1', '--format=%H %cI']);
    if (!log.ok) return log;

    const [hash = '', date = ''] = log.value.trim().split(' ');
    return ok({ hash, date: new Date(date) });
}
