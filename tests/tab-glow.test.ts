// Runs the top bar's light move as a page does, from the function's own text: with only a page's names around it.
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { moveTabGlow } from '../src/tab-glow.ts';

interface Move {
    readonly tab: number;
    readonly frames: readonly Keyframe[];
    readonly options: KeyframeAnimationOptions;
    currentTime: number;
    canceled: boolean;
}

const routes = ['/', '/features/', '/docs/'];

/** A page with three tabs, 40, 60 and 50 px wide and 10 apart: what it plays, a click on a link, and its leaving and return. */
function open(current: number, storage: Map<string, string>, { reduced = false, hidden = -1 } = {}) {
    const moves: Move[] = [];
    const listeners = new Map<string, (event: object) => void>();
    const widths = [40, 60, 50].map((width, tab) => (tab === hidden ? 0 : width));
    const tabs = widths.map((width, tab) => ({
        pathname: routes[tab],
        width,
        getAttribute: () => (tab === current ? 'page' : null),
        getBoundingClientRect: () => ({ left: widths.slice(0, tab).reduce((sum, each) => sum + each + 10, 0), width }),
        animate: (frames: Keyframe[], options: KeyframeAnimationOptions) => {
            const move = { tab, frames, options, currentTime: 0, canceled: false };
            moves.push(move);
            return Object.assign(move, { cancel: () => (move.canceled = true) });
        },
    }));
    vm.runInNewContext(`(${moveTabGlow})();`, {
        document: { querySelectorAll: () => tabs },
        location: { origin: 'here' },
        sessionStorage: {
            getItem: (key: string) => storage.get(key) ?? null,
            setItem: (key: string, value: string) => storage.set(key, value),
        },
        matchMedia: () => ({ matches: reduced }),
        getComputedStyle: (tab: { width: number }) => ({ width: `${tab.width}px` }),
        addEventListener: (name: string, listener: (event: object) => void) => listeners.set(name, listener),
    });
    const click = (pathname: string, event: object = {}, link: object = {}): void => {
        const anchor = { target: '', origin: 'here', pathname, ...link };
        listeners.get('click')?.({ target: { closest: () => anchor }, button: 0, ...event });
    };
    return {
        moves,
        click,
        leave: () => listeners.get('pagehide')?.({}),
        show: () => listeners.get('pageshow')?.({ persisted: true }),
    };
}

/** The light's own move among what a page played: the one that moves. */
const lightOf = (moves: readonly Move[]): Move | undefined => moves.findLast((move) => move.frames[0]?.transform);

test('a click sends the light off at once, and it stays at the tab clicked until the page is gone', () => {
    const page = open(0, new Map());
    assert.equal(page.moves.length, 0);

    page.click('/docs/modules/rhi/');
    const light = lightOf(page.moves);
    assert.equal(light?.tab, 0);
    // From the first tab to the third's middle, 125 px on, at the third's width.
    assert.equal(light?.frames.at(0)?.transform, 'translateX(0px) scale(1, 1)');
    assert.equal(light?.frames.at(-1)?.transform, 'translateX(125px) scale(1.25, 1)');
    assert.equal(light?.options.fill, 'forwards');
});

test('the next page takes the move up where it is, and plays nothing once it is done', () => {
    for (const [played, expected] of [
        [60, 60],
        [5000, undefined],
    ] as const) {
        const storage = new Map<string, string>();
        const page = open(0, storage);
        page.click('/docs/');
        for (const move of page.moves) move.currentTime = played;
        page.leave();

        const light = lightOf(open(2, storage).moves);
        assert.equal(light?.currentTime, expected);
        if (light) {
            assert.equal(light.frames.at(0)?.transform, 'translateX(-125px) scale(0.8, 1)');
            assert.equal(light.frames.at(-1)?.transform, 'translateX(0px) scale(1, 1)');
        }
    }
});

test('Back has no click to take up, so the page plays all of it and drops what it played as it was left', () => {
    const storage = new Map<string, string>();
    const page = open(0, storage);
    page.click('/docs/');
    const left = [...page.moves];
    page.leave();
    open(2, storage);

    page.show();
    assert.ok(left.every((move) => move.canceled));
    assert.equal(lightOf(page.moves)?.currentTime, 0);
    assert.equal(lightOf(page.moves)?.frames.at(0)?.transform, 'translateX(125px) scale(1.25, 1)');
});

test('a second click, before the page has gone, sends the light on from the first', () => {
    const page = open(0, new Map());
    page.click('/docs/');
    page.click('/features/');
    assert.equal(lightOf(page.moves)?.frames.at(0)?.transform, 'translateX(125px) scale(1.25, 1)');
    assert.ok(page.moves.slice(0, 4).every((move) => move.canceled));
});

test('it stays for a link that leaves the tab where it is, and for a reader who asks for less motion', () => {
    const page = open(0, new Map());
    page.click('/');
    page.click('/docs/', { ctrlKey: true });
    page.click('/docs/', { defaultPrevented: true });
    page.click('/docs/', {}, { target: '_blank' });
    page.click('/docs/', {}, { origin: 'elsewhere' });
    page.click('/picture.png');
    assert.equal(page.moves.length, 0);

    for (const options of [{ reduced: true }, { hidden: 2 }]) {
        const still = open(0, new Map(), options);
        still.click('/docs/');
        assert.equal(still.moves.length, 0);
    }
});
