// Loaded before every test file (npm test): a warning or error printed during a test fails it, as the engine's tests
// fail on a log they didn't expect. The scripts return their warnings, so a test checks those as values instead.
for (const level of ['warn', 'error'] as const) {
    console[level] = (...values: unknown[]): never => {
        throw new Error(`Unexpected console.${level}: ${values.map(String).join(' ')}`);
    };
}

process.on('warning', (warning) => {
    throw warning;
});
