// Pattern of a LIKE that finds the text anywhere. %, _ and \ are wildcards in LIKE, so they are escaped
// to be searched as plain text.
export function buildContainsPattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, "\\$&")}%`;
}
