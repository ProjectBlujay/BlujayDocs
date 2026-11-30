// What each module does, in a sentence, for the modules the engine's docs have no page of their own for: their
// generated pages can only say "The API of the X module", or quote the first namespace comment the reference finds.
// Hand-written from the engine's ai/CAPABILITY-MAP.md ("Owns") and ai/reference/; keep each to what those say, and
// drop a module's line once its docs page exists, since that page's own summary then shows.

export const moduleSummaries: Readonly<Record<string, string>> = {
    'system-info': 'CPU use per core, memory and the running processes, on Windows, macOS and Linux.',
    terminal:
        'Text-mode UIs: a terminal session, key and mouse input, a canvas that redraws only what changed, ' +
        'boxes, meters, graphs and buttons.',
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
    rhi:
        'One GPU interface over D3D12, Vulkan and Metal: the device, frames, resources, bindless, pipelines, ' +
        'transfers, queries and swapchains.',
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
