// Step blocks: which headings become steps (only a run of h2 headings numbered 1, 2, 3 in order) and how the list is
// written around them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stepRuns, withSteps } from '../scripts/sync/steps.ts';

const titles = (body: string): string[][] =>
    stepRuns(body.split('\n')).map((run) => run.steps.map((step) => `${step.number}. ${step.title}`));

test('a run of h2 headings numbered 1, 2, 3 in order is a run of steps', () => {
    const body =
        'Intro.\n\n## 1. Declare it\n\nA.\n\n## 2. Define it\n\nB.\n\n## 3. Use it\n\nC.\n\n## Pitfalls\n\nD.\n';
    assert.deepEqual(titles(body), [['1. Declare it', '2. Define it', '3. Use it']]);
});

test('a lone "1.", numbers in another order, h3 headings and an h2 between break or make no run', () => {
    assert.deepEqual(titles('## 1. Only one\n\nText.\n\n## Other\n'), []);
    assert.deepEqual(titles('## 1. First\n\n## 3. Third\n'), []);
    assert.deepEqual(titles('## 2. Second\n\n## 3. Third\n'), []);
    assert.deepEqual(titles('### 1. First\n\n### 2. Second\n'), []);
    assert.deepEqual(titles('## 1. First\n\n## Between\n\n## 2. Second\n'), []);
});

test('headings inside a code block don’t count', () => {
    assert.deepEqual(titles('## 1. First\n\n```md\n## 2. In code\n```\n\nText.\n'), []);
    assert.deepEqual(titles('```md\n## 1. In code\n## 2. In code\n```\n'), []);
});

test('two runs on one page are two lists, and a run that ends the page closes at the end', () => {
    const body = '## 1. A\n\n## 2. B\n\n## Middle\n\n## 1. C\n\n## 2. D\n\nEnd.';
    assert.deepEqual(titles(body), [
        ['1. A', '2. B'],
        ['1. C', '2. D'],
    ]);
    const steps = withSteps(body);
    assert.equal(steps.match(/<ol class="steps">/g)?.length, 2);
    assert.match(steps, /End\.\n\n<\/li>\n<\/ol>$/);
});

test('a run becomes a list of steps, each heading keeping its number in a hidden span and its content under it', () => {
    const body = 'Intro.\n\n## 1. Declare it\n\nA.\n\n## 2. Define it\n\nB.\n\n## Pitfalls\n\nD.\n';
    assert.equal(
        withSteps(body),
        [
            'Intro.',
            '',
            '<ol class="steps">',
            '<li class="step">',
            '',
            '## <span class="step-number">1.</span> Declare it',
            '',
            'A.',
            '',
            '</li>',
            '<li class="step">',
            '',
            '## <span class="step-number">2.</span> Define it',
            '',
            'B.',
            '',
            '</li>',
            '</ol>',
            '',
            '## Pitfalls',
            '',
            'D.',
            '',
        ].join('\n'),
    );
});

test('a page without steps is unchanged', () => {
    const body = '## Steps\n\n1. One\n2. Two\n';
    assert.equal(withSteps(body), body);
});
