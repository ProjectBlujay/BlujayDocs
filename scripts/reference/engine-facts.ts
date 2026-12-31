// What the engine's own files say about a module beyond its headers: which docs folder its pages are in
// (ai/scripts/DocMap.txt), its status (its page's front matter), and the target a game links to use it (its
// CMakeLists.txt and the install rules in cmake/Install.cmake).
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { readPageField } from '../lib/markdown.ts';
import { moduleIdOfPage } from '../lib/paths.ts';
import type { CMakeUse } from '../lib/site-index.ts';

/** Each code folder's docs folder id, from DocMap.txt's lines that name a module's docs/modules/<id>/index.md. */
export function docsIdsOf(docMapText: string): Map<string, string> {
    const ids = new Map<string, string>();
    for (const line of docMapText.split(/\r?\n/)) {
        const [folder, ...docs] = line.trim().split(/\s+/);
        const id = docs
            .map((doc) => (doc.startsWith('docs/') ? moduleIdOfPage(doc.slice(5)) : undefined))
            .find(Boolean);
        if (folder && !folder.startsWith('#') && id) ids.set(folder, id);
    }

    return ids;
}

/** The docs ids from the engine's DocMap.txt, or none if it has none. */
export function readDocsIds(engineRoot: string): Map<string, string> {
    const docMap = path.join(engineRoot, 'ai', 'scripts', 'DocMap.txt');
    return existsSync(docMap) ? docsIdsOf(readFileSync(docMap, 'utf8')) : new Map();
}

/** A module's status (Experimental, Beta or Stable) from its page's front matter, or empty. */
export function moduleStatus(engineDocs: string, id: string): string {
    return readPageField(path.join(engineDocs, 'modules', id, 'README.md'), 'status') ?? '';
}

/**
 * How a game links a module, from its folder's CMakeLists.txt: its library's alias (BLU_MODULE_GROUP and the target's
 * name, as blu_add_name_alias makes it), when the engine installs it. The install takes every library under Framework/
 * and Engine/ but those marked _BLU_NOT_INSTALLED; build tools and the Editor's modules stay out.
 */
export function cmakeUseOf(codeFolder: string, cmakeText: string): CMakeUse {
    const setups = [...cmakeText.matchAll(/blu_common_setup\(\s*(\w+)\s+PROPERTIES([\s\S]*?)\)/g)];
    const libraries = setups.filter((setup) => new RegExp(`add_library\\(\\s*${setup[1]}\\b`).test(cmakeText));
    const library = libraries[0];
    if (!library) return { installed: false, reason: 'it makes no library' };

    const name = library[1] ?? '';
    const group = /BLU_MODULE_GROUP\s+(\S+)/.exec(library[2] ?? '')?.[1];
    if (!group) return { installed: false, reason: `its library ${name} has no BLU_MODULE_GROUP` };
    if (!/^(Framework|Engine)\//.test(codeFolder)) {
        return { installed: false, reason: `the engine's install leaves out ${codeFolder.split('/')[0]}/` };
    }

    const notInstalled = new RegExp(`TARGET\\s+${name}\\s+PROPERTY\\s+_BLU_NOT_INSTALLED\\s+ON`).test(cmakeText);
    if (notInstalled) return { installed: false, reason: `${name} is built for the engine's tests only` };

    return { installed: true, target: `${group}::${name}` };
}

/** How a game links the module in a code folder of the engine. */
export function readCMakeUse(engineRoot: string, codeFolder: string): CMakeUse {
    const file = path.join(engineRoot, codeFolder, 'CMakeLists.txt');
    if (!existsSync(file)) return { installed: false, reason: `${codeFolder} has no CMakeLists.txt` };

    return cmakeUseOf(codeFolder, readFileSync(file, 'utf8'));
}
