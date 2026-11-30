// API names' hover cards: the card's data read from its link, where the card goes so it stays in the viewport, and
// the page's wiring (the delays, focus, Escape, which link the card describes) on a small fake page with mocked timers.
import assert from 'node:assert/strict';
import { type TestContext, test } from 'node:test';
import {
    cardDataOf,
    durationOf,
    fadeProperty,
    gap,
    hideDelay,
    placeCard,
    setupApiCards,
    showDelay,
} from '../src/api-cards.ts';

const viewport = { width: 1000, height: 800 };
const card = { width: 300, height: 120 };

test('a card goes below its link, lined up with its left edge', () => {
    assert.deepEqual(placeCard({ left: 100, top: 200, width: 60, height: 20 }, card, viewport), {
        left: 100,
        top: 200 + 20 + gap,
        above: false,
    });
});

test('a card goes above a link near the bottom, where there is more room above', () => {
    assert.deepEqual(placeCard({ left: 100, top: 750, width: 60, height: 20 }, card, viewport), {
        left: 100,
        top: 750 - gap - 120,
        above: true,
    });
});

test('a card stays inside the viewport at its right and left edges', () => {
    assert.equal(placeCard({ left: 900, top: 100, width: 60, height: 20 }, card, viewport).left, 1000 - 300 - gap);
    assert.equal(placeCard({ left: -40, top: 100, width: 60, height: 20 }, card, viewport).left, gap);
});

test('a card taller than either side keeps below and is clamped into the viewport', () => {
    const tall = { width: 300, height: 700 };
    const place = placeCard({ left: 10, top: 300, width: 60, height: 20 }, tall, viewport);
    assert.equal(place.above, false);
    assert.equal(place.top, 800 - 700 - gap);
});

test('a link’s data-api attributes are its card; a link without them has none', () => {
    assert.deepEqual(
        cardDataOf({ apiSignature: 'void Show();', apiBrief: 'Shows it.', apiModule: 'Application' }, '/x/#m-show'),
        { signature: 'void Show();', brief: 'Shows it.', module: 'Application', href: '/x/#m-show' },
    );
    assert.deepEqual(cardDataOf({ apiSignature: 'class Blu::Window' }, '/x/'), {
        signature: 'class Blu::Window',
        brief: '',
        module: '',
        href: '/x/',
    });
    assert.equal(cardDataOf({}, '/x/'), undefined);
});

test('the edges of placement: a tie goes below, an exact fit below, a clamped card above, one wider than the viewport', () => {
    // 380 px above the link and below it.
    const tie = placeCard({ left: 0, top: 388, width: 60, height: 24 }, { width: 300, height: 500 }, viewport);
    assert.equal(tie.above, false);

    // Exactly the room below, the card's height and the gap, and then one pixel more.
    const link = { left: 0, top: 500, width: 60, height: 20 };
    assert.deepEqual(placeCard(link, { width: 300, height: 264 }, viewport), { left: gap, top: 528, above: false });
    assert.equal(placeCard(link, { width: 300, height: 265 }, viewport).above, true);

    // Above, but taller than the room there: kept at the viewport's top.
    const clamped = placeCard({ left: 0, top: 600, width: 60, height: 20 }, { width: 300, height: 700 }, viewport);
    assert.deepEqual(clamped, { left: gap, top: gap, above: true });

    const wide = placeCard({ left: 400, top: 100, width: 60, height: 20 }, { width: 1200, height: 100 }, viewport);
    assert.equal(wide.left, gap);
});

type Listener = (event: { key?: string }) => void;

/** An element of the fake page: what setupApiCards reads and writes, and a way to fire its listeners. */
class FakeElement {
    className = '';
    id = '';
    hidden = false;
    textContent = '';
    tabIndex = 0;
    href = '';
    dataset: Record<string, string | undefined> = {};
    bounds = { left: 0, top: 0, width: 0, height: 0 };
    readonly style: Record<string, string> = {};
    readonly children: FakeElement[] = [];
    readonly attributes = new Map<string, string>();
    readonly classes = new Set<string>();
    readonly classList = {
        add: (name: string): void => {
            this.classes.add(name);
        },
        remove: (name: string): void => {
            this.classes.delete(name);
        },
        contains: (name: string): boolean => this.classes.has(name),
        toggle: (name: string, on: boolean): void => {
            if (on) this.classes.add(name);
            else this.classes.delete(name);
        },
    };
    readonly listeners = new Map<string, Listener[]>();

    // A hidden element has no size, as in a browser.
    get offsetWidth(): number {
        return this.hidden ? 0 : 300;
    }

    get offsetHeight(): number {
        return this.hidden ? 0 : 100;
    }

    append(...children: FakeElement[]): void {
        this.children.push(...children);
    }

    setAttribute(name: string, value: string): void {
        this.attributes.set(name, value);
    }

    removeAttribute(name: string): void {
        this.attributes.delete(name);
    }

    getBoundingClientRect(): FakeElement['bounds'] {
        return this.bounds;
    }

    addEventListener(type: string, listener: Listener): void {
        this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
    }

    fire(type: string, event: { key?: string } = {}): void {
        for (const listener of this.listeners.get(type) ?? []) listener(event);
    }
}

function fakeLink(name: string, left: number): FakeElement {
    const link = new FakeElement();
    link.dataset = { apiSignature: `class Blu::${name}`, apiBrief: `A ${name}.`, apiModule: 'Application' };
    link.href = `/x/${name}/`;
    link.bounds = { left, top: 100, width: 60, height: 20 };
    return link;
}

/** A fake page set up with two API links, its timers mocked. */
interface FakePage {
    readonly card: FakeElement | undefined;
    readonly links: readonly FakeElement[];
    readonly document: FakeElement;
    readonly tick: (milliseconds: number) => void;
}

