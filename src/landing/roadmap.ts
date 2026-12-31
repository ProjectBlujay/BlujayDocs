// The roadmap as the landing pages show it: the milestone's sentence and how a step's number and state read. The steps
// themselves come from the sync (scripts/sync/roadmap.ts), each one's state from the engine's roadmap page.
import type { RoadmapStep, StepState } from '../../scripts/sync/roadmap.ts';

export const milestone: string =
    'The first playable milestone: a small single-player, first-person arena shooter, made in the Editor from an ' +
    'empty project, played inside it, then packaged and run on another Windows machine.';

/** A state's label as the pages show it. */
export function stateLabel(state: StepState): string {
    return {
        done: 'Done',
        built: 'Built, checks to come',
        current: 'In progress',
        started: 'Started',
        planned: 'Planned',
    }[state];
}

/** The step the work is on, with its number from 1: the first that isn't built. */
export function currentStep(
    steps: readonly RoadmapStep[],
): { readonly number: number; readonly step: RoadmapStep } | undefined {
    const index = steps.findIndex((step) => step.state !== 'done' && step.state !== 'built');
    const step = steps[index];
    return step && { number: index + 1, step };
}

/** How many steps are in each state, in the order a step goes through them, less the states no step is in. */
export function stateCounts(steps: readonly RoadmapStep[]): (readonly [StepState, number])[] {
    return (['done', 'built', 'current', 'started', 'planned'] as const)
        .map((state) => [state, steps.filter((step) => step.state === state).length] as const)
        .filter(([, count]) => count > 0);
}
