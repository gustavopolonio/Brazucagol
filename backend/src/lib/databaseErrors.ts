const UNIQUE_VIOLATION_CODE = "23505";

/** The name of the unique index that refused the write, or `null` when the error is something else. */
export function getViolatedUniqueIndex(error: unknown): string | null {
  // Drizzle wraps the error of the database.
  const databaseError = error instanceof Error && error.cause ? error.cause : error;

  if (!(databaseError instanceof Error)) {
    return null;
  }

  const { code, constraint } = databaseError as Error & { code?: unknown; constraint?: unknown };

  return code === UNIQUE_VIOLATION_CODE && typeof constraint === "string" ? constraint : null;
}
