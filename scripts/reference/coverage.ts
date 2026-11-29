// How much of each module's public API has a doc comment, counted by kind, for each class and for the module as a
// whole, with the list of what has none. Deleted functions (copy constructors and the like) aren't counted.

import { child, type XmlNode } from '../lib/xml.ts';
import { hasText } from './describe.ts';
import { type ModuleModel, memberAnchors, type Target, textOfChild } from './model.ts';

/** The kinds of declaration coverage counts. */
export const coverageKinds = ['classes', 'functions', 'data', 'types', 'enums', 'macros'] as const;
export type CoverageKind = (typeof coverageKinds)[number];

/** How many declarations of a kind there are, and how many have a doc comment. */
export interface Tally {
    readonly documented: number;
    readonly total: number;
}

export type Tallies = Readonly<Record<CoverageKind, Tally>>;

/** A declaration without a doc comment, with where its entry is. */
export interface MissingDeclaration {
    readonly label: string;
    readonly target: Target | undefined;
}

/** A class's coverage: its own description (as "classes") and its members by kind. */
export interface ClassCoverage {
    readonly display: string;
    readonly route: string;
    readonly tallies: Tallies;
}

/** A module's coverage, its classes' and its own namespace-level declarations' together. */
export interface ModuleCoverage {
    readonly tallies: Tallies;
    readonly classes: readonly ClassCoverage[];
    readonly missing: readonly MissingDeclaration[];
}

/** Whether a function is deleted (`= delete`). */
export function isDeleted(member: XmlNode): boolean {
    return member.attributes.kind === 'function' && /=\s*delete$/.test(textOfChild(member, 'argsstring'));
}

/** Whether a declaration has a doc comment. */
export function isDocumented(declaration: XmlNode): boolean {
    return hasText(child(declaration, 'briefdescription')) || hasText(child(declaration, 'detaileddescription'));
}

/** The kind coverage counts a member as. */
export function coverageKindOf(member: XmlNode): CoverageKind {
    switch (member.attributes.kind) {
        case 'function':
            return 'functions';
        case 'variable':
            return 'data';
        case 'enum':
            return 'enums';
        case 'define':
            return 'macros';
        default:
            return 'types';
    }
}

const zero: Tally = { documented: 0, total: 0 };

function emptyTallies(): Record<CoverageKind, Tally> {
    return { classes: zero, functions: zero, data: zero, types: zero, enums: zero, macros: zero };
}

/** The sum of tallies. */
export function addTallies(list: readonly Tallies[]): Tallies {
    const sum = emptyTallies();
    for (const tallies of list) {
        for (const kind of coverageKinds) {
            sum[kind] = {
                documented: sum[kind].documented + tallies[kind].documented,
                total: sum[kind].total + tallies[kind].total,
            };
        }
    }

    return sum;
}

/** The documented and total counts of all kinds together. */
export function overall(tallies: Tallies): Tally {
    return {
        documented: coverageKinds.reduce((sum, kind) => sum + tallies[kind].documented, 0),
        total: coverageKinds.reduce((sum, kind) => sum + tallies[kind].total, 0),
    };
}

/** A tally as a whole percent; nothing to count is fully covered. */
export function percentOf(tally: Tally): number {
    return tally.total === 0 ? 100 : Math.floor((tally.documented / tally.total) * 100);
}

interface Counted {
    readonly declaration: XmlNode;
    readonly kind: CoverageKind;
    readonly label: string;
    readonly target: Target | undefined;
}

function tally(items: readonly Counted[]): { tallies: Tallies; missing: MissingDeclaration[] } {
    const tallies = emptyTallies();
    const missing: MissingDeclaration[] = [];
    for (const item of items) {
        if (isDeleted(item.declaration)) continue;

        const documented = isDocumented(item.declaration);
        tallies[item.kind] = {
            documented: tallies[item.kind].documented + (documented ? 1 : 0),
            total: tallies[item.kind].total + 1,
        };
        if (!documented) missing.push({ label: item.label, target: item.target });
    }

    return { tallies, missing };
}

/** A module's coverage. */
export function moduleCoverage(module: ModuleModel): ModuleCoverage {
    const classes = module.classes.map((item) => {
        const anchors = memberAnchors(item.members);
        const counted: Counted[] = [
            {
                declaration: item.compound,
                kind: 'classes',
                label: item.display,
                target: { route: item.route, anchor: '' },
            },
            ...item.members.map((member) => ({
                declaration: member,
                kind: coverageKindOf(member),
                label: `${item.display}::${textOfChild(member, 'name')}`,
                target: { route: item.route, anchor: anchors.get(member.attributes.id ?? '') ?? '' },
            })),
        ];
        return { item, ...tally(counted) };
    });

    const indexAnchors = memberAnchors([...module.typedefs, ...module.variables, ...module.macros]);
    const ownName = (name: string): string => name.replace(/^Blu::/, '');
    const own = tally([
        ...module.enums.map((item) => ({
            declaration: item.declaration,
            kind: 'enums' as const,
            label: ownName(item.name),
            target: { route: item.route, anchor: '' },
        })),
        ...module.functionGroups.flatMap((group) => {
            const anchors = memberAnchors(group.overloads);
            return group.overloads.map((overload) => ({
                declaration: overload,
                kind: 'functions' as const,
                label: `${ownName(group.name)}()`,
                target: { route: group.route, anchor: anchors.get(overload.attributes.id ?? '') ?? '' },
            }));
        }),
        ...[...module.typedefs, ...module.variables, ...module.macros].map((member) => ({
            declaration: member,
            kind: coverageKindOf(member),
            label:
                member.attributes.kind === 'define'
                    ? textOfChild(member, 'name')
                    : ownName(textOfChild(member, 'qualifiedname')),
            target: { route: module.route, anchor: indexAnchors.get(member.attributes.id ?? '') ?? '' },
        })),
    ]);

    return {
        tallies: addTallies([...classes.map((item) => item.tallies), own.tallies]),
        classes: classes.map(({ item, tallies }) => ({ display: item.display, route: item.route, tallies })),
        missing: [...classes.flatMap((item) => item.missing), ...own.missing],
    };
}
