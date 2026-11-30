// The roadmap: the order of work to the first playable milestone, as the engine's status file sets it (its "Order of
// work", from the first-playable draft the user accepted on 2026-11-22). Hand-written, since that list is prose; keep
// each step's state as the status file says it, and its words true to the draft.

/** Where a step stands. */
export type StepState = 'done' | 'in-progress' | 'planned';

/** A step on the way to the first playable game. */
export interface RoadmapStep {
    readonly title: string;
    readonly detail: string;
    readonly state: StepState;
}

export const milestone: string =
    'The first playable milestone: a small single-player, first-person arena shooter, made in the Editor from an ' +
    'empty project, played inside it, then packaged and run on another Windows machine.';

export const roadmap: readonly RoadmapStep[] = [
    {
        title: 'The Editor draws the scene',
        detail: "The renderer's scene, render graph and raster renderer, drawn in the Editor.",
        state: 'done',
    },
    {
        title: 'Lit scene S1 to S9: the sun, its shadows and the sky',
        detail:
            'The G-buffer and deferred base pass, the sky’s ambient light, the sun on a physically based BRDF, ' +
            'four shadow cascades, exposure and the tone curve.',
        state: 'done',
    },
    {
        title: 'Lit scene S10: compute in the render graph',
        detail: 'Compute passes in the graph, and automatic exposure on them.',
        state: 'in-progress',
    },
    {
        title: 'Lit scene S11: the Editor lit, the whole frame measured',
        detail: "The lit frame in the Editor, measured against the renderer's budgets.",
        state: 'planned',
    },
    {
        title: 'Runtime',
        detail: 'The loop and the program’s lifecycle, so the Editor and a game start, tick and exit the same way.',
        state: 'planned',
    },
    {
        title: 'Projects and assets',
        detail: 'The project file, typed assets as text, glTF import and a minimal content browser.',
        state: 'planned',
    },
    {
        title: 'The world and Play in the Editor',
        detail: 'Entities and components, transforms and levels saved as text; the game played in a process of its own.',
        state: 'planned',
    },
    {
        title: 'Input',
        detail: 'Gameplay tags first, then input actions, triggers and their data.',
        state: 'planned',
    },
    {
        title: 'Physics',
        detail: 'Rigid bodies, shapes, queries and a character controller on Jolt, behind the engine’s interface.',
        state: 'planned',
    },
    {
        title: 'A C++ game module',
        detail:
            'Attributes, abilities and effects, an inventory with pickups, target dummies, and a round with a score ' +
            'and a timer.',
        state: 'planned',
    },
    {
        title: 'Audio',
        detail: 'Positioned sounds with volume, enough voices for rapid fire, and pitch variation.',
        state: 'planned',
    },
    {
        title: 'Game UI',
        detail: 'A crosshair, health, armor and ammo, hit markers, the score and timer and a win screen, through BluImGui.',
        state: 'planned',
    },
    {
        title: 'Packaging',
        detail: 'A build of the game that runs on another Windows machine without the Editor.',
        state: 'planned',
    },
];

/** A state's label as the page shows it. */
export function stateLabel(state: StepState): string {
    return { done: 'Done', 'in-progress': 'In progress', planned: 'Planned' }[state];
}

/** A step's number as the pages show it, two digits from 01, from its index in the roadmap. */
export function stepNumber(index: number): string {
    return String(index + 1).padStart(2, '0');
}

/** How many steps are in each state, in the order the page lists them. */
export function stateCounts(steps: readonly RoadmapStep[]): readonly (readonly [StepState, number])[] {
    const states: readonly StepState[] = ['done', 'in-progress', 'planned'];
    return states.map((state) => [state, steps.filter((step) => step.state === state).length] as const);
}
