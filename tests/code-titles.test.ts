// File tabs on code blocks: which first lines name a file (the forms the engine's pages use), and how a block is
// titled and keeps the rest of its comment.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileTitleOf, withFileTitles } from '../scripts/sync/code-titles.ts';

test('a comment that opens with a path and a colon names the block’s file', () => {
    assert.deepEqual(fileTitleOf("// Inventory/InventoryLog.h: the module's one public logger. A static library"), {
        file: 'Inventory/InventoryLog.h',
        rest: "the module's one public logger. A static library",
    });
    assert.deepEqual(fileTitleOf('// Inventory/source/InventoryLog.cpp: the one definition, after the header.'), {
        file: 'Inventory/source/InventoryLog.cpp',
        rest: 'the one definition, after the header.',
    });
    assert.deepEqual(fileTitleOf('# CMakeLists.txt: the game links the module.'), {
        file: 'CMakeLists.txt',
        rest: 'the game links the module.',
    });
    assert.deepEqual(fileTitleOf('    // source/Main.cpp:'), { file: 'source/Main.cpp', rest: '' });
});

test('a comment that isn’t a file name, or code, names nothing', () => {
    assert.equal(fileTitleOf("// Why a port couldn't be read: an enum the caller can switch on."), undefined);
    assert.equal(fileTitleOf('// Note: the order matters.'), undefined);
    assert.equal(fileTitleOf('// See https://example.com: the spec.'), undefined);
    assert.equal(fileTitleOf('// Version 1.2: the first one.'), undefined);
    assert.equal(fileTitleOf('#include "Blu/Application/Application.h"'), undefined);
    assert.equal(fileTitleOf('namespace Inventory'), undefined);
});

test('a block on a file-naming comment gets its title and keeps the rest of the comment, capitalized', () => {
    const page = [
        'Before.',
        '',
        '```cpp',
        "// Inventory/InventoryLog.h: the module's one public logger. A static library",
        '// leaves the export macro empty.',
        'namespace Inventory',
        '```',
        '',
        '```cpp',
        '// Why it fails: a reason.',
        'int x;',
        '```',
    ].join('\n');
    assert.equal(
        withFileTitles(page),
        [
            'Before.',
            '',
            '```cpp title="Inventory/InventoryLog.h"',
            "// The module's one public logger. A static library",
            '// leaves the export macro empty.',
            'namespace Inventory',
            '```',
            '',
            '```cpp',
            '// Why it fails: a reason.',
            'int x;',
            '```',
        ].join('\n'),
    );
});

test('a comment that is only the file goes, indented blocks keep their indent, and a block’s own title wins', () => {
    assert.equal(
        withFileTitles('  ```cpp\n  // source/Main.cpp:\n  int main();\n  ```'),
        '  ```cpp title="source/Main.cpp"\n  int main();\n  ```',
    );
    const titled = '```cpp title="Given.h"\n// Other.h: text\n```';
    assert.equal(withFileTitles(titled), titled);
});

test('a line inside a block that only looks like an opening fence changes nothing', () => {
    const page = '```md\n```cpp\n// Inside.h: text\n```\n';
    assert.equal(withFileTitles(page), page);
});

test('a path is path characters only: no backtick, quote or backslash, and an extension is lowercase', () => {
    assert.equal(fileTitleOf('// `Inventory/Log.h`: the logger.'), undefined);
    assert.equal(fileTitleOf('// "Inventory/Log.h": the logger.'), undefined);
    assert.deepEqual(fileTitleOf('// Main.cpp: the entry point.'), { file: 'Main.cpp', rest: 'the entry point.' });
    for (const line of ['// Window.Show: shows it.', '// e.g.: an example.', '// v1.2.3: the first one.']) {
        assert.equal(fileTitleOf(line), undefined, line);
    }
});

test('the kept line keeps a ///, a # or code at its start as it is, and a comment that ends the block goes whole', () => {
    assert.equal(withFileTitles('```cpp\n/// Log.h: the logger.\n```'), '```cpp title="Log.h"\n/// The logger.\n```');
    assert.equal(
        withFileTitles('```cmake\n# CMakeLists.txt: links it.\n```'),
        '```cmake title="CMakeLists.txt"\n# Links it.\n```',
    );
    assert.equal(
        withFileTitles('```cpp\n// Log.h: m_Count is the count.\nint m_Count;\n```'),
        '```cpp title="Log.h"\n// m_Count is the count.\nint m_Count;\n```',
    );
    assert.equal(withFileTitles('```cpp\n// Log.h:'), '```cpp title="Log.h"');
});

test('tilde, longer and list-item fences are titled, and a shorter fence inside a longer one closes nothing', () => {
    assert.equal(withFileTitles('~~~cpp\n// a/b.h: the x\n~~~'), '~~~cpp title="a/b.h"\n// The x\n~~~');
    assert.equal(
        withFileTitles('1. Then:\n\n   ```cpp\n   // a/b.h: the x\n   ```'),
        '1. Then:\n\n   ```cpp title="a/b.h"\n   // The x\n   ```',
    );
    assert.equal(withFileTitles('- ```cpp\n  // a/b.h:\n  ```'), '- ```cpp title="a/b.h"\n  ```');
    const nested = '````md\n```\n```cpp\n// Inside.h: text\n```\n````';
    assert.equal(withFileTitles(nested), nested);
});
