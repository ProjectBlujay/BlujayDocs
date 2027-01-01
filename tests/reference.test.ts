// The reference: modules from Doxygen's groups, the public-API filter, coverage, the "Not documented yet" note, the
// Deprecated label, the names pages may link, operator addresses, "Used in", and what the engine's CMake says about
// linking a module.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { moduleCoverage, overall } from '../scripts/reference/coverage.ts';
import { runDoxygen, threadSafeFilter } from '../scripts/reference/doxygen.ts';
import { cmakeUseOf, docsIdsOf } from '../scripts/reference/engine-facts.ts';
import {
    loadModel,
    outsideHeaderWarnings,
    type ReferenceModel,
    slugify,
    textOfChild,
    withoutTemplate,
} from '../scripts/reference/model.ts';
import {
    classPage,
    cleanType,
    coveragePage,
    functionPage,
    type ModulePages,
    moduleIndexPage,
    type PageContext,
} from '../scripts/reference/pages.ts';
import { cardsOf, symbolsOf } from '../scripts/reference/symbols.ts';
import { namesIn, pageUse, type Use, usedInSection } from '../scripts/reference/uses.ts';
import { doxygenFixtures, temporaryFolder, testSettings } from './helpers.ts';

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
        symbols: symbolsOf(model.modules),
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
        /^---\ntitle: "Blu::Widgets::Button"\ndescription: "A button that can be pressed\."\nexcerpt: true\nstatus: "Beta"\n/,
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

test('a short name a member or an enum value shares never links; a constructor doesn\u2019t count', () => {
    const model = fixtureModel();
    const press = { name: 'Blu::Widgets::Press', overloads: [], route: 'modules/widgets/reference/functions/press' };
    const modules = model.modules.map((module) =>
        module.id === 'widgets' ? { ...module, functionGroups: [...module.functionGroups, press] } : module,
    );
    const symbols = symbolsOf(modules);
    assert.equal(symbols.Press, undefined);
    assert.deepEqual(symbols['Widgets::Press'], { route: press.route, anchor: '' });
    assert.deepEqual(symbols.Button, { route: 'modules/widgets/reference/classes/button', anchor: '' });
});

test('each operator has its own address, and an operator\u2019s < isn\u2019t a template\u2019s', () => {
    assert.equal(slugify('Blu::Math::operator+'), 'math-operator-plus');
    assert.equal(slugify('Blu::Math::operator=='), 'math-operator-eq-eq');
    assert.equal(slugify('Blu::Math::operator<<'), 'math-operator-lt-lt');
    assert.equal(slugify('Blu::Math::operator[]'), 'math-operator-index');
    assert.equal(slugify('Blu::Math::operator bool'), 'math-operator-bool');
    assert.equal(withoutTemplate('Blu::Math::operator<='), 'Blu::Math::operator<=');
    assert.equal(withoutTemplate('Blu::Span<T>'), 'Blu::Span');
    assert.equal(withoutTemplate('Vec<T>::operator<'), 'Vec');
});