/** How long the fake page's theme says a card fades. */
const fade = 170;

function fakePage(context: TestContext, hover = true, fadeTime = `${fade}ms`): FakePage {
    context.mock.timers.enable({ apis: ['setTimeout'] });
    const links = [fakeLink('Window', 900), fakeLink('Menu', 100)];
    const body = new FakeElement();
    const document = Object.assign(new FakeElement(), {
        body,
        documentElement: { clientWidth: 1000, clientHeight: 800 },
        createElement: (): FakeElement => new FakeElement(),
        querySelectorAll: (): FakeElement[] => links,
    });
    const window = Object.assign(new FakeElement(), {
        matchMedia: () => ({ matches: hover }),
        getComputedStyle: () => ({ getPropertyValue: (name: string) => (name === fadeProperty ? fadeTime : '') }),
    });
    setupApiCards(document as unknown as Document, window as unknown as Window);
    return { card: body.children[0], links, document, tick: (milliseconds) => context.mock.timers.tick(milliseconds) };
}

test('a device that can’t hover gets no card', (context) => {
    assert.equal(fakePage(context, false).card, undefined);
});

test('focus shows the card after its delay, filled, measured once shown and described by the link', (context) => {
    const { card, links, tick } = fakePage(context);
    const [window] = links;
    assert.ok(card && window);
    assert.equal(card.attributes.get('role'), 'tooltip');

    window.fire('focus');
    tick(showDelay - 1);
    assert.equal(card.hidden, true);
    tick(1);
    assert.equal(card.hidden, false);
    assert.equal(window.attributes.get('aria-describedby'), 'api-card');

    // Measured while hidden, the card would be 0 px wide and sit at the link's left, 900.
    assert.deepEqual(card.style, { left: `${1000 - 300 - gap}px`, top: `${100 + 20 + gap}px` });

    const texts = (element: FakeElement): string[] => [element.textContent, ...element.children.flatMap(texts)];
    assert.deepEqual(texts(card).filter(Boolean), ['class Blu::Window', 'A Window.', 'Application', 'Open reference']);
    const open = card.children[2]?.children[1];
    assert.equal(open?.href, '/x/Window/');
    assert.equal(open?.tabIndex, -1);
});

test('moving the focus straight to the next link moves the card and its description with it', (context) => {
    const { card, links, tick } = fakePage(context);
    const [window, menu] = links;
    assert.ok(card && window && menu);

    window.fire('focus');
    tick(showDelay);
    window.fire('blur');
    menu.fire('focus');
    tick(showDelay);
    assert.equal(card.hidden, false);
    assert.equal(window.attributes.has('aria-describedby'), false);
    assert.equal(menu.attributes.get('aria-describedby'), 'api-card');
});

test('the card stays open while the pointer is on it, and closes once it leaves, or on Escape', (context) => {
    const { card, links, document, tick } = fakePage(context);
    const [window] = links;
    assert.ok(card && window);

    window.fire('mouseenter');
    tick(showDelay);
    window.fire('mouseleave');
    card.fire('mouseenter');
    tick(hideDelay * 2);
    assert.equal(card.hidden, false);

    card.fire('mouseleave');
    tick(hideDelay);
    tick(fade);
    assert.equal(card.hidden, true);
    assert.equal(window.attributes.has('aria-describedby'), false);

    window.fire('mouseenter');
    tick(showDelay);
    document.fire('keydown', { key: 'Escape' });
    tick(fade);
    assert.equal(card.hidden, true);
});

test('a card fades in as it shows, fades out before it hides, and lets the pointer through while it fades', (context) => {
    const { card, links, document, tick } = fakePage(context);
    const [window] = links;
    assert.ok(card && window);
    const state = (): string[] => [card.hidden ? 'hidden' : 'on screen', ...[...card.classes].sort()];

    window.fire('focus');
    tick(showDelay);
    assert.deepEqual(state(), ['on screen', 'is-open']);

    document.fire('keydown', { key: 'Escape' });
    assert.deepEqual(state(), ['on screen', 'is-closing']);
    assert.equal(window.attributes.has('aria-describedby'), false);
    tick(fade - 1);
    assert.deepEqual(state(), ['on screen', 'is-closing']);
    tick(1);
    assert.deepEqual(state(), ['hidden']);
});

test('a show during the fade-out reverses it, and the fade’s end no longer hides the card', (context) => {
    const { card, links, document, tick } = fakePage(context);
    const [window, menu] = links;
    assert.ok(card && window && menu);

    window.fire('focus');
    tick(showDelay);
    document.fire('keydown', { key: 'Escape' });
    tick(fade / 2);
    menu.fire('focus');
    tick(showDelay);
    assert.equal(card.hidden, false);
    assert.deepEqual(
        [...card.classes].filter((name) => name.startsWith('is-')),
        ['is-open'],
    );
    assert.equal(menu.attributes.get('aria-describedby'), 'api-card');

    tick(fade);
    assert.equal(card.hidden, false);
});

test('under reduced motion a card hides at once', (context) => {
    const { card, links, document, tick } = fakePage(context, true, '0ms');
    const [window] = links;
    assert.ok(card && window);

    window.fire('focus');
    tick(showDelay);
    document.fire('keydown', { key: 'Escape' });
    assert.equal(card.hidden, true);
    assert.equal(card.classes.has('is-closing'), false);
});

test('a CSS time reads in milliseconds, and anything else as no time', () => {
    assert.equal(durationOf('170ms'), 170);
    assert.equal(durationOf(' 0.18s '), 180);
    assert.equal(durationOf('0ms'), 0);
    assert.equal(durationOf(''), 0);
    assert.equal(durationOf('fast'), 0);
});
