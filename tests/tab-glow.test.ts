// Runs the top bar's light move as a page does, from the function's own text: with only a page's names around it.
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { springTabGlow } from '../src/tab-glow.ts';

interface Move {
    readonly tab: number;
    readonly frames: readonly Keyframe[];
    readonly pseudoElement: string | undefined;
}

/** The moves a page plays: its tabs' widths, 10 px apart, the current one, and what the session's storage holds. */
function movesOf(widths: readonly number[], current: number, storage: Map<string, string>, reduced = false): Move[] {
    const moves: Move[] = [];
    const tabs = widths.map((width, tab) => ({
        getAttribute: () => (tab === current ? 'page' : null),
        getBoundingClientRect: () => ({ left: widths.slice(0, tab).reduce((sum, each) => sum + each + 10, 0), width }),
        animate: (frames: Keyframe[], options: KeyframeAnimationOptions) =>
            moves.push({ tab, frames, pseudoElement: options.pseudoElement ?? undefined }),
    }));
    vm.runInNewContext(`(${springTabGlow})();`, {
        document: { querySelectorAll: () => tabs },
        sessionStorage: {
            getItem: (key: string) => storage.get(key) ?? null,
            setItem: (key: string, value: string) => storage.set(key, value),
        },
        matchMedia: () => ({ matches: reduced }),
        getComputedStyle: () => ({ color: 'gray' }),
        addEventListener: () => undefined,
    });
    return moves;
}

test('the light starts on the last tab and ends on its own, and a first or a same page plays nothing', () => {
    const storage = new Map<string, string>();
    assert.deepEqual(movesOf([40, 60, 50], 0, storage), []);
    assert.deepEqual(movesOf([40, 60, 50], 0, storage), []);

    const light = movesOf([40, 60, 50], 2, storage).find((move) => move.pseudoElement === '::before');
    assert.equal(light?.tab, 2);
    // From the middle of the first tab (20) to the third's (145), at the first one's width.
    assert.equal(light?.frames.at(0)?.transform, 'translateX(-125px) scale(0.8, 1)');
    assert.equal(light?.frames.at(-1)?.transform, 'none');
});

test('it plays nothing from a hidden tab or a page without one, nor when the reader asks for less motion', () => {
    assert.deepEqual(movesOf([0, 60], 1, new Map([['blujay-tab', '0']])), []);
    assert.deepEqual(movesOf([40, 60], 1, new Map([['blujay-tab', '-1']])), []);
    assert.deepEqual(movesOf([40, 60], -1, new Map([['blujay-tab', '0']])), []);
    assert.deepEqual(movesOf([40, 60], 1, new Map([['blujay-tab', '0']]), true), []);
});
