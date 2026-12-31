// The roadmap's steps as the landing pages show them: each step's words written here, short enough for a timeline, and
// its state read from the engine's roadmap page (docs/roadmap.md), the State column of its milestone table, when the
// site is synced. So a step's state follows the engine's docs, and only a new or changed step needs an edit here.
import { fenceRoles } from '../lib/fences.ts';

/** Where a step stands. */
export type StepState = 'done' | 'in-progress' | 'planned';

/** A step's words, which this file writes for the landing pages. */
export interface RoadmapWords {
    readonly title: string;
    readonly detail: string;
}

/** A step on the way to the first playable game, with its state. */
export interface RoadmapStep extends RoadmapWords {
    readonly state: StepState;
}

/** The engine's roadmap page, from its docs folder. */
export const roadmapPage = 'roadmap.md';

/** Each step's words, in the order of the roadmap page's milestone table: its step 1 first. */
export const roadmapWords: readonly RoadmapWords[] = [
    {
        title: 'The Editor draws the scene',
        detail: "The renderer's scene, render graph and raster renderer, drawn in the Editor.",
    },
    {
        title: 'A lit scene',
        detail:
            'One sun with its cascaded and contact shadows, the sky’s ambient light, a physically based material, ' +
            'automatic exposure and the tone curve.',
    },
    {
        title: 'Runtime',
        detail: 'The loop and the program’s lifecycle, so the Editor and a game start, tick and exit the same way.',
    },
    {
        title: 'Projects and assets',
        detail: 'The project file, typed assets as text, glTF import and a minimal content browser.',
    },
    {
        title: 'The world and Play in the Editor',
        detail: 'Entities and components, transforms and levels saved as text; the game played in a process of its own.',
    },
    {
        title: 'Input',
        detail: 'Input actions, triggers and their data, on the gameplay tags already built.',
    },
    {
        title: 'Physics',
        detail: 'Rigid bodies, shapes, queries and a character controller on Jolt, behind the engine’s interface.',
    },
    {
        title: 'A C++ game module',
        detail:
            'Attributes, abilities and effects, an inventory with pickups, target dummies, and a round with a score ' +
            'and a timer.',
    },
    {
        title: 'Audio',
        detail: 'Positioned sounds with volume, enough voices for rapid fire, and pitch variation.',
    },
    {
        title: 'Game UI',
        detail: 'A crosshair, health, armor and ammo, hit markers, the score and timer and a win screen, through BluImGui.',
    },
    {
        title: 'Packaging',
        detail: 'A build of the game that runs on another Windows machine without the Editor.',
    },
];

// The marks the engine's docs give a state, which win over the words after them ("🚧 Built, but not checked yet").
const markStates: Readonly<Record<string, StepState>> = { '✅': 'done', '🚧': 'in-progress', '📋': 'planned' };

/** A State cell's state by its mark ("✅ Built: ...", "🚧 The mixer is built"), or by its first word without one. */
export function stateOfCell(cell: string): StepState | undefined {
    const marked = markStates[[...cell.trim()][0] ?? ''];
    if (marked) return marked;

    const words = cell.replace(/^[^A-Za-z]+/, '').toLowerCase();
    if (/^(done|built)\b/.test(words)) return 'done';
    if (/^(in progress|building|started)\b/.test(words)) return 'in-progress';
    if (/^planned\b/.test(words)) return 'planned';

    return undefined;
}

function cellsOf(line: string): string[] {
    return line
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((cell) => cell.trim());
}

/** The State cell of each row of the first table whose header names a Step and a State column, by step number. */
export function stateCells(markdown: string): ReadonlyMap<number, string> {
    const lines = markdown.split(/\r?\n/);
    const roles = fenceRoles(lines);
    const header = lines.findIndex(
        (line, index) => roles[index] === 'text' && /^\s*\|\s*step\s*\|.*\|\s*state\s*\|?\s*$/i.test(line),
    );
    if (header < 0) return new Map();

    const columns = cellsOf(lines[header] ?? '').map((cell) => cell.toLowerCase());
    const stepColumn = columns.indexOf('step');
    const stateColumn = columns.indexOf('state');
    const rows = lines.slice(header + 2);
    const end = rows.findIndex((line) => !line.trim().startsWith('|'));
    const cells = new Map<number, string>();
    for (const row of end < 0 ? rows : rows.slice(0, end)) {
        const values = cellsOf(row);
        const step = Number(values[stepColumn]);
        if (Number.isInteger(step)) cells.set(step, values[stateColumn] ?? '');
    }

    return cells;
}

/**
 * The steps with their states from the roadmap page's Markdown, or undefined if the engine has no such page. A step
 * the table doesn't give a known state shows as planned, with a warning, as does a table with more or fewer steps.
 */
export function roadmapSteps(markdown: string | undefined): {
    readonly steps: readonly RoadmapStep[];
    readonly warnings: readonly string[];
} {
    if (markdown === undefined) {
        return {
            steps: roadmapWords.map((words) => ({ ...words, state: 'planned' })),
            warnings: [`No roadmap states: the engine's docs have no ${roadmapPage}, so every step shows as planned.`],
        };
    }

    const cells = stateCells(markdown);
    const warnings: string[] = [];
    if (cells.size !== roadmapWords.length) {
        warnings.push(
            `The roadmap's milestone table has ${cells.size} steps and the landing pages' words ${roadmapWords.length}: ` +
                'add or remove the words in scripts/sync/roadmap.ts to match.',
        );
    }

    const steps = roadmapWords.map((words, index) => {
        const cell = cells.get(index + 1);
        const state = cell === undefined ? undefined : stateOfCell(cell);
        if (cell !== undefined && state === undefined) {
            warnings.push(`The roadmap's step ${index + 1} has a state the site doesn't know: "${cell.slice(0, 40)}".`);
        }

        return { ...words, state: state ?? 'planned' };
    });

    return { steps, warnings };
}
