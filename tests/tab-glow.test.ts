// Runs the top bar's light move as a page does, from the function's own text: with only a page's names around it.
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { moveTabGlow } from '../src/tab-glow.ts';

interface Move {
    readonly tab: number;
    readonly frames: readonly Keyframe[];
    readonly options: KeyframeAnimationOptions;
    playState: string;
    currentTime: number;
}

const routes = ['/', '/features/', '/docs/'];
const settled = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

/** A page with three tabs, 40, 60 and 50 px wide and 10 apart: what it plays, fetches and opens, and ways to use it. */
function open(
    current: number,
    storage: Map<string, string>,
    { reduced = false, hidden = -1, download = Promise.resolve() } = {},
) {
    const moves: Move[] = [];
    let frame: ((now: number) => void) | undefined;
    let timer: (() => void) | undefined;
    const fetched: string[] = [];
    const opened: string[] = [];
    const listeners = new Map<string, (event: object) => void>();
    const widths = [40, 60, 50].map((width, tab) => (tab === hidden ? 0 : width));
    const tabs = widths.map((width, tab) => ({
        pathname: routes[tab],
        width,
        getAttribute: () => (tab === current ? 'page' : null),
        getBoundingClientRect: () => ({ left: widths.slice(0, tab).reduce((sum, each) => sum + each + 10, 0), width }),
        animate: (frames: Keyframe[], options: KeyframeAnimationOptions) => {
            const { promise, resolve, reject } = Promise.withResolvers<void>();
            promise.catch(() => undefined);
            const end = (playState: string, settle: () => void) => (): void => {
                if (move.playState !== 'finished') settle();
                move.playState = playState;
            };
            const move = {
                tab,
                frames,
                options,
                playState: 'running',
                currentTime: 0,
                finished: promise,
                effect: { getComputedTiming: () => options },
                pause: () => {
                    move.playState = 'paused';
                },
                finish: end('finished', resolve),
                cancel: end('idle', reject),
            };
            moves.push(move);
            return move;
        },
    }));
    vm.runInNewContext(`(${moveTabGlow})();`, {
        document: { querySelectorAll: () => tabs },
        location: { origin: 'here', assign: (address: string) => opened.push(address) },
        sessionStorage: {
            getItem: (key: string) => storage.get(key) ?? null,
            setItem: (key: string, value: string) => storage.set(key, value),
        },
        matchMedia: () => ({ matches: reduced }),
        getComputedStyle: (tab: { width: number }) => ({ width: `${tab.width}px` }),
        addEventListener: (name: string, listener: (event: object) => void) => listeners.set(name, listener),
        performance: { now: () => 0 },
        requestAnimationFrame: (step: (now: number) => void) => {
            frame = step;
        },
        setTimeout: (end: () => void) => {
            timer = end;
        },
        fetch: (address: string) => {
            fetched.push(address);
            return download.then(() => ({ text: () => Promise.resolve('') }));
        },
    });
    /** Sends an event on a link, and says whether the page kept the browser from acting on it. */
    const send = (name: string, pathname: string, event: object = {}, link: object = {}): boolean => {
        let prevented = false;
        const anchor = { target: '', origin: 'here', pathname, href: pathname, ...link };
        const preventDefault = (): void => {
            prevented = true;
        };
        listeners.get(name)?.({ target: { closest: () => anchor }, button: 0, preventDefault, ...event });
        return prevented;
    };
    return {
        moves,
        fetched,
        opened,
        click: (pathname: string, event: object = {}, link: object = {}) => send('click', pathname, event, link),
        point: (pathname: string) => send('pointerover', pathname),
        draw: (now: number) => frame?.(now),
        finish: () => {
            timer?.();
            return settled();
        },
        show: () => listeners.get('pageshow')?.({ persisted: true }),
    };
}

/** The light's own move among what a page played: the one that moves. */
const lightOf = (moves: readonly Move[]): Move | undefined => moves.findLast((move) => move.frames[0]?.transform);

