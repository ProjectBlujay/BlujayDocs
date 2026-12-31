// The platforms and graphics APIs, as the engine's status file states them: what runs where today, and what was built
// and run once but waits for a confirming run. Hand-written, since the status file is prose; keep each cell to what it
// says, and update it when a platform check passes.

/** How far a piece has come on a platform. */
export type Support = 'runs' | 'pending' | 'planned' | 'none';

/** A row of the matrix: one piece of the engine on each platform. */
export interface PlatformRow {
    readonly piece: string;
    readonly cells: Readonly<Record<Platform, { readonly support: Support; readonly text: string }>>;
}

export type Platform = 'windows' | 'macos' | 'linux';

export const platforms: readonly { readonly id: Platform; readonly name: string }[] = [
    { id: 'windows', name: 'Windows' },
    { id: 'macos', name: 'macOS' },
    { id: 'linux', name: 'Linux' },
];

export const platformRows: readonly PlatformRow[] = [
    {
        piece: 'Windows and input',
        cells: {
            windows: { support: 'runs', text: 'Win32' },
            macos: { support: 'runs', text: 'AppKit' },
            linux: { support: 'runs', text: 'X11; Wayland planned' },
        },
    },
    {
        piece: 'Graphics API',
        cells: {
            windows: { support: 'runs', text: 'D3D12 by default, Vulkan beside it' },
            macos: { support: 'runs', text: 'Metal; Vulkan planned beside it' },
            linux: { support: 'runs', text: 'Vulkan' },
        },
    },
    {
        piece: 'The Editor',
        cells: {
            windows: {
                support: 'pending',
                text: 'On D3D12 or Vulkan; its tests pass, and a run checked by hand is still to come',
            },
            macos: { support: 'pending', text: 'On Metal; its tests pass, and a run checked by hand is still to come' },
            linux: { support: 'pending', text: 'Has run on X11 under WSLg; a real Linux desktop is still to come' },
        },
    },
];

/** A support level's label, for a legend and for screen readers. */
export function supportLabel(support: Support): string {
    return { runs: 'Runs', pending: 'Confirming run pending', planned: 'Planned', none: 'Not available' }[support];
}
