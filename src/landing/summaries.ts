// What each module does, in a sentence, for the modules the engine's docs have no page of their own for: their
// generated pages can only say "The API of the X module", or quote the first namespace comment the reference finds.
// Hand-written from the engine's docs/modules/README.md and ai/reference/; keep each to what those say, and
// drop a module's line once its docs page exists, since that page's own summary then shows.

export const moduleSummaries: Readonly<Record<string, string>> = {
    'system-info': 'CPU use per core, memory and the running processes, on Windows, macOS and Linux.',
    'application-windowing': 'The window system, windows, input and the clipboard, on Win32, AppKit and X11.',
    'native-window': 'The window types that windowing code hands to graphics code, header-only.',
    crash:
        'A text report for each crash of a program on Runtime, with what happened, where, and the last lines of its ' +
        'log, on Windows so far.',
    process: 'Other programs started with arguments, a folder and an environment, then ended or left to go on.',
    hash: 'Content hashes with BLAKE3, of bytes, of pieces or of a whole file.',
    random: 'Seeded random numbers, so gameplay or a tool can be replayed from its seed.',
    'tags-attributes':
        'The markup for tags in reflected types: the root a field’s tags sit under, and tag names checked when they ' +
        'compile.',
    serialization:
        'Reflected objects read from and written to JSON with no code in the type, and saves that keep the rest of a ' +
        'hand-edited file as it was.',
    'serialization-attributes': 'The markup that says how a field or a class is saved.',
    project:
        'A game’s project file, its folders and the mounts its content is reached through, and new projects that ' +
        'build and run as written.',
    'asset-header': 'The type, version and media an asset’s text names, read without knowing the type.',
    assets:
        'Every asset of a project, found by path and type without loading it, then loaded in the background with all ' +
        'it refers to.',
    'assets-attributes': 'The markup that makes a class an asset type, with its file extension.',
    audio: 'A mixer with voices, buses, pitch and filters, its sounds started to the sample.',
    'audio-device': 'The mixer played through the computer’s sound device, on Windows and macOS so far.',
    'world-attributes': 'The markup for components and actors, and the hooks the header tool finds in each class.',
    'camera-world': 'Cameras in a world, where a view looks through an entity.',
    'camera-physics': 'The walls a camera’s arm keeps out of, found in a world’s physics.',
    input:
        'Actions named by gameplay tags, the contexts that bind keys and buttons to them, triggers, modifiers, and a ' +
        'player’s own keys.',
    'input-runtime': 'A program’s input on Runtime, without what its UI took.',
    physics:
        'Rigid bodies on Jolt: shapes and meshes, collision channels, materials, queries, triggers, contacts and a ' +
        'character’s moves.',
    'physics-world': 'A world’s bodies, each made of its entity’s components.',
    'blu-imgui-attributes': 'The markup for editing reflected fields, and for classes that become panes and commands.',
    'blu-imgui-reflection': 'Panes and commands from reflected classes, and the details view of a reflected object.',
    'blu-imgui-runtime': 'A program’s UI on Runtime, with the engine’s fonts and icons loaded for it.',
    json:
        'JSON values, a parser that reports the line and column of an error, a writer, and typed reads of an ' +
        "object's members.",
    math:
        "Vectors, matrices, quaternions, transforms and camera matrices in the engine's one set of conventions, as " +
        'plain types laid out as the GPU reads them.',
    image: 'Image bytes in memory to pixels through stb_image, with limits on size and memory checked first.',
    tags:
        'Gameplay tags: names checked when they compile, native tags, one table of every tag, and matching with no ' +
        'lock through tag sets, counts and queries.',
    tick:
        'The tick manager: systems register functions to run every frame or every so often, in fixed groups of the ' +
        "frame, on the game's clock or the real one.",
    reflection:
        'Runtime type information from markup in the headers: descriptors, a registry, and reflected ' +
        'functions to call.',
    renderer:
        "The renderer's core: the scene's content and the GPU scene, the render graph, views and their " +
        'histories, frame stats, debug views and the output stage.',
    'renderer-raster':
        'The raster scene renderer: a deferred frame lit by the sun, shadowed by four cascades, and ' +
        "the sky's ambient light.",
    'renderer-testing':
        'Image-quality metrics and the benchmark protocol for scene renderers; never shipped in a game.',
    'editor-ui':
        "The Editor's shell: panes, tabs, commands, keys, the palette and the log console, drawn with " +
        "BluImGui's widgets.",
    'shader-tool': 'Shaders written once in Slang and compiled for each graphics API when the engine is built.',
    'reflection-tool':
        'The header tool: it reads the markup in the headers and generates the reflection code, as ' +
        "Unreal's UHT does.",
    'tool-support':
        "What every build tool repeats: diagnostics in both compilers' formats, argument files, " +
        'depfiles, stamps and the files they generate.',
};