test('a click plays the whole move, the page fetched meanwhile, and only then opens it', async () => {
    const page = open(0, new Map());
    assert.equal(page.moves.length, 0);

    assert.ok(page.click('/docs/modules/rhi/'));
    const light = lightOf(page.moves);
    assert.equal(light?.tab, 0);
    // From the first tab to the third's middle, 125 px on, at the third's width.
    assert.equal(light?.frames.at(0)?.transform, 'translateX(0px) scale(1, 1)');
    assert.equal(light?.frames.at(-1)?.transform, 'translateX(125px) scale(1.25, 1)');
    assert.equal(light?.options.fill, 'forwards');
    assert.deepEqual(page.fetched, ['/docs/modules/rhi/']);
    await settled();
    assert.deepEqual(page.opened, []);

    await page.finish();
    assert.deepEqual(page.opened, ['/docs/modules/rhi/']);
});

test('a page that is slow to come opens once it is there, and one that fails opens too', async () => {
    for (const fails of [false, true]) {
        const { promise, resolve, reject } = Promise.withResolvers<void>();
        const page = open(0, new Map(), { download: promise });
        page.click('/docs/');
        await page.finish();
        assert.deepEqual(page.opened, []);
        if (fails) reject(new Error('offline'));
        else resolve();
        await settled();
        assert.deepEqual(page.opened, ['/docs/']);
    }
});

test('a browser that is busy holds the move up, and never skips any of it', async () => {
    const page = open(0, new Map());
    page.click('/docs/');
    page.draw(10);
    assert.equal(lightOf(page.moves)?.currentTime, 10);
    page.draw(3000);
    assert.equal(lightOf(page.moves)?.currentTime, 30);

    for (let now = 3016; now < 3112; now += 16) page.draw(now);
    await settled();
    assert.deepEqual(page.opened, ['/docs/']);
});

test('the next page has its light in place, and Back plays the move from it', () => {
    const storage = new Map<string, string>();
    const page = open(0, storage);
    page.click('/docs/');
    const left = [...page.moves];
    assert.equal(open(2, storage).moves.length, 0);

    page.show();
    assert.ok(left.every((move) => move.playState === 'idle'));
    assert.equal(lightOf(page.moves)?.frames.at(0)?.transform, 'translateX(125px) scale(1.25, 1)');
    assert.equal(lightOf(page.moves)?.frames.at(-1)?.transform, 'translateX(0px) scale(1, 1)');
});

test('a double click leaves the move alone, and a click on another tab sends the light on and opens that one', async () => {
    const page = open(0, new Map());
    page.click('/docs/');
    const played = page.moves.length;
    assert.ok(page.click('/docs/'));
    assert.equal(page.moves.length, played);

    page.click('/features/');
    assert.equal(lightOf(page.moves)?.frames.at(0)?.transform, 'translateX(125px) scale(1.25, 1)');
    await page.finish();
    assert.deepEqual(page.opened, ['/features/']);
});

test("pointing at another tab's link fetches its page once", () => {
    const page = open(0, new Map());
    page.point('/');
    page.point('/docs/');
    page.point('/docs/');
    page.click('/docs/');
    assert.deepEqual(page.fetched, ['/docs/']);
});

test('the browser opens every other link itself, and all of them for a reader who asks for less motion', () => {
    const page = open(0, new Map());
    assert.ok(!page.click('/'));
    assert.ok(!page.click('/docs/', { ctrlKey: true }));
    assert.ok(!page.click('/docs/', { defaultPrevented: true }));
    assert.ok(!page.click('/docs/', {}, { target: '_blank' }));
    assert.ok(!page.click('/docs/', {}, { origin: 'elsewhere' }));
    assert.ok(!page.click('/picture.png'));
    assert.equal(page.moves.length, 0);

    for (const options of [{ reduced: true }, { hidden: 2 }]) {
        const still = open(0, new Map(), options);
        assert.ok(!still.click('/docs/'));
        assert.equal(still.moves.length, 0);
    }
});
