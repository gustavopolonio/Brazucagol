/**
 * Entry point of `pnpm test:integration` (see README.md): pushes the schema to the throwaway database
 * and runs the integration tests, one file at a time because they share the services.
 */
import { spawnSync } from "node:child_process";
import { applyIntegrationTestEnvironment } from "@/integrationTests/testEnvironment";

const ALL_INTEGRATION_TESTS = "src/integrationTests/**/*.integration.ts";

function runCommand(command: string, commandArguments: string[]): void {
  const { status, error } = spawnSync(command, commandArguments, { stdio: "inherit" });

  if (error) {
    throw error;
  }

  if (status !== 0) {
    process.exit(status ?? 1);
  }
}

applyIntegrationTestEnvironment();

const requestedTestFiles = process.argv.slice(2);

runCommand("drizzle-kit", ["push", "--force", "--config", "drizzle.config.ts"]);
runCommand("tsx", [
  "--test",
  "--test-concurrency=1",
  ...(requestedTestFiles.length > 0 ? requestedTestFiles : [ALL_INTEGRATION_TESTS]),
]);
