// How hard the tests let the designer look. No time limits: the same
// machine-independent answer every run.
export const FULL = { tries: 6000, timeBudgetMs: Infinity };
/** Enough to exercise every rule on hundreds of random sites. */
export const QUICK = { tries: 200, timeBudgetMs: Infinity };
