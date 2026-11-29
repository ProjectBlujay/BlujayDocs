// The reference: modules from Doxygen's groups, the public-API filter, coverage, the "Not documented yet" note, the
// Deprecated label, the names pages may link, and what the engine's CMake says about linking a module.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleCoverage, overall } from '../scripts/reference/coverage.ts';
import { threadSafeFilter } from '../scripts/reference/doxygen.ts';
import { cmakeUseOf, docsIdsOf } from '../scripts/reference/engine-facts.ts';
import { loadModel, type ReferenceModel } from '../scripts/reference/model.ts';
import {
    classPage,
    coveragePage,
    type ModulePages,
    moduleIndexPage,
    type PageContext,
} from '../scripts/reference/pages.ts';
import { symbolsOf } from '../scripts/reference/symbols.ts';
import { doxygenFixtures } from './helpers.ts';

function fixtureModel(): ReferenceModel {
    const model = loadModel(doxygenFixtures, new Map([['Engine/Widgets/', 'widgets']]));
    assert.ok(model.ok, model.ok ? '' : model.error);
    return model.value;
}

function widgets(model: ReferenceModel): ModulePages {
    const module = model.modules.find((item) => item.id === 'widgets');
    assert.ok(module);
    return { module, status: 'Beta', hasManual: false, coverage: moduleCoverage(module) };
}

function context(model: ReferenceModel): PageContext {
    return {
        engineRoot: 'C:/engine',
        targets: model.targets,
        uses: [],
        sourceUrl: '',
        editUrl: '',
        lastChanges: new Map(),
    };
}

test('each Doxygen group is a module, its id from the docs map or else the group, and an unknown one is reported', () => {
    const model = fixtureModel();
    assert.deepEqual(
        model.modules.map((module) => [module.id, module.title, module.codeFolder]),
        [
            ['widgets', 'Widgets', 'Engine/Widgets/'],
            ['mystery', 'Mystery', 'Engine/Mystery/'],
        ],
    );
    assert.deepEqual(model.warnings, [
        "Module Widgets (Doxygen group Widgets) isn't in scripts/lib/domains.ts: it goes under Other.",
        "Module Mystery (Doxygen group Mystery) isn't in scripts/lib/domains.ts: it goes under Other.",
    ]);
});

test('only the public API is kept: no Private or Detail namespace, no private member, no macro use read as a function', () => {
    const module = widgets(fixtureModel()).module;
    assert.deepEqual(
        module.classes.map((item) => [item.name, item.display, item.route]),
        [
            ['Blu::Widgets::Button', 'Button', 'modules/widgets/reference/classes/button'],
            ['Blu::Widgets::Button::Desc', 'Button::Desc', 'modules/widgets/reference/classes/button-desc'],
        ],
    );
    assert.deepEqual(
        module.functionGroups.map((group) => group.name),
        ['Blu::Widgets::MakeButton'],
    );
    assert.deepEqual(
        module.macros.map((macro) => macro.attributes.id),
        ['_button_8h_1_press_all'],
    );
    assert.equal(
        module.classes[0]?.members.some((member) => member.attributes.prot !== 'public'),
        false,
    );
    assert.deepEqual(
        module.namespaces.map((namespace) => namespace.name),
        ['Blu::Widgets'],
    );
});

test('coverage counts by kind, leaves deleted functions out and lists what has no comment', () => {
    const coverage = widgets(fixtureModel()).coverage;
    assert.deepEqual(coverage.tallies, {
        classes: { documented: 1, total: 2 },
        functions: { documented: 3, total: 4 },
        data: { documented: 0, total: 1 },
        types: { documented: 0, total: 0 },
        enums: { documented: 0, total: 0 },
        macros: { documented: 1, total: 1 },
    });
    assert.deepEqual(overall(coverage.tallies), { documented: 5, total: 8 });
    assert.deepEqual(
        coverage.missing.map((item) => item.label),
        ['Button::Release', 'Button::Desc', 'Button::Desc::Label'],
    );
});

