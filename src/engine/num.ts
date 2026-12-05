/**
 * The only numbers engine code may write down: geometry and unit factors, not
 * rule values. Each is marked for the coverage test's literal scan.
 */
export const BOTH_SIDES = 2; // not-a-rule: geometry (one per side)
export const PERCENT = 100; // not-a-rule: unit conversion (% to fraction)
/** Above this many services, ordering uses a greedy pass instead of trying every order. */
export const EXHAUSTIVE_ORDER_LIMIT = 8; // not-a-rule: search limit, no effect on values

export const half = (x: number): number => x / BOTH_SIDES;
export const twice = (x: number): number => x * BOTH_SIDES;
/** Whole millimetres, for comparing and showing results. */
export const mm = (x: number): number => Math.round(x);
