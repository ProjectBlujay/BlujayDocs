// What the engine does today, by area, for the home and Features pages: an area is something a person making a game
// would look for, never one module, so the pages keep their size as modules are added. Hand-written from the engine's
// README ("What's built") and its docs/roadmap.md; keep each to what those say, and move a line from `next` to `text`
// once it's built. Each links the docs of the few modules to start with, by id, and the docs list every module.

/** One area of the engine. */
export interface Area {
    readonly title: string;
    /** Its picture in src/assets/icons/, one of the engine's own icons. */
    readonly icon: string;
    /** What it does today. */
    readonly text: string;
    /** What's still to come, or nothing when the engine's files name nothing. */
    readonly next?: string;
    /** The docs to start with: a label, and the module's id in scripts/lib/domains.ts. */
    readonly links: readonly { readonly label: string; readonly module: string }[];
    /** A picture for the Features page, by its name in src/assets/demos/: its panel is then two wide. */
    readonly picture?: string;
    /** Whether the home page shows it too. */
    readonly home?: boolean;
}

export const areas: readonly Area[] = [
    {
        title: 'Rendering',
        icon: 'sun',
        picture: 'Walkabout',
        text:
            'A deferred raster renderer on a render graph: physically based materials under one sun, with four shadow ' +
            'cascades and contact shadows, the sky’s ambient light, and automatic exposure.',
        next: 'Forward+, indirect light and baked light',
        links: [
            { label: 'Renderer', module: 'renderer' },
            { label: 'Raster renderer', module: 'renderer-raster' },
        ],
        home: true,
    },
    {
        title: 'Graphics APIs',
        icon: 'shaders',
        text:
            'One bindless interface to the GPU over D3D12, Vulkan and Metal, with shaders written once in Slang and ' +
            'compiled when the engine is built.',
        next: 'Vulkan on macOS',
        links: [
            { label: 'RHI', module: 'rhi' },
            { label: 'ShaderTool', module: 'shader-tool' },
        ],
        home: true,
    },
    {
        title: 'Editor and tools',
        icon: 'sub',
        picture: 'Editor',
        text:
            'Dockable panes, menus, toolbars, key chords and a command palette, over the scene the renderer draws. A ' +
            'tool or a debug overlay gets the same look.',
        next: 'the viewport pane, a stats panel and detached windows',
        links: [
            { label: 'BluImGui', module: 'blu-imgui' },
            { label: 'Editor UI', module: 'editor-ui' },
        ],
        home: true,
    },
    {
        title: 'Worlds and actors',
        icon: 'prefab',
        text:
            'Entities, the components on them, and actors with code of their own, attached to each other, in levels ' +
            'to show and hide, on a fixed step that can pause.',
        next: 'levels saved as files, drawing a world, and Play in the Editor',
        links: [
            { label: 'World', module: 'world' },
            { label: 'Tick', module: 'tick' },
        ],
        home: true,
    },
    {
        title: 'Physics',
        icon: 'magnet',
        text:
            'Rigid bodies on Jolt Physics, with collision channels, materials, ray casts, sweeps, triggers, contact ' +
            'events and the moves a character is made of.',
        next: 'the character itself',
        links: [
            { label: 'Physics', module: 'physics' },
            { label: 'Physics in a world', module: 'physics-world' },
        ],
        home: true,
    },
    {
        title: 'Gameplay',
        icon: 'player',
        text:
            'Health, tags, teams and what a thing carries, changes that settle together so nobody wins by coming ' +
            'first, and every number able to say what it’s made of.',
        next: 'commands, abilities, effects and damage',
        links: [
            { label: 'Gameplay', module: 'gameplay' },
            { label: 'Tags', module: 'tags' },
        ],
    },
    {
        title: 'Camera',
        icon: 'cam',
        text:
            'Smooth moves from one camera to another, an arm that keeps a camera out of walls, and shakes, from code or a ' +
            'file, that each player can turn down.',
        next: 'a shake started at a place in a world',
        links: [
            { label: 'Camera', module: 'camera' },
            { label: 'Cameras in a world', module: 'camera-world' },
        ],
    },
    {
        title: 'Input',
        icon: 'aim',
        text:
            'Actions rather than keys: contexts that bind keys and buttons to them, triggers and modifiers, and each ' +
            'player’s own keys.',
        next: 'reading gamepads from the system',
        links: [
            { label: 'Input', module: 'input' },
            { label: 'Input in a program', module: 'input-runtime' },
        ],
    },
    {
        title: 'Audio',
        icon: 'audio',
        text:
            'Voices with volume, pitch, pan and filters, mixed through a tree of buses and started to the sample, on ' +
            'Windows and macOS.',
        next: 'sound files and events, positioned sounds, and output on Linux',
        links: [
            { label: 'Audio', module: 'audio' },
            { label: 'Audio device', module: 'audio-device' },
        ],
    },
    {
        title: 'Assets and saving',
        icon: 'open',
        text:
            'A project’s assets, found without loading them, then loaded in the background with all they refer to. ' +
            'A save changes only what differs in a file you edited by hand.',
        next: 'glTF import and the content browser',
        links: [
            { label: 'Assets', module: 'assets' },
            { label: 'Serialization', module: 'serialization' },
            { label: 'Project', module: 'project' },
        ],
    },
    {
        title: 'Reflection',
        icon: 'code',
        text:
            'Markup in a header makes its classes, fields, enums and functions known at run time, so saves and ' +
            'editing panes need no code in the type.',
        links: [
            { label: 'Reflection', module: 'reflection' },
            { label: 'Reflection tool', module: 'reflection-tool' },
        ],
        home: true,
    },
    {
        title: 'Programs and windows',
        icon: 'win',
        text:
            'Runtime owns a program’s loop and makes its window, device and renderer. Or keep the loop yourself and ' +
            'use the windows, input events and clipboard directly.',
        next: 'stacks and minidumps in crash reports, and crash reports on macOS and Linux',
        links: [
            { label: 'Runtime', module: 'runtime' },
            { label: 'Application', module: 'application' },
            { label: 'Crash', module: 'crash' },
        ],
    },
    {
        title: 'Foundations',
        icon: 'layers',
        text:
            'Logging, results in place of exceptions, math, JSON, and loops split over worker threads ' +
            'with the same result on any number of cores.',
        links: [
            { label: 'Framework', module: 'framework' },
            { label: 'Math', module: 'math' },
            { label: 'Tasks', module: 'tasks' },
        ],
    },
];
