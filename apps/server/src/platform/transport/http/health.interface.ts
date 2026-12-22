/** Something the server stands on that can say whether it answers, as the database. The health probe asks each one. */
export interface HealthIndicator {
  /** What it is called in the probe's answer, as `db`. */
  readonly key: string;
  /** What the probe says when it does not answer. */
  readonly failureMessage: string;
  /** Throws when it does not answer. */
  check(): void;
}
