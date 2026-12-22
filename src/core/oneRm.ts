/** Estimated 1RM, Epley: weight × (1 + reps / 30). A single is the 1RM itself (Epley is defined for reps > 1). */
export const epley = (weight: number, reps: number): number => (reps === 1 ? weight : reps > 0 ? weight * (1 + reps / 30) : 0);

/** Est. 1RM records and PRs use only sets of this many reps or fewer: the formulas diverge past ~10 reps
 *  (Reynolds, Gordon & Robergs 2006: no more than 10 reps for a linear 1RM estimate). */
export const E1RM_MAX_REPS = 10;
