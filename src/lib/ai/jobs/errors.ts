/**
 * Typed failures for starting an AI job.
 *
 * Living in their own module (no imports) keeps `store.ts`, `budget.ts` and the
 * route handlers from importing each other in a cycle, and lets a route map a
 * failure to a status without matching on message text.
 */

/** Another run is already queued or running for this user. */
export class ActiveJobExistsError extends Error {
  /** The job that holds the slot, when it could be identified. */
  readonly jobId: string | null;

  constructor(jobId: string | null = null) {
    super("A run is already in progress. Wait for it to finish, then try again.");
    this.name = "ActiveJobExistsError";
    this.jobId = jobId;
  }
}

/** The account has spent its daily AI budget. */
export class AiBudgetExceededError extends Error {
  readonly reason: "jobs" | "items";

  constructor(reason: "jobs" | "items") {
    super(
      reason === "jobs"
        ? "You've started the maximum number of AI runs for today. Try again tomorrow."
        : "You've reached today's AI bookmark budget. Try again tomorrow.",
    );
    this.name = "AiBudgetExceededError";
    this.reason = reason;
  }
}

/** The job row exists but the run could not be handed to the workflow runtime. */
export class JobStartError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JobStartError";
  }
}
