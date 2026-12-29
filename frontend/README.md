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
- `lib/gameplay.ts`: `getGameplayClient()` keeps `stores/gameplayStore.ts` equal to the server (cooldowns,
  current match, coins, goals and level) while the socket is connected. `attemptGoal(actionType)` sends one
  attempt and returns its outcome. The action bar shows it, unless the caller does (`isShownByCaller`).
- `lib/messages.ts`: `getMessagesClients()` keeps `stores/chatStore.ts` and `stores/notificationsStore.ts` equal to
  the server while there is a session with a player. Messages are sent with HTTP and received by the socket. After
  the socket connects again, the open conversation, the list of private ones and the notifications are loaded again.
  A message is only text: never render it as HTML.
- `lib/player-profile.ts`: `getPlayerProfileClient()` keeps `stores/playerProfileStore.ts` equal to `GET /players/me`
  (level, goals, club and VIP) for the header, "Minha conta", `/perfil` and `/niveis`. It loads the profile when the
  session is ready, and again after a goal, a reconnection, a failure or the end of the VIP. Call its `refresh()`
  after an action that changes the player.
- `lib/screen-refresh.ts` and `lib/keep-last-data.ts`: for a screen that loads its data again after an event of the
  socket (`/noticias` after `news:published`, `/conquistas` after an unlocked achievement) and after a reconnection.
  When that fails, the screen keeps what it had and offers to try again.
- `components/achievements/AchievementUnlockNotice.tsx`: tells about an unlocked achievement in any screen, with a
  link to `/conquistas`. It stays below the kick scenes, which must not show the result of the kick too early.
- `components/penalty/penaltyResult.ts`: turns that outcome into what a kick scene shows, for any action type. The
  scene of the penalty or of the free kick sends its only attempt when the player chooses a direction, and the
  run-up starts with the answer: an answer without a kick (cooldown, offline...) becomes a message. After 8 s the scene gives up, and a result
  that arrives later is shown by the action bar. With mock data the scene draws its own result.

The browser authenticates the socket with the Better Auth session cookie, sent in the handshake. No token is
sent: the cookie is httpOnly and signed, and `session.token` alone would be refused.

**This needs a backend that contains PR #59.** Without it, the backend ignores the cookie and rejects every
socket: the client goes from `connected` to `rejected` in some milliseconds, sends no heartbeat, and tries
again after 2, 10, 30 and then every 60 seconds. Merge order: #54, #59, then this frontend (#116).

