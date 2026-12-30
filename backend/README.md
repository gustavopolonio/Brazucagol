# Backend

## Deploy

### Production mode

The API and the workers run in production mode when `NODE_ENV` is `production` **and when it is not set**.
In that mode `BETTER_AUTH_URL` and `TRUSTED_PROXIES` are required, and the login rate limit is on. To run
outside production, set `NODE_ENV=development`, as `.env.example` does.

### Listen address

`HOST` is the address the API listens on: `localhost` (the default) or an IP.

| Setup                     | Value                                                             |
| ------------------------- | ----------------------------------------------------------------- |
| Proxy in the same machine | `127.0.0.1`, with the same address in the proxy                   |
| Proxy in another machine  | The IP of this machine in the private network, such as `10.0.0.4` |
| API in a container        | `0.0.0.0` (`::` for IPv6), every network of the container         |

With `localhost` the API answers on `127.0.0.1` and on `::1`, but the real-time connection (Socket.IO) only fully
works on one of them, the first that the machine gives for that name. Behind a proxy, set the address.

With any value other than these local ones, other machines can reach the API directly, over plain HTTP. Only use
one with a proxy in front of the API and a firewall (or a private container network) that lets nothing but
the proxy reach the port.

### Reverse proxy

The login rate limit counts the requests of each client IP. Behind a proxy, the API only knows that IP from
the `X-Forwarded-For` header, and it only believes the header when the connection comes from an address in
`TRUSTED_PROXIES`. From any other address the header is ignored and the address of the connection counts.

`TRUSTED_PROXIES` is required with `NODE_ENV=production` (the API and the workers do not start without it):

| Setup                                        | Value                                                   |
| -------------------------------------------- | ------------------------------------------------------- |
| Proxy in the same machine                    | `loopback`                                              |
| Proxy in another machine or container        | Its IP or CIDR range, for example `10.0.0.5`            |
| More than one proxy (a CDN and nginx)        | All of them, separated by commas, with the CDN ranges   |
| No proxy                                     | Empty (`TRUSTED_PROXIES=`)                              |

- List only addresses that belong to the proxies: any machine in the list can choose the IP it is counted as.
  `linklocal` and `uniquelocal` (all the private networks) are accepted too, but only use them when nothing
  else in those networks can reach the API. A number of proxies is not accepted: the API and the workers do
  not start with one.
- The proxy must add the client address to `X-Forwarded-For`, or replace the header. It must never pass on
  what the client sent unchanged. In nginx:

  ```nginx
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  ```

- With a missing or wrong address, every player counts as the proxy and they all share one limit: logins
  answer 429 as soon as a few players log in together.
- The counters are in the memory of the API process: they restart with it, and are not shared if more than
  one runs.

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
