// The names a docs page may write for a documented declaration, each with its entry, for the sync's first-mention
// links: a qualified name ("Blu::Window", "Window::Show"), the name without Blu::, and a short name only when one
// declaration has it. A member's or an enum value's bare name never links, but it makes a short name it shares
// ambiguous: on a page about HandlePool, `Find` means its member, not a free function of another module.
import type { SymbolTarget } from '../lib/site-index.ts';
import { childrenOf } from '../lib/xml.ts';
import { lastPart, type ModuleModel, memberAnchors, type Target, textOfChild, withoutTemplate } from './model.ts';

interface Candidate {
    /** What the name stands for: two candidates with one identity (a function's overloads) are one declaration. */
    readonly identity: string;
    readonly target: Target;
}

/** Each unambiguous name of a class, member, enum, function or macro, and its entry. */
export function symbolsOf(modules: readonly ModuleModel[]): Record<string, SymbolTarget> {
    const candidates = new Map<string, Candidate[]>();
    const add = (names: readonly string[], identity: string, target: Target): void => {
        for (const name of new Set(names.map(withoutTemplate))) {
            if (name) candidates.set(name, [...(candidates.get(name) ?? []), { identity, target }]);
        }
    };
    const withoutBlu = (name: string): string => name.replace(/^Blu::/, '');
    const memberNames = new Set<string>();

    for (const module of modules) {
        for (const item of module.classes) {
            add([item.name, withoutBlu(item.name), item.display, lastPart(item.name)], item.name, {
                route: item.route,
                anchor: '',
            });
            const anchors = memberAnchors(item.members);
            const className = withoutTemplate(lastPart(item.name));
            for (const member of item.members) {
                const name = textOfChild(member, 'name');
                // A constructor's or destructor's name is its class's, which the class already stands for.
                if (name !== className && !name.startsWith('~')) memberNames.add(name);
                for (const value of childrenOf(member, 'enumvalue')) memberNames.add(textOfChild(value, 'name'));
                if (member.attributes.kind !== 'function' && member.attributes.kind !== 'variable') continue;

                const target = { route: item.route, anchor: anchors.get(member.attributes.id ?? '') ?? '' };
                add(
                    [`${item.name}::${name}`, `${withoutBlu(item.name)}::${name}`, `${item.display}::${name}`],
                    `${item.name}::${name}`,
                    target,
                );
            }
        }

        for (const item of module.enums) {
            for (const value of childrenOf(item.declaration, 'enumvalue')) memberNames.add(textOfChild(value, 'name'));
            add([item.name, withoutBlu(item.name), lastPart(item.name)], item.name, { route: item.route, anchor: '' });
        }

        for (const group of module.functionGroups) {
            add([group.name, withoutBlu(group.name), lastPart(group.name)], group.name, {
                route: group.route,
                anchor: '',
            });
        }

        const macroAnchors = memberAnchors([...module.typedefs, ...module.variables, ...module.macros]);
        for (const macro of module.macros) {
            const name = textOfChild(macro, 'name');
            add([name], name, { route: module.route, anchor: macroAnchors.get(macro.attributes.id ?? '') ?? '' });
        }
    }

    const symbols: Record<string, SymbolTarget> = {};
    for (const [name, found] of candidates) {
        const first = found[0];
        if (first && !memberNames.has(name) && found.every((candidate) => candidate.identity === first.identity))
            symbols[name] = first.target;
    }

    return symbols;
}
