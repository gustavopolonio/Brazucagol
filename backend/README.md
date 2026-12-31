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

## Seasons runbook

A season has one league (4 divisions of 20 clubs) and any number of cups, usually Copa do Brasil and Copa Brazuca.
Every round takes one day, from 19:00 in São Paulo.

### First run

1. Push the schema: `pnpm db:push`.
2. Seed, in this order: `pnpm seed:levels`, `pnpm seed:store-items` (the prizes are items of the store),
   `pnpm seed:achievements`, `pnpm seed:clubs` (the 80 clubs of the league).
3. Log in once with the account of the admin and set `role = 'admin'` in its row of the `users` table.
4. Create the first season with the admin endpoints below, in this order: season, league, cups (optional), start.
5. Start the workers (`pnpm start-workers`). They start each round at its date.

The season, the league and the cups can also be created by script. The start is only an endpoint:

```sh
pnpm bootstrap-league -- --season-name 2025/2026
pnpm bootstrap-cup -- --season-id <seasonId>
pnpm bootstrap-cup -- --season-id <seasonId> --cup-name "Copa Brazuca"
```

`bootstrap-cup` only creates these two cups: the others need their prizes, so use the endpoint. The rounds of the cups
are created with the first cup. `pnpm seed:cup-rounds` creates only them.

### Upgrade of a database with cups created before `cup_rules`

The prizes and the squad rule of a cup used to come from its name. Now they are stored in `competitions.cup_rules`:

1. `pnpm db:push` adds the column, empty.
2. `pnpm backfill-cup-rules` fills it in the existing cups with the rules they already had. It is safe to repeat.
3. Restart the API and the workers with the new version.

A cup that is still empty keeps the rules of its name, so no prize is lost between the steps.
`repeatInNextSeason` needs no step: a cup saved without it is repeated only if it is Copa do Brasil or Copa Brazuca.

### Admin endpoints

All of them need the session of an admin. Expected refusals answer `{ error, message }`, where `error` is a code.

| Endpoint                                                 | Body                                         | What it does                                                              |
| -------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------- |
| `GET /admin/seasons?page&limit`                          |                                              | Seasons and competitions: `draft`, `scheduled`, `in_progress`, `finished` |
| `POST /admin/seasons`                                    | `name`, `skipRollover?`                      | Creates a season without dates                                            |
| `POST /admin/seasons/:seasonId/leagues`                  | `divisionClubIds?`                           | Creates the league, its divisions and matches                             |
| `POST /admin/seasons/:seasonId/cups`                     | `name`, `clubIds?`, `prizes?`, `usesSquads?` | Creates a cup and its knockout bracket                                    |
| `PATCH /admin/seasons/:seasonId/cups/:competitionId`     | `prizes?`, `usesSquads?`, `repeatInNextSeason?` | Edits the rules of a cup                                               |
| `POST /admin/seasons/:seasonId/start`                    | `startsAt`, `skipRollover?`                  | Gives a date to every round, from the day of `startsAt`                   |
| `POST /admin/seasons/:seasonId/cancel-start`             |                                              | Before the first round only: takes the dates away                         |
| `POST /admin/seasons/:seasonId/rollover`                 |                                              | Creates the next season now, with the same rules as the worker            |
| `DELETE /admin/seasons/:seasonId`                        |                                              | Deletes a draft season and everything in it                               |
| `DELETE /admin/seasons/:seasonId/leagues/:competitionId` |                                              | Deletes the league of a draft season                                      |
| `DELETE /admin/seasons/:seasonId/cups/:competitionId`    |                                              | Deletes a cup of a draft season                                           |

- **Confirm:** every `POST`, `PATCH` and `DELETE` above, except the one that creates a season, needs `confirm: true` in the body.
- **Preview:** `leagues`, `cups` (also the edit), `start`, `rollover` and the deletions accept `dryRun: true`, which
  answers what would be created, changed or deleted and saves nothing. Clubs are drawn at random when they are not sent. To save the league or the
  cup of a preview, send back its clubs in the same order: the `clubIds` of each division as `divisionClubIds` (Série A
  first), or the `clubIds` of the cup.
- **`skipRollover: true`** is needed to create a season when there is any other, and to start one that would stop the
  rollover of another. The rollover creates every season after the first one: a season created by hand takes a name
  that a rollover needs, now or in some years, and then nobody is promoted or relegated. In `bootstrap-league` the flag is
  `--skip-rollover`.