test('"Used in" looks for a shared short name only with its scope', () => {
    const model = fixtureModel();
    const pages = widgets(model);
    const makeButton = pages.module.functionGroups[0];
    assert.ok(makeButton);

    // Press is a member of Button too, so a page that writes another module's Press isn't a use of this one.
    const press = { ...makeButton, name: 'Blu::Widgets::Press', route: 'modules/widgets/reference/functions/press' };
    const uses = [
        pageUse('guides/files.md', '# Files\n\n`FileSystem::Press` presses a file.\n'),
        pageUse('guides/widgets.md', '# Widgets\n\n```cpp\nBlu::Widgets::Press();\n```\n'),
    ];
    const page = functionPage(press, pages, { ...context(model), uses });
    assert.match(page, /## Used in\n\n- \[Widgets\]\(\.\.\/\.\.\/\.\.\/\.\.\/\.\.\/guides\/widgets\/\)$/m);
    assert.doesNotMatch(page, /Files/);

    // MakeButton is the only declaration of its name, so its short name is enough.
    const short = functionPage(makeButton, pages, {
        ...context(model),
        uses: [pageUse('guides/start.md', '# Start\n\nCall `MakeButton`.\n')],
    });
    assert.match(short, /- \[Start\]/);
});

test('a code mention gives every run of its qualified parts, a destructor\u2019s ~ kept', () => {
    assert.deepEqual([...namesIn('A::B::~C')].sort(), ['A', 'A::B', 'A::B::~C', 'B', 'B::~C', '~C']);
});

test('a page\u2019s use takes its title and the names in its code blocks and inline code, not its prose', () => {
    const use = pageUse(
        'modules/application/README.md',
        '---\ntitle: Application\n---\n\nThe Window class: `Window::Show`.\n\n```cpp\nauto app = Application();\n```\n',
    );
    assert.equal(use.kind, 'page');
    assert.equal(use.kind === 'page' ? use.route : '', 'modules/application');
    assert.equal(use.kind === 'page' ? use.title : '', 'Application');
    assert.ok(use.names.has('Window::Show') && use.names.has('Application'));
    assert.equal(use.names.has('class'), false);
});

test('"Used in" links each page and names each demo, and is empty when nothing names the declaration', () => {
    const uses: Use[] = [
        { kind: 'page', title: 'Guide', route: 'modules/application/guides/guide', names: new Set(['Window']) },
        { kind: 'demo', repoPath: 'Demos/Application/Hello/source/Main.cpp', names: new Set(['Window']) },
    ];
    const route = 'modules/application/reference/classes/window';
    assert.equal(
        usedInSection('Window', uses, route, ''),
        '## Used in\n\n- [Guide](../../../guides/guide/)\n- Demo: `Demos/Application/Hello/source/Main.cpp`',
    );
    assert.equal(usedInSection('Nothing', uses, route, ''), '');
});

test('a header none of whose declarations reached a module stops the run, read without its marks or as empty', (test) => {
    const folder = temporaryFolder(test);
    const header = (name: string): string => path.join(folder, 'Engine', 'Gauges', 'include', `${name}.h`);
    mkdirSync(path.dirname(header('Empty')), { recursive: true });
    writeFileSync(header('Empty'), '#pragma once\n\nnamespace Blu::Gauges\n{\n    struct Gone;\n}\n');
    writeFileSync(header('Macros'), '#pragma once\n');
    const compounds: [kind: string, name: string, file: string, content: string][] = [
        ['group', 'Module_Gauges', '', '<title>Gauges</title><innerclass refid="Dial" prot="public">Dial</innerclass>'],
        ['class', 'Blu::Gauges::Dial', header('Dial'), ''],
        ['class', 'Blu::Dial', header('Dial'), ''],
        ['struct', 'Blu::Gauges::Lost', header('Lost'), ''],
        ['struct', 'Blu::Gauges::Private::Hidden', header('Hidden'), ''],
        ['file', 'Empty.h', header('Empty'), ''],
        ['file', 'Macros.h', header('Macros'), ''],
    ];
    // Doxygen's XML of those: an index, and a file for each. Blu::Dial is another name for the class the group has.
    const write = (kept: typeof compounds): void => {
        const refid = (name: string): string => (name === 'Blu::Gauges::Dial' ? 'Dial' : name.replace(/\W+/g, '_'));
        const entries = kept.map(
            ([kind, name]) => `<compound refid="${refid(name)}" kind="${kind}"><name>${name}</name></compound>`,
        );
        writeFileSync(path.join(folder, 'index.xml'), `<doxygenindex>${entries.join('')}</doxygenindex>`);
        for (const [kind, name, file, content] of kept) {
            const text =
                `<doxygen><compounddef kind="${kind}"><compoundname>${name}</compoundname>${content}` +
                `<location file="${file.replaceAll('\\', '/')}" line="1"/></compounddef></doxygen>`;
            writeFileSync(path.join(folder, `${refid(name)}.xml`), text);
        }
    };

    write(compounds);
    const misread = loadModel(folder, new Map());
    assert.match(
        misread.ok ? '' : misread.error,
        /^Doxygen misread these headers, .*: Engine\/Gauges\/include\/Empty\.h, Engine\/Gauges\/include\/Lost\.h\. /,
    );

    write(compounds.filter(([, name]) => !/Lost|Empty/.test(name)));
    const whole = loadModel(folder, new Map());
    assert.ok(whole.ok, whole.ok ? '' : whole.error);
});

test('a missing engine file is a failure, not a crash', (test) => {
    const run = runDoxygen(testSettings(temporaryFolder(test)));
    assert.equal(run.ok, false);
    assert.match(run.ok ? '' : run.error, /ModuleGroups\.cmake or .*Doxyfile: set BLUJAY_ENGINE/);
});

test('each entry a name leads to has a hover card: its signature, its brief as plain text and its module', () => {
    const cards = cardsOf(fixtureModel().modules);
    assert.deepEqual(cards['modules/widgets/reference/classes/button#'], {
        signature: 'class Blu::Widgets::Button',
        brief: 'A button that can be pressed.',
        module: 'Widgets',
    });
    assert.deepEqual(cards['modules/widgets/reference/classes/button#m-press'], {
        signature: 'void Press();',
        brief: 'Presses the button.',
        module: 'Widgets',
    });
    assert.equal(
        cards['modules/widgets/reference#m-blu-press-all']?.signature,
        '#define BLU_PRESS_ALL(Buttons) PressAll(Buttons)',
    );
    const makeButton = Object.entries(cards).find(([key]) => key.includes('/functions/'));
    assert.equal(makeButton?.[1].signature, 'Result<Button> MakeButton(const Button::Desc& Desc);');
});

test('a type reads as the engine writes it: no spaces inside brackets, & and * on the type, a name after them', () => {
    const types: [string, string][] = [
        ['Result< T > &', 'Result<T>&'],
        ['const Desc &Desc', 'const Desc& Desc'],
        ['Foo *Bar', 'Foo* Bar'],
        ['T &&Name', 'T&& Name'],
        ['a->b', 'a->b'],
        ['void(*)(int)', 'void(*)(int)'],
    ];
    for (const [type, cleaned] of types) assert.equal(cleanType(type), cleaned, type);
});

test('a function defined per platform takes its header, include line and links from its declaration', () => {
    const model = loadModel(
        path.join(doxygenFixtures, '..', 'doxygen-platform'),
        new Map([['Engine/Gauges/', 'gauges']]),
    );
    assert.ok(model.ok, model.ok ? '' : model.error);
    const module = model.value.modules[0];
    assert.ok(module);
    const pages: ModulePages = { module, status: '', hasManual: false, coverage: moduleCoverage(module) };
    const links = {
        ...context(model.value),
        sourceUrl: 'https://code.example/blob/main',
        editUrl: 'https://code.example/edit/main',
    };
    const [uptime, sensor] = module.functionGroups;
    assert.ok(uptime && sensor);

    const page = functionPage(uptime, pages, links);
    assert.match(page, /```cpp\n#include "Blu\/Gauges\/Gauges\.h"\n```/);
    assert.match(
        page,
        /\*\*Header:\*\* \[`Engine\/Gauges\/include\/Blu\/Gauges\/Gauges\.h`\]\(https:\/\/code\.example\/blob\/main\/Engine\/Gauges\/include\/Blu\/Gauges\/Gauges\.h#L34\)/,
    );
    assert.match(
        page,
        /\neditUrl: "https:\/\/code\.example\/edit\/main\/Engine\/Gauges\/include\/Blu\/Gauges\/Gauges\.h"\n/,
    );
    assert.doesNotMatch(page, /LinuxGauges/);

    // Without a source browser, the header reads as code text, without the line.
    assert.match(
        functionPage(uptime, pages, context(model.value)),
        /\*\*Header:\*\* `Engine\/Gauges\/include\/Blu\/Gauges\/Gauges\.h`/,
    );
});

test('a declaration Doxygen only places in a source file names no header, and the run warns of it', () => {
    const model = loadModel(
        path.join(doxygenFixtures, '..', 'doxygen-platform'),
        new Map([['Engine/Gauges/', 'gauges']]),
    );
    assert.ok(model.ok);
    const module = model.value.modules[0];
    const sensor = module?.functionGroups[1];
    assert.ok(module && sensor);

    const page = functionPage(
        sensor,
        { module, status: '', hasManual: false, coverage: moduleCoverage(module) },
        context(model.value),
    );
    assert.doesNotMatch(page, /Header:|#include|WindowsGauges/);
    assert.deepEqual(outsideHeaderWarnings(module), [
        'Gauges: One declaration is declared outside a public header, so its page names no header: ' +
            'Blu::Gauges::ReadSensor (Engine/Gauges/source/Platform/Windows/WindowsGauges.cpp:12).',
    ]);
});

test('a type only defined in a .cpp (a pimpl State its header declares as private) is no public API', () => {
    const model = loadModel(
        path.join(doxygenFixtures, '..', 'doxygen-platform'),
        new Map([['Engine/Gauges/', 'gauges']]),
    );
    assert.ok(model.ok);
    const module = model.value.modules[0];
    assert.ok(module);

    assert.deepEqual(
        module.classes.map((item) => item.name),
        ['Blu::Gauges::Dial'],
    );
    assert.deepEqual(
        module.classes[0]?.members.map((member) => textOfChild(member, 'name')),
        ['Read'],
    );
    assert.equal(model.value.targets.has('struct_blu_1_1_gauges_1_1_dial_1_1_state'), false);
    assert.equal(moduleCoverage(module).tallies.classes.total, 1);
    assert.equal(
        Object.keys(symbolsOf([module])).some((name) => name.includes('State')),
        false,
    );
    assert.equal(
        Object.keys(cardsOf([module])).some((key) => key.includes('state')),
        false,
    );

    // What's left outside include/ is a real gap, and still warned of.
    assert.equal(outsideHeaderWarnings(module).length, 1);
    assert.doesNotMatch(outsideHeaderWarnings(module)[0] ?? '', /State/);
});
