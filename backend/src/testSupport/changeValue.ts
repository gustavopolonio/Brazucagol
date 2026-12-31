import { type TestContext } from "node:test";

// Changes a value of the config, or of a fake, until the end of the test.
export function changeValue<Owner extends object, Key extends keyof Owner>(
  context: TestContext,
  owner: Owner,
  key: Key,
  value: Owner[Key]
): void {
  const originalValue = owner[key];
  owner[key] = value;
  context.after(() => {
    owner[key] = originalValue;
  });
}
