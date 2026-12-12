/* What the free plan includes. Every event is on the free plan for now; the paid plan
   (more events, more submissions, email updates) is on the waitlist. Safe to import in the browser. */

/** Most submissions a free event takes, whatever max the organiser set. Keeps Lineup inside Supabase's free tier. */
export const FREE_MAX_SUBMISSIONS = 500;

/** Free events send no emails (confirmations, decisions, organiser updates). Keeps Lineup inside Resend's free tier.
    The email code stays in place for the paid plan. Lineup's own waitlist alerts still send. */
export const FREE_PLAN_EMAILS = false;

/** Free events can export submissions as CSV, but importing them from a CSV comes with the paid plan. */
export const FREE_PLAN_CSV_IMPORT = false;

/** The submission cap that applies to an event: its own max, but never above the free plan's. */
export const submissionCap = (max: number | null | undefined) =>
  typeof max === 'number' && max > 0 ? Math.min(max, FREE_MAX_SUBMISSIONS) : FREE_MAX_SUBMISSIONS;
