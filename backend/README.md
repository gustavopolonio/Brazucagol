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
| Reward of an invited friend                       | Never                                                           | `never`              |
| Reward of a Story on Instagram                    | Never                                                           | `never`              |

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

## Payments

The players buy items with real money in the checkout of InfinitePay
([documentation](https://www.infinitepay.io/checkout-documentacao)). Every amount is an integer in cents of BRL, the only
currency of the provider.

### Flow

1. `POST /players/items/purchase/real-money` with `{ items: [{ storeItemId, quantity }] }`, up to 10 items and 20 of each. The
   API takes the prices from the store, saves the order with them and asks the provider for a link. It answers
   `{ paymentOrderId, orderNsu, checkoutUrl }`. The same cart again answers the same open order, so a double click never
   creates two. While the first request is still running, the others get a 409 `checkout_in_progress`.
2. The player pays in `checkoutUrl`. The provider calls `POST /payments/infinitepay/webhook` and sends the player back to
   `INFINITEPAY_CHECKOUT_REDIRECT_URL` with `order_nsu`, `slug` and `transaction_nsu`.
3. The app sends these codes to `POST /payments/orders/:paymentOrderId/confirm` (`{ transactionNsu, invoiceSlug }`) and reads
   the order in `GET /payments/orders/:paymentOrderId`. `POST /payments/orders/:paymentOrderId/cancel` gives up of an open order.
4. The webhook, the return of the player, the worker and the admin all end in `confirmPayment`
   (`src/services/paymentConfirmation.ts`), which asks `/payment_check` of the provider and, in one transaction, saves the
   payment, marks the order as paid and gives the items. Purchased items never expire.

The webhook answers 200 when the payment is credited or was already processed, and anything else makes the provider send
it again: 400 (refused or not confirmed), 401 (wrong token), 404 (unknown order), 429 (too many requests, or more than 10
payments of one order) or 503 (the provider did not answer). A payment that only waits for an admin because the order is not
open, or was already paid, is a 200: nothing is wrong with the message.

### Status of an order

| Status                        | Meaning                                                        | Becomes by itself or by the player                           | Only by an admin     |
| ----------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------ | -------------------- |
| `pending`, `checkout_created` | Open, without and with the link. Both are `pending` in the app | `paid`, `cancelled`, `expired`; without a link also `failed` |                      |
| `failed`                      | The link could not be created                                  | Nothing                                                      | `paid` (`reconcile`) |
| `cancelled`                   | The player gave up                                             | Nothing                                                      | `paid` (`reconcile`) |
| `expired`                     | Not paid in 24 hours                                           | Nothing                                                      | `paid` (`reconcile`) |
| `paid`                        | The items were given                                           | Nothing                                                      | `refunded`           |
| `refunded`                    | An admin recorded a refund                                     | Nothing                                                      | Nothing              |

The provider cannot close a link, so an order that is not open anymore can still be paid, when its items may have another price
or not be on sale. **That payment is not credited**: it waits for an admin (`order_not_open`), who credits it at the price of the order or refunds
it. What counts is the moment when the payment is confirmed, and an order older than 24 hours is expired even if the worker did not save it
yet. So a payment made at the last moment, or confirmed late because the provider was down, can also need an admin. The player sees
"Pagamento em análise". With `INFINITEPAY_API_KEY` the link closes with the order and accepts only one payment.

### Security

- **The provider does not sign its webhooks** and has no event id or date in them. So each order has its own webhook URL, with an
  HMAC token made with `INFINITEPAY_WEBHOOK_SECRET`, and no payment is accepted without the confirmation of `/payment_check`. The body
  of the webhook is never enough to credit something.
- A webhook sent again finds the payment already processed. The database also refuses it: each item of an order has at most
  one row in `item_purchase_logs`, saved with the credit.
- The webhook has a limit of 300 requests per minute for each IP and of 32 KB. The purchases have one of 10 in 10 minutes
  for each player. They are counted in the Redis keys `rate_limit:v1:{limitName}:{subject}`, a counter with a TTL, where `limitName` is
  `payment_webhook` (the subject is the IP), `payment_order_creation` or `payment_order_confirmation` (the user). Without Redis there is no
  limit, so that no payment is lost.
- The webhooks of one order save at most 10 payments. The provider is not asked about the others, which can still be credited by the
  return of the player or with `reconcile`.
- The token is in the query of the webhook URL. The API does not log it. **Do not log the query of this path in the proxy either.**
  With a token somebody can only ask us to check the payments of that order.
- Do not turn on discounts for Pix in the account of InfinitePay: a payment below the amount of the order is not credited.

### Runbook

The endpoints need the session of an admin. The logs have the prefix `[payment]`.

- **The player paid and did not receive.** Find the order in `GET /admin/payments/orders?playerId=<playerId>` (also
  `status`, `page` and `limit`).
  1. `paid`: the items were given. See `GET /players/purchases` of the player.
  2. Not paid: if the webhook arrived, the worker checks it again after 2, 4, 8... minutes, for about a day. The worker must
     be running (`pnpm start-payment-reconciliation-worker`, or all with `pnpm start-workers`).
  3. If it never arrived, find the sale in the InfinitePay account ("Suas vendas", filter "Checkout integrado") or in the receipt of the player, with
     its `transaction_nsu` and `slug`. Send
     `POST /admin/payments/orders/:paymentOrderId/reconcile` with `{ confirm: true, transactionNsu, invoiceSlug }`. It only credits what the
     provider confirms, and it is safe to repeat. It also credits an order that is not open anymore, at its old price: look at its status first.
- **Payments that need a person**: `GET /admin/payments/reviews`. Each one appears in the logs as `needs review`, and nothing was credited for it.
  After solving it, send `POST /admin/payments/reviews/:id/resolve` with `{ confirm: true }`. Do not send it after a `reconcile` that
  credited the payment, which already leaves the list. An `order_not_open` that was resolved cannot be credited anymore.
  `payment_transactions.reviewed_by` keeps the admin who credited or resolved each one, and the logs too.

  | `reviewReason`            | What happened                                               | What to do                                     |
  | ------------------------- | ----------------------------------------------------------- | ---------------------------------------------- |
  | `duplicate_payment`       | A second payment of an order already paid                   | Refund it in the account of the provider       |
  | `amount_mismatch`         | Another amount, as of a link that was not created by us     | Refund it                                      |
  | `paid_below_order_amount` | Paid less than the order, as with a discount of the account | Refund it, and turn off the discount           |
  | `used_by_another_order`   | The payment already credited another order                  | Look at both orders. It should never happen    |
  | `order_not_open`          | Paid after the order failed, expired or was cancelled       | Compare with the store of today. `reconcile` credits it at the price of the order; or refund it |
  | `not_confirmed`           | The provider did not confirm it for about a day             | Look for the sale. If it exists, reconcile     |

- **Refund, cancellation or chargeback of a paid order.** The provider has no API to make one. It can tell us about refunds and
  cancellations: besides `webhook_url`, a link accepts a `webhook` object with `url` and `events` (`created`, `paid`, `settled`, `canceled`, `refunded` and
  `payment_failed`). We do not use it: its documentation only has the body of the message of `paid`, and does not mention chargebacks. So this is manual. Do it in the
  account of the provider, and then send `POST /admin/payments/orders/:paymentOrderId/refund` with `{ confirm: true }`. It only
  records it: **the player keeps the items**, which may have been used.
- **New `INFINITEPAY_WEBHOOK_SECRET`.** The webhooks of the open orders are refused from then on: they are credited when the player comes back to the
  store, or with `reconcile`. Change it at a quiet time.

### Upgrade of a database from before the reconciliation

1. Set `INFINITEPAY_WEBHOOK_SECRET` (the API and the workers do not start without it) and change `INFINITEPAY_API_BASE_URL` to
   `https://api.checkout.infinitepay.io`: the paths of the old address are not used anymore.
2. `pnpm db:push` adds the table `payment_transactions`, three values to `payment_order_status` and the empty columns
   `payment_orders.cart_key`, `payment_orders.refunded_at` and `item_purchase_logs.payment_order_item_id`, with their indexes. No row is changed
   or deleted, and the previous version keeps working. An enum value cannot be removed later.
3. Start the API and the workers with the new version. The open orders older than one day expire. The webhook URLs of the old links have no
   token, so a late payment of one of them needs `reconcile`.

## Avatars

An avatar has every choice of the 3D editor, with the picture behind the player (`backgroundId`), in one JSON: `players.avatar`
for the one in use and `player_saved_avatars.config` for the saved ones. `src/utils/avatarConfig.ts` has the choices, the same
as `components/avatar3d` of the frontend (a test compares them). A write needs all of them and refuses an unknown id with a 400.
A price is not checked.

A new choice needs neither a migration nor another `AVATAR_CONFIG_VERSION`: `readStoredAvatarConfig` gives its default to
the avatars stored without it. Deploy the API before the frontend that sends it, because the API refuses unknown fields. A
tab with the previous frontend cannot save the avatar until it is reloaded.

## Club kits

`clubs.kit` has the home kit that the players of a club wear: pattern and colors of the shirt, shorts and socks, and where the
crest goes. Null means the default kit of the frontend. `GET /clubs`, `GET /clubs/:clubId`, `GET /players/me` and
`GET /players/:playerId/profile` return it as `kit`. One that cannot be read is answered as null.

- `src/utils/clubKit.ts` has the schema. `frontend/lib/club-kit.ts` is the same file: change both, or a test fails.
- `src/scripts/data/clubKits.ts` has the kits, with the sources and what is simplified or not confirmed in each one. They have no
  number on the chest, no sponsor and no brand. `pnpm seed:clubs` writes them, also in the clubs that already exist, and
  removes the kit of a club that is not in the file. It is safe to repeat.
- The clubs of Série A and Série B, and XV de Jaú, have a kit. The biggest simplifications of Série B, with the rest in the
  `notes` of each club:
  - Atlético Goianiense: the band painted with a brush is a clean sash. CRB: the wavy band is straight.
  - Avaí, Novorizontino: the back has no stripes near the hem. Ceará, Operário-PR: nor at its sides.
  - Ponte Preta: no thin vertical lines. Juventude: plain sleeves. São Bernardo: plain panels at the sides.
  - Criciúma, Londrina: the avatar has more bands in the socks than the real one at the top.
  - Athletic: the shirt of 2025, with a back and socks that were not seen.

### Upgrade of a database from before the kits

1. `pnpm db:push` adds the column, empty. Do it before the new version of the API starts, because it reads the column.
2. `pnpm seed:clubs` fills it. Until then every player wears the default kit.

## Public player profile

`GET /players/:playerId/profile` needs no session and answers what anyone can know about a player: name, avatar, level,
club and role, stats, achievements, titles and history. The response has a strict schema, in
`src/services/publicPlayerProfile.ts`: a private field (user, email, coins, items, VIP, mute of the chat) makes the request
fail instead of being sent. An unknown player is a 404, and an id that is not a UUID is a 400. A deleted player has
`isDeleted: true`, no avatar, no club and no position, and "Jogador aposentado" as the name. The rest of the history stays.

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

## Account deletion

`DELETE /users` deletes the account of the session (`services/accountDeletion.ts`). It is a soft delete that takes out what tells
who the person is, in one transaction. It cannot be undone.

| Data                                                                   | What happens                                                     |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `users`: name, e-mail, image                                           | "Jogador aposentado", `deleted-<user id>@deleted.invalid`, null   |
| `players`: name, avatar, reason of a mute                              | "Jogador aposentado", null, null                                 |
| Sessions (IP address and browser), linked accounts, saved avatars      | Deleted                                                          |
| Instagram account in the share claims                                  | `del-<player id in base 36>`; a pending claim is rejected         |
| Club membership and cup squads                                         | The player leaves; the row of the membership stays as history     |
| Ids, matches, goals, rankings, achievements, items, transfers, invites | Kept. The invites only have the hash of the e-mail               |
| Notifications                                                          | Kept: they have no name nor e-mail, and count the past placements |
| Chat messages, also the private ones                                   | Kept as they were written, under "Jogador aposentado"            |
| `payment_orders` and `payment_transactions`                            | Kept as they are, **with the e-mail of the buyer** (`buyer_email`) |

- The nickname, the e-mail of Google and the Instagram account are free at once. The new account of the same person starts from zero.
- A president or vice-president can delete the account. The club has no president until a member claims it, as after a transfer.
- The pending share claim is rejected with the reason `account deleted` and without an admin (`reviewed_by` is null), and never pays.
  The other claims keep the status and the review. The "-" of `del-...` cannot be in a real Instagram account.
- Locks: the user, then the share claims, then the player. The approval of a claim locks the claim and then the player, so there
  is no deadlock: the reward is paid before the deletion, or not at all. The creation of a claim locks the user
  first, so none is created while the account is being deleted.
- Rankings by hour, round and season keep the place of the player as "Jogador aposentado". The all-time ranking leaves the
  player out. After the commit, the sockets are disconnected, the presence is cleared and the cached leaderboards with the
  player are deleted from Redis. A failure there is only logged (`[account_deletion]`).
- Answers: 204, 401 without a session (also the second time), 403 for an admin, 404 when another request is deleting it. The
  account of an admin can only be deleted after its `role` is changed back in the database.
- There is no change of the schema. Accounts deleted by a version from before this one still have the name and the e-mail
  in the database, but no route shows the name in the profile, the chat or the rankings. The ones deleted by a version from
  before the share claims were cleaned still have the Instagram account there.

## Invite a friend

A player shares the link `<app>/?ref=<code>`. When somebody creates a player with that code, the inviter gets 1 VIP of 24 hours
that never expires, up to 10 times. The invited player gets nothing. The numbers are in `config/invites.ts`.

- `GET /players/me/invite` answers `{ code, invitedCount, rewardedCount, maxRewards }`. The code has 12 random characters
  (`utils/inviteCode.ts`), is created the first time that it is asked for, in `players.invite_code`, and never changes.
- `POST /players` accepts an optional `inviteCode`. An unknown, malformed or own code, or the one of a deleted player, is
  ignored: the player is created as without it, and the answer does not tell the difference.
- An e-mail is invited only once, by anybody. An account that is deleted and created again with the same e-mail gets its player,
  but the invite is neither recorded nor counted, and nobody is rewarded. This is also true when the first invite gave nothing.
  `player_invites.invited_email_fingerprint` has the SHA-256 of the e-mail in lower case, never the e-mail. It has no secret,
  because the e-mails from before would not be recognized after a change of the secret.
- `player_invites` has one row for each invited e-mail. `rewarded_at` is null when the invite gave nothing: the inviter already
  had the 10 rewards, or the store has no VIP of 24 hours (`pnpm seed:store-items`), which is logged as `[invite]`.
- The player, the invite, the VIP and the `vip_received` notification (`reason: "invite_reward"`) are saved in one transaction,
  which locks the row of the inviter. So the invites of one player wait for each other, and the limit is not exceeded.

### Upgrade of a database from before the invites

1. `pnpm db:push` adds the empty column `players.invite_code` with a unique index, and the table `player_invites`, with
   unique indexes on the invited player and on the fingerprint of the e-mail. No row is changed or deleted, and the previous
   version keeps working.
2. Start the API and the workers with the new version. It does not work without the first step.

## Share on Instagram

A player posts a Story that tags the official account of the game, and then sends the `@` of the Instagram account. A Story ends in 24
hours and we do not use the API of Instagram, so an admin looks for the mention in the official account and approves or
rejects the claim. An approved claim gives 1 VIP of 24 hours that never expires, once for each player (`config/shareRewards.ts`).

| Endpoint                                         | Who    | Body                  | What it does                                                          |
| ------------------------------------------------ | ------ | --------------------- | --------------------------------------------------------------------- |
| `GET /players/me/share-claims`                   | Player |                       | `{ claim }`: the pending or approved one, or the last that was rejected with its `rejectReason`. `null` without any |
| `POST /players/me/share-claims`                  | Player | `{ instagramHandle }` | Sends a claim. The handle has 1 to 30 letters, numbers, `.` and `_`, with or without `@` |
| `GET /admin/share-claims?status&page&limit`      | Admin  |                       | `{ claims, page, limit, total }`: first the pending ones, from the oldest |
| `POST /admin/share-claims/:shareClaimId/approve` | Admin  |                       | Gives the reward. `{ isRepeated: true }` when it was already given     |
| `POST /admin/share-claims/:shareClaimId/reject`  | Admin  | `{ reason }`          | The reason is required, and the player reads it                        |

Refusals answer `{ error, message }`, where `error` is a code of `services/shareClaimError.ts`.

- A player has one pending claim at a time, and none after the reward. After a rejection another one can be sent. An Instagram account, in
  any case, is in the pending or approved claim of only one player, and is free after that player is deleted (see "Account
  deletion"). Unique indexes of `player_share_claims` guarantee all of it.
- The approval saves the status, the admin (`reviewed_by`), the VIP and the `vip_received` notification (`reason: "share_reward"`) in one
  transaction. Only the one that takes the claim out of `pending` gives the VIP, so two approvals at the same time, or a
  repeated one, never give two. An approved claim cannot be rejected, nor a rejected one approved: the player sends another.
- Without a VIP of 24 hours in the store (`pnpm seed:store-items`) the approval is refused (`share_reward_item_missing`) and the claim
  stays pending. The deletion of an account closes its pending claim. One that is still pending, from a deletion by an older
  version, can only be rejected (`share_claim_player_deleted`).
- Nothing proves that the Instagram account is of the player: the admin compares the Story, which has the name of the player, with the claim.

### Upgrade of a database from before the claims

1. `pnpm db:push` adds the table `player_share_claims`, empty, with its indexes, and the types `share_network` and `share_claim_status`. No
   row is changed or deleted, and the previous version keeps working.
2. Start the API with the new version. It does not work without the first step.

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