The action bar also needs `GET /matches/current` (PR #90) and `GET /players/me/cooldowns` (PR #123): without
them its actions stay disabled. Without PR #53 an offline player gets no result, only the message of the timeout.
Without PR #55 a player that the server took out of play only comes back with a new connection.

### Known gaps

- The server sends the results to every tab of the player and does not say which one asked. Only goals and misses
  say their action. So two tabs that take the same kick at the same moment show the same (real, counted once)
  result, and an answer such as `cooldown` of another tab can end the wait of a scene: it then shows the message
  instead of the kick, and the action bar shows the real result.
- The header hides the round and the hour goals with real data, because `GET /players/me` does not have them. The
  season, the round and the clock of the top bar, and the color of the shirt next to the name, are still mock (#120).
- `/perfil` hides what `GET /players/me` does not have: position in the ranking, first match, round and hour goals,
  conversion ("Aproveitamento"), trophies, history of rankings and of transfers, and representative. The totals of the
  conversion exist only in `GET /players?playerName=`, which `/perfil` does not use. The avatar is still the one of
  this browser, not the one of the server. Only the own profile exists.
- "Minha conta" shows the VIP in Brasília time, but the message after using a VIP in the inventory uses the time zone
  of the device.
- With `NEXT_PUBLIC_SERVER_URL` set, every screen asks for login, even rules and news (product decision pending).
- `/niveis` and `/ranking` need `GET /levels` and `GET /rankings/all-time`, which are only in PR #90. Without it
  both screens show an error with a "Tentar novamente" button. Merge #90 before this change (#139).
- The levels seeded by PR #72 have placeholder icons (`level-1`), not addresses, so every level shows a star until
  they have an image. The ranking shows the number of the level, because the API does not send its icon there.
- The home has no news box: news are only in `/noticias`, and no other screen tells about a new one.
- The posts have no category in the API, so `/noticias` shows it only with mock data. The body is meant to be markdown,
  but it is shown as plain text, with its marks: no HTML is ever made from it.
- An edited or deleted post is not announced by the server: the screen shows it as it was until it is loaded again.
- `/conquistas` shows only the achievements of the logged in player. `GET /players/:playerId/achievements` is not used,
  because only the own profile exists. The API has no progress of the locked ones (for example 40 of 100 goals).
- The icons of the achievements are in `components/achievements/AchievementsPage.tsx`, by the `iconKey` of
  `backend/src/config/achievements.ts`. A new key shows a medal until it is added there.
- The notice of an unlocked achievement is only shown to a player that is connected at that moment. The list of
  notifications (#150) must link its `achievement_unlocked` ones to `/conquistas`.
- `/rodadas` loads its data when it opens and when the tab, the season, the division or the cup changes. The scores
  of the matches in progress do not change by themselves: `match:score_updated` is sent only to the players of the
  two clubs of each match, and this screen does not use it.
- `/rodadas` shows the league of one division at a time, because `GET /leagues/:id/matches` answers with one, and
  only the first league of the season (the backend creates one). It lists up to 100 seasons.
- The API does not say that a season is paused. `/rodadas` says so when the season has started, no round is in
  progress and the next one starts later. The days without a round are empty in the calendar, without a reason.
- `GET /cups/:id/bracket` does not say that a coin flip decided a match: the screen says so when a finished match
  has a winner and the same goals on both sides.
- `/clubes/[clubId]` loads each tab when it is opened, and nothing there changes by itself: a goal, a transfer or a new
  role shows up when the tab is opened again. The current season and its list of cups are loaded once for the page.
- `GET /clubs/:id/players` sends the icon of the level of each member, but not its number. The page finds the number
  with `GET /levels`, by the icon, and shows only the icon when more than one level has it. The endpoint has no pages
  either: the page gets everybody and shows 20 at a time.
- No endpoint has the results of one club. The page reads the matches of its division and the brackets of all the cups
  of the current season, and shows the last 5 of the club. The previous seasons are not there.
- The API does not say which cup is played with a squad. The page knows it by the name, "Copa Brazuca", as the backend
  does. Only the members of the club can read the squad: the others see a message in its place, as in "Cofre".
- `/clubes/[clubId]` shows the coins and the number of VIPs only to the members of the club, and the items only to the
  president, the vice-president and the directors, because the API answers only to them. The coins come with
  `GET /clubs/:id`, so `GET /clubs/:id/coins` is not used.
- "Gestão" in `/clubes/[clubId]` is for the members of the club. The tabs inside it follow the role: every member can
  claim the presidency, leave its role and see the movements; the directors also give and buy items, but not VIPs; the
  president and the vice-president also give roles, choose the squad and see the proposals sent. The roles, their limits
  and the days without a penalty that end a presidency are copies of `backend/src/services/clubRole.ts` and
  `presidentActivity.ts`: change `components/clubs/management/management-view.ts` and `lib/club-management-messages.ts`
  with them.
- "Comprar para o clube" sells only what `GET /store/items` has with a price in coins, which today is the transfer pass.
  The VIPs only have a price in real money (#34), and the API has no purchase in real money for a club.
- "Movimentações" shows the items that the club gave (`/item-transfers`) and bought (`/purchases`). No endpoint has what
  the club receives (prizes) or who gave or bought each item. Both endpoints have no pages: the page gets everything and
  shows 20 at a time.
- The API does not say if a player can claim the presidency. The screen shows the conditions, and knows only the VIP, the
  scheduled transfer and the current president: the server refuses who passed too many days without a penalty.
- The screen locks the squad when the bracket of the cup has a match of the club in progress. It does not change by
  itself when the match starts or ends, but the server refuses a late change.
- The leaderboards of the home and the crest of the header do not open the page of the club. The members of a club
  have no link, because only the own profile exists.
- No endpoint has the prizes and the rules. The values of `/premiacoes` and `/regras` are copies of the ones in
  `backend/src/config/clubPrizes.ts`, `backend/src/services/*RewardsService.ts` and of the default cooldowns in
  `backend/src/env/index.ts`: change `components/awards/awards-data.ts` and `components/rules/game-rules.ts` with them.
- `/mercado` shows the transfer proposals with real data. The table with the latest transfers of the game is only
  in the mock data, because no endpoint has them.
- `/mercado` does not use `GET /clubs/:clubId/transfer-proposals`, the list of the proposals that a club sent (#160).
  It shows and cancels only the ones that were sent in the same browser (`stores/sentProposalsStore.ts`), and does not
  know which ones were already answered.
- The header shows the new club right after a transfer. When the transfer waits for the end of the round, no event
  tells that it happened: the header shows the previous club until the profile is loaded again.
- "Comprar passe" in `/trocar-time` does nothing: the store has no real data yet (#120).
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
- Chat: only private conversations have an unread count. The server keeps none for the global and club chats.
- The server does not tell the sender when a private message is read, nor when a moderator deletes a message. The
  mark "Lida" and the deletion show up when the conversation is loaded again: when it is opened, or after a
  reconnection. Only its 50 newest messages are loaded again. The older ones that are already on the screen can stay
  as they were until the page is reloaded.
- A new private conversation can only start from the name of an author in the global or club chat. The buttons of the
  profile and the search of the top bar are still mock.
- A conversation keeps at most 500 messages on the screen. The list has at most the 100 latest private conversations
  and the 100 latest notifications, because these two endpoints have no pages.
- The chat API has no online status and no avatar: the players show the crest of their club, or
  the first letter of their name.
- A transfer proposal notification does not say which club it is, and has no button to answer it: the server
  sends only ids.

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

   For the action bar, merge PRs #90, #123 and #53 there too (#85 and #90 both add `disconnectPlayerSockets`
   to `sockets/emitter.ts`, without a git conflict: keep one), and give the player of step 6 a club with a match
   in progress. `COOLDOWN_STANDARD_SECONDS=40` in the command below makes the cooldowns short.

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
