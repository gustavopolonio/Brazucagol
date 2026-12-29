import { mock } from "node:test";

// Relative paths because the mock needs the URL of the file. Call it before importing the tested module.
export function createModuleMocker(testFileUrl: string) {
  return function mockModule(relativePath: string, namedExports: Record<string, unknown>): void {
    mock.module(new URL(relativePath, testFileUrl).href, { namedExports });
  };
}
