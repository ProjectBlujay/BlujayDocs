// Places in the engine's code on a page: the card with the whole path, after its delay, and the click that copies it,
// on a small fake page with mocked timers.
import assert from 'node:assert/strict';
import { type TestContext, test } from 'node:test';
import { gap, showDelay } from '../src/api-cards.ts';
import { setupSourcePlaces } from '../src/source-places.ts';

/** The parts of an element, a document or a window the script uses, with its listeners open to fire. */
function fake(extra: object = {}) {
    const listeners = new Map<string, ((event: object) => unknown)[]>();
    const classes = new Set<string>();
    const children: unknown[] = [];
    return {
        hidden: false,
        textContent: '',
        offsetWidth: 300,
        offsetHeight: 30,
        style: {} as Record<string, string>,
        classList: {
            add: (name: string) => classes.add(name),
            remove: (name: string) => classes.delete(name),
            toggle: () => undefined,
        },
        children,
        append: (...added: unknown[]) => children.push(...added),
        setAttribute: () => undefined,
        addEventListener: (type: string, listener: (event: object) => unknown) =>
            listeners.set(type, [...(listeners.get(type) ?? []), listener]),
        fire: (type: string, event: object = {}) =>
            Promise.all((listeners.get(type) ?? []).map((listener) => listener(event))),
        ...extra,
    };
}

function fakePage(context: TestContext, writeText: (text: string) => Promise<void>) {
    context.mock.timers.enable({ apis: ['setTimeout'] });
    const source = 'Editor/source/Main.cpp:14';
    const place = fake({
        dataset: { source },
        getBoundingClientRect: () => ({ left: 100, top: 200, width: 16, height: 16 }),
    });
    const body = fake();
    const document = fake({
        body,
        documentElement: { clientWidth: 1000, clientHeight: 800 },
        createElement: () => fake(),
        querySelectorAll: () => [place],
    });
    const window = fake({ navigator: { clipboard: { writeText } } });
    setupSourcePlaces(document as unknown as Document, window as unknown as Window);

    const card = body.children[0] as ReturnType<typeof fake>;
    const shown = (): string | undefined =>
        card.hidden ? undefined : card.children.map((child) => (child as typeof card).textContent).join(' | ');
    return { place, document, window, card, shown, tick: (time: number) => context.mock.timers.tick(time) };
}

test('pointed at, a place shows its whole path after the delay, until the pointer leaves or a scroll', (context) => {
    const { place, window, card, shown, tick } = fakePage(context, () => Promise.resolve());
    assert.equal(shown(), undefined);
    place.fire('mouseenter');
    tick(showDelay - 1);
    assert.equal(shown(), undefined);
    tick(1);
    assert.equal(shown(), 'Editor/source/Main.cpp:14 | Click to copy');
    assert.deepEqual(card.style, { left: '100px', top: `${200 + 16 + gap}px` });
    place.fire('mouseleave');
    assert.equal(shown(), undefined);

    place.fire('focus');
    tick(showDelay);
    window.fire('scroll');
    assert.equal(shown(), undefined);
});

test('a click copies the path and says so at once', async (context) => {
    const copied: string[] = [];
    const page = fakePage(context, async (text) => {
        copied.push(text);
    });
    await page.place.fire('click');
    assert.deepEqual(copied, ['Editor/source/Main.cpp:14']);
    assert.equal(page.shown(), 'Editor/source/Main.cpp:14 | Copied');
    page.document.fire('keydown', { key: 'Escape' });
    assert.equal(page.shown(), undefined);
});

test('a browser that refuses to copy leaves the path on the card to read', async (context) => {
    const { place, shown } = fakePage(context, () => Promise.reject(new Error('refused')));
    await place.fire('click');
    assert.equal(shown(), "Editor/source/Main.cpp:14 | Couldn't copy");
});
