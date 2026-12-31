export function buildRateLimitKey(limitName: string, subject: string) {
  return `rate_limit:v1:${limitName}:${subject}`;
}