- **Cups:** `clubIds` has from 2 to 128 active clubs, all of them when it is not sent. Copa do Brasil and Copa Brazuca
  are created with their own prizes and squad rule, so `prizes` and `usesSquads` are refused with these names: edit the
  cup after it is created. Any other name
  needs `prizes`: up to 3 of `{ coins, vipQuantity }`, for the champion, the finalist and the third place (cups with
  fewer than 4 clubs have none), with VIPs of 24 hours. `[]` is a cup without prizes. With `usesSquads: true` (`false` by
  default) only the goals of the players picked by the club add to its score, and none does until it picks them.
  `GET /seasons/:seasonId/competitions` tells the clients which cups have squads (`usesSquads`).
- **Editing a cup:** any cup, also Copa do Brasil and Copa Brazuca. Only the rules that are sent change, and `prizes`
  replaces the whole list, with the same limits as in the creation. The edited prizes are the ones paid at the end of the cup.
  Refused with 409 once the first prize of the cup is paid (`cup_prizes_already_paid`), which happens right after the final and
  the third-place match. A cup without prizes can be edited until the next season is created
  (`season_already_rolled_over`). `usesSquads` cannot change after the first round of the cup starts
  (`cup_already_started`), because its goals were counted with the current rule. The other rules can.
- **`repeatInNextSeason`:** the rollover creates the cup again in the next season. It is `true` for Copa do Brasil and Copa Brazuca and
  `false` for the other cups, until it is edited. `GET /admin/seasons` has it in the `cupRules` of each cup.
- **Mistakes:** delete the season, league or cup and create it again. Deleting a season also frees its name, so
  `skipRollover` is not needed because of it. Refused with 409 when the season has dates (`season_already_scheduled`:
  send `cancel-start` first), has started (`season_rounds_already_started`) or has paid rewards (`season_has_payouts`). The
  season and the league created by the rollover cannot be deleted either (`season_created_by_rollover`): the
  promotions and relegations would be lost.
- After the start, no competition can be added. Until the first round, `start` can be sent again with another date.

### Season change

It is automatic. After the last round, when every reward is paid, the rollover worker creates the next season with the
promotions and relegations, the league, the cups with `repeatInNextSeason` and the dates. A repeated cup has the same name and
rules, and all the active clubs. A cup that the season did not have is not created, not even Copa do Brasil or Copa Brazuca.
To add or delete a cup of the new season, send `cancel-start`, create or delete it and start the season again, before the first round.

1. Before the last cup finals end, choose the cups of the next season with `repeatInNextSeason`: it cannot change after the
   prizes of the cup are paid.
2. Optional, before the season ends: `PATCH /seasons/:seasonId/next-season-delay` with `nextSeasonDelayDays` adds days
   without rounds before the next season.
3. After the season ends, check in `GET /admin/seasons` that it has a `nextSeasonId`.
4. If it has none, send the rollover with `dryRun: true`. The `error` tells what is missing, such as
   `matches_not_finished` or `rewards_not_paid`: the workers must be running to finish and pay them.
5. If the worker of the rollover is not running, send the rollover with `confirm: true`, or run
   `pnpm rollover-season -- <seasonId>`. It is safe to repeat: only one next season is created.

### Season and round for the clients

These endpoints are public: they need no session.

- `GET /game/status` answers `{ season, round, serverTime }`, for the clock of the header:
  - `round` is the round in progress or, when there is none, the next one: `{ number, status, startsAt, endsAt }`. It is null
    when no other round has a date. Clients count to `endsAt` when `status` is `in_progress`, and to `startsAt` when it is
    `pending`.
  - `season` is `{ id, name }` of that round. Without a round it is the current season, or null when no season has dates.
  - `serverTime` is the time of the answer. Clients count from it, and not from the clock of the device.
  - The status changes when the match lifecycle worker sees the time of the round
    (`MATCH_LIFECYCLE_WORKER_INTERVAL_MS`), so for some seconds the round can be the previous one with its time over. No
    socket event tells the change.
- `GET /seasons/:seasonId/records` answers the hour and round records with `recordedAt`, when the value was saved: after the hour
  or the round ended. A player who ties the record joins the `holders` and does not change the date.

## VIP expiry and active VIP limit

Each row of `player_items` and `club_items` is a lot: items of one kind that expire together.

| How the VIP was received                          | When it expires                                                 | `expiryType`         |
| ------------------------------------------------- | --------------------------------------------------------------- | -------------------- |
| Hour, round and season rankings, season records   | 30 days after the player receives it                            | `fixed_date`         |
| Prize of a club: league, cup or match bonus       | At the end of the season after the one of the prize             | `end_of_next_season` |
| Given by the club to a player                     | With the lot of the club: giving it does not renew it           | The one of the lot   |
| Purchased                                         | Never. Items that are not a VIP do not expire either            | `never`              |

