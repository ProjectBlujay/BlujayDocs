// API names' hover cards: the card's data read from its link, and where the card goes so it stays in the viewport.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardDataOf, gap, placeCard } from '../src/api-cards.ts';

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
