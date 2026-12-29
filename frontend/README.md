# BrazucaGOL frontend

```sh
pnpm install
pnpm dev
pnpm test   # Node test runner, needs Node 22.18 or newer
pnpm lint
```

## Environment

Copy `.env.example` to `.env.local`.

| Variable | Meaning |
| --- | --- |
| `NEXT_PUBLIC_SERVER_URL` | Public origin of the API and of the socket, without a path. Read when the app is built. |

**Without `NEXT_PUBLIC_SERVER_URL` the app runs on mock data**: every screen opens without login, and there is
no session, API request or socket. This is only for working on the screens without a backend. Always set it in
a real deploy, because without it nobody is asked to log in.

With it, every screen inside `GameLayout` asks for a login, and for a player. The backend must run with this
app's exact origin in `CLIENT_URL`, and both must be on the same site (the session cookie is `SameSite=Lax`).

## Session, API and socket

- `lib/api-client.ts`: `apiClient.get("/path")` and so on. It sends the session cookie and throws `ApiError`.
  Do not show `serverMessage` to the user.
- `lib/game-socket.ts`: `getGameSocketClient()` returns the only socket of the app, or `null` with mock data.
  Use its `emit`, `on` and `off`; `on` returns the function that removes the listener.
- `stores/socketConnectionStore.ts`: state of the connection, for the interface.
- `stores/realtimeStore.ts`: online players count and leaderboards that the server broadcasts. Only
  `components/session/RealtimeSubscriber.tsx` listens to these events; the screens read the store.
- `components/session/PlayerSessionProvider.tsx`: connects the socket when the session has a player and
  disconnects it when that ends. Log out with `logOut()` (`lib/log-out.ts`).

The browser authenticates the socket with the Better Auth session cookie, sent in the handshake. No token is
sent: the cookie is httpOnly and signed, and `session.token` alone would be refused.

**This needs a backend that contains PR #59.** Without it, the backend ignores the cookie and rejects every
socket: the client goes from `connected` to `rejected` in some milliseconds, sends no heartbeat, and tries
again after 2, 10, 30 and then every 60 seconds. Merge order: #54, #59, then this frontend (#116).

### Known gaps

- With `NEXT_PUBLIC_SERVER_URL` set, every screen asks for login, even rules and news (product decision pending).
- The backend checks the session after it accepts the connection, so even with #59 a socket that it rejects is
  `connected` for some milliseconds first.
- The names and the clubs of the leaderboards need a backend that contains PR #133. Without it, and for deleted
  players, the home shows a label like "Jogador CF3349" and a generic icon.
- The season records of the home are hidden, because no event has them.
- The season leaderboard is sent only while a match is in progress, so the home cannot tell a pause between rounds
  from no season at all: both show "Disponível durante as rodadas.".
- The server sends nothing when a socket connects: the first count can take `ONLINE_PLAYERS_COUNT_INTERVAL_MS`
  (60 s) and the first leaderboards `LEADERBOARD_SNAPSHOT_INTERVAL_MS` (10 s). When they do not arrive in 75 s and
  25 s, the screen shows "Sem dados do servidor.". A backend with longer intervals needs longer waits in
  `lib/realtime-subscription.ts`.

## Checking against a throwaway backend

To test login and socket without Google and without your database. Never use the project's `.env` or database
here: do not run the `pnpm` scripts of the backend, which load `.env`, and keep `DOTENV_CONFIG_PATH=/dev/null`.

1. Start an empty Postgres and a Redis on spare ports:

   ```sh
   docker run --rm -d --name throwaway-postgres -p 127.0.0.1:55416:5432 \
     -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=throwaway_brazucagol postgres:17
   docker run --rm -d --name throwaway-redis -p 127.0.0.1:56416:6379 redis:8
   ```

2. Until #59 is merged, the backend of this branch rejects every socket. Run the one of PR #85, which contains
   #59, in a separate worktree (once #59 is merged, use the `backend/` of this branch). From the root:

   ```sh
   git fetch origin issue-56-57-58-auth-socket-hardening
   git worktree add --detach ../brazucagol-throwaway-backend origin/issue-56-57-58-auth-socket-hardening
   cd ../brazucagol-throwaway-backend/backend
   pnpm install
   ```

3. There, define a command that has only fake values, create the schema and start the API:

   ```sh
   throwaway() {
     env -i PATH="$PATH" HOME="$HOME" DOTENV_CONFIG_PATH=/dev/null NODE_ENV=development PORT=3311 \
       CLIENT_URL=http://localhost:3310 BETTER_AUTH_URL=http://localhost:3311 \
       DATABASE_URL=postgresql://postgres@localhost:55416/throwaway_brazucagol \
       REDIS_URL=redis://localhost:56416 BETTER_AUTH_SECRET=throwaway-secret-only-for-local-checks \
       GOOGLE_CLIENT_ID=fake GOOGLE_CLIENT_SECRET=fake INFINITEPAY_HANDLE=fake \
       INFINITEPAY_CHECKOUT_WEBHOOK_URL=http://localhost:3311/fake \
       INFINITEPAY_CHECKOUT_REDIRECT_URL=http://localhost:3310/ GOAL_PROBABILITY_AUTO=1 \
       GOAL_PROBABILITY_PENALTY=1 GOAL_PROBABILITY_FREE_KICK=1 GOAL_PROBABILITY_TRAIL=1 "$@"
   }
   throwaway env | grep -E "DATABASE_URL|REDIS_URL"   # check them before going on
   throwaway npx drizzle-kit push
   throwaway npx tsx src/app.ts
   ```

4. In another terminal, start the login helper in the `backend/` of **this** branch (the other one does not have
   it). It refuses any database that is not local or whose name does not start with `throwaway_`:

   ```sh
   pnpm install
   npx tsx scripts/dev/throwaway-login-server.ts --port 3312 --app-url http://localhost:3310/ \
     --database-url postgresql://postgres@localhost:55416/throwaway_brazucagol \
     --auth-secret throwaway-secret-only-for-local-checks
   ```

5. In `frontend/`: `NEXT_PUBLIC_SERVER_URL=http://localhost:3311 pnpm dev -p 3310`.
6. In a private window (cookies are shared by all the ports of `localhost`), open:
   - `http://localhost:3312/login/with-player`: the socket connects and sends heartbeats;
   - `http://localhost:3312/login/without-player`: "create player" prompt, no socket;
   - `http://localhost:3312/login/missing-player`: the client connects and the server rejects it.

   `redis-cli -p 56416 zrange gameplay:v1:online_players 0 -1 withscores` shows the last heartbeat. Use
   `localhost`, not `127.0.0.1`: the API answers there too, but without the socket.
7. Stop the three servers and remove the rest:

   ```sh
   docker stop throwaway-postgres throwaway-redis
   git worktree remove ../brazucagol-throwaway-backend   # from the root of this branch
   ```
