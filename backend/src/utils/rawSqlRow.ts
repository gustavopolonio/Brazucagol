// `db.execute` skips Drizzle's column mapping, so timestamps arrive as strings.
export type RawSqlRow<Row> = {
  [Key in keyof Row]: Date extends Row[Key] ? Row[Key] | string : Row[Key];
};

export function parseRawSqlTimestamp(value: Date | string): Date {
  return new Date(value);
}

export function parseNullableRawSqlTimestamp(value: Date | string | null): Date | null {
  return value === null ? null : parseRawSqlTimestamp(value);
}
