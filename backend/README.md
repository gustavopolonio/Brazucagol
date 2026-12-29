# Backend

## Tests

What is covered, and what is not, is listed in [TESTING.md](./TESTING.md). Run every command from
`backend/`. Neither suite reads the `.env` file.

### Unit tests

```sh
pnpm test
```

They run the `src/**/*.test.ts` files. No service is needed: the database and Redis are replaced by fakes.

### Integration tests

They run the `src/integrationTests/*.integration.ts` files against a real Postgres and a real Redis, and
**erase both before every test**. Use services created only for them, on spare ports:

```sh
docker run --rm -d --name brazucagol-tests-postgres -p 127.0.0.1:5633:5432 \
  -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=throwaway_tests postgres:17-alpine
docker run --rm -d --name brazucagol-tests-redis -p 127.0.0.1:6633:6379 redis:7-alpine

DATABASE_URL=postgresql://postgres@127.0.0.1:5633/throwaway_tests \
REDIS_URL=redis://127.0.0.1:6633 \
pnpm test:integration

docker stop brazucagol-tests-postgres brazucagol-tests-redis
```

Without Docker, any local `postgres` and `redis-server` on spare ports work the same way.

The command first pushes the schema of the repository to the database. To run one file, add its path:
`pnpm test:integration src/integrationTests/goalFlow.integration.ts`.

Two checks protect other data:

- Before anything else, the command refuses to run unless the database is local with a name that starts with
  `throwaway_`, and Redis is local on a port other than 6379.
- Before each test (so after the schema was pushed to the throwaway database), the test fails without erasing
  anything if Redis has data that does not come from these tests.

### Writing tests

- Stop the clock with `mock.timers.enable({ apis: ["Date"], now })`, which `useIntegrationServices` already
  does. Never wait for real time or compare with the current time.
- Expirations inside a real Redis follow the clock of its server. In integration tests, delete the key to
  end a cooldown. In unit tests, `FakeRedis` follows the stopped clock.
- Never wait for a message that may not come: use `collectPublishedMessages`, so a missing one fails at once.
- Worker modules start themselves when imported. In integration tests, import them with
  `importWithoutStartingWorker`.