- The end of the next season is read from its dates, so it follows a pause or a new start. While that season has no
  dates, `expiresAt` is null and the VIP can be used.
- `GET /players/items` and `GET /clubs/:clubId/items` answer `{ items, expiredItems }`. In both lists each item has its
  `quantity` and its `lots`, `{ quantity, expiresAt, expiryType }`, first the one that expires first. `items` only has
  what can be used. `GET /players/me` has the same `items`.
- Using a VIP and giving one to a player take the lots that expire first, and never the expired ones.
- The `vip_received` notifications of prizes and gifts, and the ones of the prizes of the club, also have `lots`.
- At most 21 days of VIP can be active. `POST /players/items/vip/consume` refuses the whole request above it, with 409 and
  `{ error: "active_vip_limit_exceeded", message, maxActiveVipSeconds, availableSeconds }`, where `availableSeconds` is how
  much can still be activated.

### Upgrade of a database from before the expiry

1. Stop the API and the workers: the previous version cannot add items after the next step.
2. `pnpm db:push` adds `expires_at` and `expires_after_season_id` to the two tables, both empty, and replaces their unique
   indexes. No row is changed or deleted: the VIPs that already exist never expire.
3. Start the API and the workers with the new version.

## Public player profile

`GET /players/:playerId/profile` needs no session and answers what anyone can know about a player: name, avatar, level,
club and role, stats, achievements, titles and history. The response has a strict schema, in
`src/services/publicPlayerProfile.ts`: a private field (user, email, coins, items, VIP, mute of the chat) makes the request
fail instead of being sent. An unknown or deleted player is a 404, and an id that is not a UUID is a 400.

- `stats.rankingPosition` is the position in `GET /rankings/all-time`, which counts only finished matches. The goals and the
  attempts also have the match in progress, like in `GET /players/me`.
- `stats.seasonGoals` is null when no season has started, and `stats.roundGoals` when no round is in progress.
  `stats.hourGoals` comes from the leaderboard of the hour in Redis. `stats.firstMatchAt` is the start of the first match in
  which the player tried a goal.
- `rankingPlacements` and `seasonPlacements` count the rankings that paid the player (top 3 of the hour, top 10 of the round
  and of the season). They are read from the reward notifications, the only place that keeps them.
- `clubTitles` are the first division of a finished league and the cups won by the club that the player was in when the last
  match of the competition started.
- `transfers` are the last 50 completed ones, newest first.

## Rules and prizes

`GET /game-rules` answers the rules and the prizes for `/regras` and `/premiacoes`. It is public, the same for everybody,
and cached for one minute (`Cache-Control: public, max-age=60`), so a change can take that long to show up. Durations are in seconds.

| Field           | What it has                                                                        | Where it is changed                              |
| --------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------ |
| `actions`       | Cooldowns, normal and with VIP, and the coins of each goal                         | `COOLDOWN_*` in the environment, `config/goals.ts` |
| `vip`           | Limit of active VIP, durations of the VIP items and how each kind of VIP expires   | `config/vip.ts`, `store_items`                   |
| `transfers`     | Free passes of a new player and time to answer a proposal                          | `config/transfers.ts`                            |
| `rounds`        | Start hour, time zone and duration                                                 | `utils/index.ts`                                 |
| `rankings`      | Prizes by placement of the hour, the round and the season                          | `config/playerPrizes.ts`                         |
| `seasonRecords` | Prizes of the season records                                                       | `config/playerPrizes.ts`                         |
| `league`        | Prizes by division and placement, win and draw bonus, clubs, promotions            | `config/clubPrizes.ts`, `config/league.ts`       |
| `cupSquads`     | Limit of a squad, and what an empty one does                                       | `config/cupRules.ts`                             |
| `currentSeason` | Cups of the season of `GET /seasons/current`, with their stored prizes and `usesSquads`. `null` without a season | `PATCH /admin/seasons/:seasonId/cups/:competitionId` |

- These are the same constants and rows that the game uses to pay, so the screens follow a change without a change in the frontend.
  A change in `config/` or in the environment needs a restart of the API **and** of the workers, which pay the prizes.
- The prizes of a ranking have placements from 1, without gaps: the last one in the list is the last one that is paid. Each
  VIP duration needs a VIP item in `seed-store-items.ts`, or nobody in that ranking is paid.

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
