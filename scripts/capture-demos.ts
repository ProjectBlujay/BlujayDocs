// Retakes the pictures of the demos that draw something, from the engine's own build: each demo runs, its own window is
// copied (scripts/capture-window.ps1, never the desktop) and saved small as WebP into src/assets/demos/, where the
// Demos and home pages pick it up. Windows only, with the engine built (build/windows-debug by default). The demos
// open their windows on screen while it runs, and those on the GPU share it with the engine's GPU tests: run it when
// none are running.
//
//     node scripts/capture-demos.ts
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
    /** The share of the picture's height kept, from the top, when the rest shouldn't be published. */
    readonly keepTop?: number;
}

// The demos whose windows show something; the Application demos open empty windows.
const captures: readonly Capture[] = [
    { name: 'Triangle', program: 'Triangle.exe', waitMs: 2500 },
    { name: 'DebugOverlay', program: 'BluImGuiDebugOverlay.exe', waitMs: 3000 },
    // Long enough for the CPU graph to fill in. Only the header and the CPU panel are kept: the rest lists the
    // processes of the machine it ran on, which a published picture shouldn't show.
    {
        name: 'SystemMonitor',
        program: 'SystemMonitor.exe',
        waitMs: 20000,
        terminal: 'BlujaySystemMonitor',
        keepTop: 0.44,
    },
];
const widest = 1280;

async function captureDemos(engineRoot: string, siteRoot: string): Promise<Result<RunReport>> {
    if (process.platform !== 'win32') return fail('The demos are captured on Windows, where the engine builds them.');

    const bin = path.join(engineRoot, 'build', process.env.BLUJAY_PRESET ?? 'windows-debug', 'bin');
    const output = path.join(siteRoot, 'src', 'assets', 'demos');
    const scratch = mkdtempSync(path.join(tmpdir(), 'blujay-captures-'));
    mkdirSync(output, { recursive: true });
    const summary: string[] = [];
    const warnings: string[] = [];
    try {
        for (const capture of captures) {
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
                    ...(capture.terminal ? ['-Terminal', capture.terminal, '-Size', '130,36'] : []),
                ],
                { encoding: 'utf8' },
            );
            if (run.status !== 0 || !existsSync(png)) {
                warnings.push(`${capture.name}: not captured. ${(run.stderr || run.stdout).trim()}`);
                continue;
            }

            const file = path.join(output, `${capture.name}.webp`);
            const { width = 0, height = 0 } = await sharp(png).metadata();
            const kept = Math.round(height * (capture.keepTop ?? 1));
            await sharp(png)
                .extract({ left: 0, top: 0, width, height: kept })
                .resize({ width: widest, withoutEnlargement: true })
                .webp({ quality: 86 })
                .toFile(file);
            summary.push(path.relative(siteRoot, file));
        }
    } finally {
        rmSync(scratch, { recursive: true, force: true });
    }

    return ok({ summary, warnings });
}

const settings = readSettings();
finishRun(await captureDemos(settings.engineRoot, settings.siteRoot));
