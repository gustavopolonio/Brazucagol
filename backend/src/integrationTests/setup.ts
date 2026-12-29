import { applyIntegrationTestEnvironment } from "@/integrationTests/testEnvironment";

// Must be the first import of every file that reaches `@/env`, which reads the environment when loaded
applyIntegrationTestEnvironment();
