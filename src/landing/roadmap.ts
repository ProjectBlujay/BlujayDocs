// The roadmap as the landing pages show it: the milestone's sentence and how a step's number and state read. The steps
// themselves come from the sync (scripts/sync/roadmap.ts), each one's state from the engine's roadmap page.
import type { RoadmapStep, StepState } from '../../scripts/sync/roadmap.ts';

export const milestone: string =
    'The first playable milestone: a small single-player, first-person arena shooter, made in the Editor from an ' +
    'empty project, played inside it, then packaged and run on another Windows machine.';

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
