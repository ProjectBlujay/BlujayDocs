// The engine's modules grouped by domain, as the sidebar and the home page show them: each module's id (its address,
// which never changes), its title and its Doxygen group. A module missing from this table goes under "Other", and the
// scripts warn, so a new module is never silently lost.

/** A module in the table, with its submodules. */
export interface ModuleEntry {
    /** Doxygen's group for the module's public headers, without "Module_" (the engine's docs/doxygen/ModuleGroups.cmake). */
    readonly group: string;
    /** The module's id: its folder under modules/ and its address. */
    readonly id: string;
    readonly title: string;
    readonly submodules: readonly ModuleEntry[];
}

/** A domain and its modules, in the order the site shows them. */
export interface Domain {
    readonly name: string;
    readonly modules: readonly ModuleEntry[];
}

/** Where a module goes: its domain, and its parent when it's a submodule. */
export interface Placement {
    readonly domain: string;
    readonly entry: ModuleEntry;
    readonly parent: ModuleEntry | undefined;
}

/** The domain of modules the table doesn't name. */
export const otherDomain = 'Other';

function module(group: string, id: string, title: string, submodules: readonly ModuleEntry[] = []): ModuleEntry {
    return { group, id, title, submodules };
}

export const domains: readonly Domain[] = [
    {
        name: 'Core',
        modules: [
            module('Framework', 'framework', 'Framework'),
            module('Launch', 'launch', 'Launch'),
            module('Application', 'application', 'Application', [
                module('Application_Windowing', 'application-windowing', 'Windowing'),
            ]),
            module('NativeWindow', 'native-window', 'NativeWindow'),
            module('Runtime', 'runtime', 'Runtime'),
            module('Crash', 'crash', 'Crash'),
            module('SystemInfo', 'system-info', 'SystemInfo'),
            module('Terminal', 'terminal', 'Terminal'),
        ],
    },
    {
        name: 'Foundation',
        modules: [
            module('FileSystem', 'file-system', 'FileSystem', [
                module('FileSystem_Native', 'file-system-native', 'Native'),
            ]),
            module('Process', 'process', 'Process'),
            module('Json', 'json', 'Json'),
            module('Hash', 'hash', 'Hash'),
            module('Math', 'math', 'Math'),
            module('Random', 'random', 'Random'),
            module('Image', 'image', 'Image'),
            module('Tasks', 'tasks', 'Tasks'),
            module('Tick', 'tick', 'Tick'),
            module('Tags', 'tags', 'Tags', [module('Tags_Attributes', 'tags-attributes', 'Attributes')]),
            module('Reflection', 'reflection', 'Reflection'),
            module('Serialization', 'serialization', 'Serialization', [
                module('Serialization_Attributes', 'serialization-attributes', 'Attributes'),
            ]),
            module('Project', 'project', 'Project'),
            module('AssetHeader', 'asset-header', 'AssetHeader'),
            module('Assets', 'assets', 'Assets', [module('Assets_Attributes', 'assets-attributes', 'Attributes')]),
            module('Audio', 'audio', 'Audio', [module('Audio_Device', 'audio-device', 'Device')]),
        ],
    },
    {
        name: 'Graphics',
        modules: [
            module('RHI', 'rhi', 'RHI'),
            module('Renderer', 'renderer', 'Renderer', [
                module('Renderer_Raster', 'renderer-raster', 'Raster'),
                module('Renderer_Testing', 'renderer-testing', 'Testing'),
            ]),
        ],
    },
    {
        name: 'Game',
        modules: [
            module('World', 'world', 'World', [module('World_Attributes', 'world-attributes', 'Attributes')]),
            module('Gameplay', 'gameplay', 'Gameplay', [
                module('Gameplay_Attributes', 'gameplay-attributes', 'Attributes'),
            ]),
            module('Camera', 'camera', 'Camera', [
                module('Camera_World', 'camera-world', 'World'),
                module('Camera_Physics', 'camera-physics', 'Physics'),
            ]),
            module('Input', 'input', 'Input', [module('Input_Runtime', 'input-runtime', 'Runtime')]),
            module('Physics', 'physics', 'Physics', [module('Physics_World', 'physics-world', 'World')]),
        ],
    },
    {
        name: 'Tools UI',
        modules: [
            module('BluImGui', 'blu-imgui', 'BluImGui', [
                module('BluImGui_Attributes', 'blu-imgui-attributes', 'Attributes'),
                module('BluImGui_Reflection', 'blu-imgui-reflection', 'Reflection'),
                module('BluImGui_Runtime', 'blu-imgui-runtime', 'Runtime'),
            ]),
            module('Editor_UI', 'editor-ui', 'Editor UI'),
        ],
    },
    {
        name: 'Build tools',
        modules: [
            module('Tools_ShaderTool', 'shader-tool', 'ShaderTool'),
            module('Tools_Reflection', 'reflection-tool', 'Reflection tool'),
            module('Tools_ToolSupport', 'tool-support', 'ToolSupport'),
        ],
    },
];

function placements(): Placement[] {
    return domains.flatMap((domain) =>
        domain.modules.flatMap((entry) => [
            { domain: domain.name, entry, parent: undefined },
            ...entry.submodules.map((submodule) => ({ domain: domain.name, entry: submodule, parent: entry })),
        ]),
    );
}

/** Where the table puts a module, found by its id. */
export function placementOfId(id: string): Placement | undefined {
    return placements().find((placement) => placement.entry.id === id);
}

/** Where the table puts a Doxygen group's module. */
export function placementOfGroup(group: string): Placement | undefined {
    return placements().find((placement) => placement.entry.group === group);
}

/** The id of a group the table doesn't name: its words in kebab case ("SystemInfo" gives "system-info"). */
export function fallbackModuleId(group: string): string {
    return group
        .replace(/^Tools_/, '')
        .replace(/_/g, '-')
        .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
        .toLowerCase();
}

/** The placement of a module, or one under "Other" for a module the table doesn't name. */
export function placeModule(id: string, title: string): Placement {
    return (
        placementOfId(id) ?? { domain: otherDomain, entry: { group: '', id, title, submodules: [] }, parent: undefined }
    );
}

/** A module's place in the table's order, for sorting; a module the table doesn't name comes last. */
export function tableOrder(id: string): number {
    const index = placements().findIndex((placement) => placement.entry.id === id);
    return index < 0 ? Number.MAX_SAFE_INTEGER : index;
}
