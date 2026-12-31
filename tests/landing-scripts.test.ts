// The landing pages' scripts, in the parts that need no browser: the ring the DebugOverlay demo draws, and the Editor
// dock's tabs and log filter.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type LogFilter, matchesLog, tabAfterKey } from '../src/landing/editor-dock.ts';
import { editorLog } from '../src/landing/editor-log.ts';
import { ringColor, ringTriangles } from '../src/landing/triangle-ring.ts';

const settings = { speed: 0.1, count: 4, hue: 0.55, paused: false };

test('the ring starts at the top and goes around clockwise, half of the view across', () => {
    const triangles = ringTriangles(settings, 0, 400, 200);
    const middles = triangles.map(({ corners }) =>
        [0, 1].map((axis) => Math.round(corners.reduce((sum, corner) => sum + (corner[axis as 0 | 1] ?? 0), 0) / 3)),
    );
    assert.deepEqual(middles, [
        [200, 50],
        [250, 100],
        [200, 150],
        [150, 100],
    ]);
    // The first corner of a triangle points up until the ring turns.
    assert.deepEqual(triangles[0]?.corners[0]?.map(Math.round), [200, 20]);
});

test('the ring has as many triangles as asked, each brighter at its first corner', () => {
    assert.equal(ringTriangles({ ...settings, count: 24 }, 1, 400, 200).length, 24);
    assert.equal(ringColor(0), 'rgb(255 149 149 / 0.78)');
    assert.equal(ringColor(1), ringColor(0));
    assert.equal(ringColor(-0.75), ringColor(0.25));
    assert.equal(ringColor(0, 1.6), 'rgb(255 184 184 / 0.78)');
});

test('the log shows a line that has every word and none after a minus, at a level and logger that are on', () => {
    const line = { level: 'info', logger: 'RHI', text: "Made device 'Editor' on D3D12" };
    const filter = (changes: Partial<LogFilter>): LogFilter => ({
        levels: new Set(['info']),
        logger: '',
        search: '',
        ...changes,
    });
    assert.ok(matchesLog(line, filter({})));
    assert.ok(matchesLog(line, filter({ logger: 'RHI', search: ' DEVICE  rhi ' })));
    assert.ok(matchesLog(line, filter({ search: '-swapchain -' })));
    assert.ok(!matchesLog(line, filter({ search: 'device -d3d12' })));
    assert.ok(!matchesLog(line, filter({ search: 'device swapchain' })));
    assert.ok(!matchesLog(line, filter({ logger: 'Renderer' })));
    assert.ok(!matchesLog(line, filter({ levels: new Set(['error']) })));
});

test('the arrows go around the tabs, and Home and End to the first and the last', () => {
    assert.equal(tabAfterKey('ArrowRight', 1, 2), 0);
    assert.equal(tabAfterKey('ArrowLeft', 0, 2), 1);
    assert.equal(tabAfterKey('Home', 1, 2), 0);
    assert.equal(tabAfterKey('End', 0, 2), 1);
    assert.equal(tabAfterKey('a', 0, 2), undefined);
});

test('the log on the page names no folder of the machine it was taken on', () => {
    assert.doesNotMatch(JSON.stringify(editorLog), /[A-Z]:[\\/]|Users|home\//);
});
