// Retakes the pictures of the demos that draw something, from the engine's own build: each demo runs, its own window is
// copied (scripts/capture-window.ps1, never the desktop) and saved without loss as WebP into src/assets/demos/, where
// the Demos and home pages pick it up and the build makes the smaller copies the pages load. Windows only, with the engine built (build/windows-debug by default). The demos
// open their windows on screen while it runs, and those on the GPU share it with the engine's GPU tests: run it when
// none are running.
//
//     node scripts/capture-demos.ts [name ...]     all of them, or the ones named
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { fail, ok, type Result } from './lib/result.ts';
import { finishRun, type RunReport } from './lib/run.ts';
import { readSettings } from './lib/settings.ts';

/** A demo to picture: its name in Demos/, its program, and how to run and frame it. */
interface Capture {
    readonly name: string;
    readonly program: string;
    /** How long it runs before the picture, in milliseconds. */
    readonly waitMs: number;
    /** For a console program, the title of the Windows Terminal window it runs in. */
    readonly terminal?: string;
    /** The program's arguments. */
    readonly args?: string;
    /** The size to give its window before the picture, in pixels: "width,height". A terminal always gets one. */
    readonly frame?: string;
    /** The part of the picture to keep, in pixels, or all of it. */
    readonly keep?: { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
}

// A large window's frame in pixels: a 16:9 view and its title bar.
const largeFrame = '1920,1127';
// The programs whose windows show something, the Editor among them; the Application demos open empty windows.
const captures: readonly Capture[] = [
    // Kept to above the log's line that names the settings folder, which is in the user's own. Look before committing it.
    {
        name: 'Editor',
        program: 'Editor.exe',
        waitMs: 9000,
        frame: largeFrame,
        keep: { left: 0, top: 0, width: 1918, height: 984 },
    },
    // Twelve seconds into its route it looks across the arena.
    { name: 'Walkabout', program: 'Walkabout.exe', waitMs: 12000, args: '--route', frame: largeFrame },
    { name: 'Triangle', program: 'Triangle.exe', waitMs: 2500 },
    { name: 'DebugOverlay', program: 'BluImGuiDebugOverlay.exe', waitMs: 3000 },
    // Tall and narrow, so its CPU panel, two fifths of the height, comes out about 16:9 and its text stays readable at
    // a panel's size. Four minutes fill the CPU graph: a sample a second, two to a column. Only its header and CPU
    // panel are kept: its process list shows what the machine is running.
    {
        name: 'SystemMonitor',
        program: 'SystemMonitor.exe',
        waitMs: 240000,
        terminal: 'BlujaySystemMonitor',
        frame: '1013,1400',
        keep: { left: 0, top: 0, width: 987, height: 555 },
    },
];
const widest = 1920;

async function captureDemos(
    engineRoot: string,
    siteRoot: string,
    names: readonly string[],
): Promise<Result<RunReport>> {
    if (process.platform !== 'win32') return fail('The demos are captured on Windows, where the engine builds them.');

    const unknown = names.filter((name) => !captures.some((capture) => capture.name === name));
    if (unknown.length > 0) return fail(`No capture is named ${unknown.join(', ')}.`);

    const bin = path.join(engineRoot, 'build', process.env.BLUJAY_PRESET ?? 'windows-debug', 'bin');
    const output = path.join(siteRoot, 'src', 'assets', 'demos');
    const scratch = mkdtempSync(path.join(tmpdir(), 'blujay-captures-'));
    mkdirSync(output, { recursive: true });
    const summary: string[] = [];
    const warnings: string[] = [];
    try {
        for (const capture of captures.filter((each) => names.length === 0 || names.includes(each.name))) {
            const program = path.join(bin, capture.program);
            if (!existsSync(program)) {
                warnings.push(`${capture.name}: no ${program}; build the engine's demos first.`);
                continue;
            }

            const png = path.join(scratch, `${capture.name}.png`);
            const run = spawnSync(
                'powershell.exe',
                [
                    '-NoProfile',
                    '-ExecutionPolicy',
                    'Bypass',
                    '-File',
                    path.join(siteRoot, 'scripts', 'capture-window.ps1'),
                    '-Program',
                    program,
                    '-Output',
                    png,
                    '-WaitMs',
                    String(capture.waitMs),
                    ...(capture.terminal ? ['-Terminal', capture.terminal] : []),
                    ...(capture.terminal || capture.frame ? ['-Frame', capture.frame ?? largeFrame] : []),
                    ...(capture.args ? [`-Arguments:${capture.args}`] : []),
                ],
                { encoding: 'utf8' },
            );
            if (run.status !== 0 || !existsSync(png)) {
                warnings.push(`${capture.name}: not captured. ${(run.stderr || run.stdout).trim()}`);
                continue;
            }

            const file = path.join(output, `${capture.name}.webp`);
            const picture = capture.keep ? sharp(png).extract(capture.keep) : sharp(png);
            await picture.resize({ width: widest, withoutEnlargement: true }).webp({ lossless: true }).toFile(file);
            summary.push(path.relative(siteRoot, file));
        }
    } finally {
        rmSync(scratch, { recursive: true, force: true });
    }

    return ok({ summary, warnings });
}

const settings = readSettings();
finishRun(await captureDemos(settings.engineRoot, settings.siteRoot, process.argv.slice(2)));
