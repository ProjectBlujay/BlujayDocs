// The log on the landing pages' Editor dock: lines of one real start of the Editor on Windows, on 2026-12-31, as its Log
// pane showed them. The line that names the settings folder is left out, since that names the user, and so is the
// assets' scan, whose line the pane cut short.

/** A line of the Editor's log: when, by which logger, its text, and the details under it. */
export interface LogEntry {
    readonly time: string;
    readonly logger: string;
    readonly text: string;
    readonly details?: readonly (readonly [string, string])[];
}

/** The levels a line can have, in the order of the pane's buttons, and what each button says. */
export const logLevels = [
    { id: 'trace', label: 'Trace' },
    { id: 'info', label: 'Info' },
    { id: 'warning', label: 'Warnings' },
    { id: 'error', label: 'Errors' },
    { id: 'fatal', label: 'Fatal errors' },
] as const;

/** The lines, all of them at the Info level. */
export const editorLog: readonly LogEntry[] = [
    { time: '11:46:47.604', logger: 'Runtime', text: 'Starting Blujay Editor' },
    { time: '11:46:47.889', logger: 'Tasks', text: "Made task pool 'Main' with 8 workers" },
    { time: '11:46:47.891', logger: 'Assets', text: "Started loader 'Main'" },
    {
        time: '11:46:47.896',
        logger: 'Application::Window',
        text: 'Started Win32',
        details: [['DPI awareness', 'per-monitor v2']],
    },
    {
        time: '11:46:48.366',
        logger: 'RHI',
        text: "Made device 'Editor' on D3D12",
        details: [
            ['Adapter', 'NVIDIA GeForce RTX 4060 Ti'],
            ['Validation', 'on'],
            ['Frames in flight', '2'],
            ['Upload memory', '4096 KB per frame slot'],
            ['GPU timestamps', 'on'],
            ['Ray queries', 'on'],
            ['Wave operations', 'compute and fragment'],
        ],
    },
    {
        time: '11:46:48.376',
        logger: 'Application::Window',
        text: "Made window 'Blujay Editor'",
        details: [
            ['Size', '1280 x 720'],
            ['Scale', '100%'],
        ],
    },
    {
        time: '11:46:48.386',
        logger: 'RHI',
        text: "Made swapchain 'Editor window'",
        details: [['Present', 'Immediate']],
    },
    {
        time: '11:46:48.748',
        logger: 'Renderer',
        text: "Made renderer 'Editor'",
        details: [
            ['Output', 'Bgra8UnormSrgb'],
            ['Pass timers', 'on'],
        ],
    },
    {
        time: '11:46:50.235',
        logger: 'Renderer',
        text: "Loaded scene renderer 'Raster'",
        details: [
            ['Pass budget rows', '23'],
            ['Frame targets', '12 ms at 3840 x 2160, 6 ms at 2560 x 1440'],
        ],
    },
    {
        time: '11:46:50.238',
        logger: 'Renderer',
        text: "Made the GPU scene of scene 'Editor'",
        details: [
            ['Meshes', '2'],
            ['Vertices', '28 in 1344 bytes'],
        ],
    },
    {
        time: '11:46:50.409',
        logger: 'BluImGui',
        text: "Made host 'Editor UI'",
        details: [
            ['Dear ImGui', '1.92.9b, docking'],
            ['Icons', '31'],
        ],
    },
    { time: '11:46:50.420', logger: 'EditorUI', text: 'Opened desktop from the saved layout, 5181 bytes' },
    { time: '11:46:50.432', logger: 'Tick', text: "Started 'Editor' with 10 functions" },
    { time: '11:46:50.432', logger: 'Runtime', text: 'Ready in 2829 ms' },
];
