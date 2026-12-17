/** Discriminated result type for boundary parsers and fallible operations. */
export type Result<T, E> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

/** Constructs a successful Result. */
export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

/** Constructs a failed Result. */
export function err<E>(error: E): Result<never, E> {
  return { ok: false, error };
}

/** Exhaustiveness guard for discriminated-union switches. */
export function assertNever(value: never): never {
  throw new Error(`Unexpected exhaustive value: ${JSON.stringify(value)}`);
}

/** Runtime programmer-error assertion that narrows the checked condition. */
export function invariant(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Invariant failed: ${message}`);
  }
}
