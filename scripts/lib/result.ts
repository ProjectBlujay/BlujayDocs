// What a function that can fail returns: its value, or a sentence that says what went wrong and what to do. Only a
// script's top level ends a run on an error (scripts/lib/run.ts).

/** The value a function made, or why it couldn't make it. */
export type Result<T, E = string> =
    | { readonly ok: true; readonly value: T }
    | { readonly ok: false; readonly error: E };

/** A success holding its value. */
export function ok<T>(value: T): Result<T, never> {
    return { ok: true, value };
}

/** A failure holding its error. */
export function fail<E>(error: E): Result<never, E> {
    return { ok: false, error };
}