test('a class page marks what has no comment quietly, what is deprecated, and deleted functions', () => {
    const model = fixtureModel();
    const pages = widgets(model);
    const button = pages.module.classes[0];
    assert.ok(button);

    const page = classPage(button, pages, context(model));
    assert.match(
        page,
        /^---\ntitle: "Blu::Widgets::Button"\ndescription: "A button that can be pressed\."\nstatus: "Beta"\n/,
    );
    assert.match(page, /\| \[`Release`\]\(#m-release\) \| <span class="undocumented">Not documented yet<\/span> \|/);
    assert.match(
        page,
        /### `Release`\n\n```cpp\nvoid Release\(\);\n```\n\n<p class="undocumented-callout">Not documented yet\. Add a <code>\/\/\/<\/code> comment above its declaration in <code>Engine\/Widgets\/include\/Blu\/Widgets\/Button\.h<\/code>\.<\/p>/,
    );
    assert.match(
        page,
        /\| \[`Click`\]\(#m-click\) \| <span class="badge-deprecated">Deprecated<\/span> Clicks the button\. \|/,
    );
    assert.match(page, /:::caution\[Deprecated\]\nDeprecated: it will be removed in a later version/);
    assert.match(page, /\| \[`Button`\]\(#m-button\) \| Deleted\. \|/);
    assert.match(page, /```cpp\n#include "Blu\/Widgets\/Button\.h"\n```/);
});

test('a module\u2019s index links its coverage on the coverage page, which puts the biggest gap first', () => {
    const model = fixtureModel();
    const pages = widgets(model);
    assert.match(
        moduleIndexPage(pages, context(model)),
        /\*\*\[Coverage\]\(\.\.\/\.\.\/\.\.\/reference\/coverage\/#module-widgets\):\*\* 5 of 8/,
    );

    const mystery = model.modules.find((module) => module.id === 'mystery');
    assert.ok(mystery);
    const page = coveragePage([
        { module: mystery, status: '', hasManual: false, coverage: moduleCoverage(mystery) },
        pages,
    ]);
    assert.ok(page.indexOf('module-widgets') < page.indexOf('module-mystery'));
    assert.match(
        page,
        /\| \[`Button`\]\(\.\.\/\.\.\/modules\/widgets\/reference\/classes\/button\/\) \| Widgets \| 1\/1 \| 2\/3 \|/,
    );
});

test('the names pages may link: qualified always, short only when one declaration has it', () => {
    const symbols = symbolsOf(fixtureModel().modules);
    assert.deepEqual(symbols['Blu::Widgets::Button'], {
        route: 'modules/widgets/reference/classes/button',
        anchor: '',
    });
    assert.deepEqual(symbols.Button, { route: 'modules/widgets/reference/classes/button', anchor: '' });
    assert.deepEqual(symbols['Button::Press'], {
        route: 'modules/widgets/reference/classes/button',
        anchor: 'm-press',
    });
    assert.deepEqual(symbols.BLU_PRESS_ALL, { route: 'modules/widgets/reference', anchor: 'm-blu-press-all' });
    assert.equal(symbols.Impl, undefined);
});

test('how a game links a module comes from its CMakeLists.txt, and only installed libraries have a target', () => {
    const library =
        'add_library(Tick STATIC a.cpp)\nblu_common_setup(Tick PROPERTIES\n        BLU_MODULE_GROUP Blujay::Engine\n)\n';
    assert.deepEqual(cmakeUseOf('Engine/Tick/', library), { installed: true, target: 'Blujay::Engine::Tick' });
    assert.deepEqual(cmakeUseOf('Tools/ToolSupport/', library.replaceAll('Tick', 'ToolSupport')), {
        installed: false,
        reason: "the engine's install leaves out Tools/",
    });

    const testOnly = `${library}set_property(TARGET Tick PROPERTY _BLU_NOT_INSTALLED ON)\n`;
    assert.deepEqual(cmakeUseOf('Engine/Tick/', testOnly), {
        installed: false,
        reason: "Tick is built for the engine's tests only",
    });
    assert.deepEqual(cmakeUseOf('Engine/X/', 'add_executable(X a.cpp)\n'), {
        installed: false,
        reason: 'it makes no library',
    });
});

test('the docs map gives each code folder its module\u2019s docs folder', () => {
    const docMap =
        '# comment\nEngine/BluImGui/ ai/reference/bluimgui.md docs/modules/blu-imgui/index.md\nEngine/Tick/ ai/reference/tick.md docs/modules/application/guides/use-it-with-tick.md\n';
    assert.deepEqual([...docsIdsOf(docMap)], [['Engine/BluImGui/', 'blu-imgui']]);
});

test('the engine\u2019s filter is made safe for many threads, and reports when it can\u2019t be', () => {
    const patched = threadSafeFilter('a\nstring(SHA1 name "${path}")\nb\n');
    assert.equal(patched.threadSafe, true);
    assert.match(
        patched.text,
        /string\(SHA1 name "\$\{path\}"\)\nstring\(RANDOM LENGTH 16 salt\)\nstring\(APPEND name "-\$\{salt\}"\)/,
    );
    assert.equal(threadSafeFilter('nothing to patch').threadSafe, false);
});
