// Loaded before every test file (npm test): a warning or error printed during a test fails it, as the engine's tests
// fail on a log they didn't expect. The scripts return their warnings, so a test checks those as values instead. Each
// one is recorded as well as thrown, so code that catches the throw still fails its test.
import { afterEach } from 'node:test';

const unexpected: string[] = [];

for (const level of ['warn', 'error'] as const) {
    console[level] = (...values: unknown[]): never => {
        const message = `Unexpected console.${level}: ${values.map(String).join(' ')}`;
        unexpected.push(message);
        throw new Error(message);
    };
}

process.on('warning', (warning) => {
    unexpected.push(`Unexpected process warning: ${warning.message}`);
});

afterEach(() => {
    const found = unexpected.splice(0);
    if (found.length) throw new Error(found.join('\n'));
});
