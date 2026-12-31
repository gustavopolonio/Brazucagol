# Test coverage

How to run the tests: [README.md](./README.md). **U** = unit test (`pnpm test`), **I** = integration test
(`pnpm test:integration`). Update this list when you add or remove tests.

The fixtures and helpers of the integration tests query the database directly, on purpose: they are test-only
code, so their queries do not belong in the `repositories` layer.

## Tested

### Cooldowns and presence

- Key format `cooldown:v1:{actionType}:{playerId}`, `SET NX EX`, expiration, retry when the key expires in
  the middle, release only by the owner (U)
- 10 minutes, or 5 minutes with an active VIP, including the exact moment the VIP ends (U, I)
- Login creates `gameplay:v1:online_players`, `auto_goal:v1:schedule` and the three manual cooldowns; a second
  connection keeps what is running (U, I)
- Heartbeat, logout, online window limits (U) and the offline cleanup script (I)
- `GET /players/me/cooldowns` (U)

### Login

- A login that fails (cancelled, expired, reused, refused by Google, error of the server) ends on `/entrar` of the app
  with only the code of the error; the request cannot choose the address (U)

### Manual goals (penalty, free kick, trail)

- Scored and missed, at the limit of each probability, with the coins of each action (U, I)
- Refused: cooldown, offline, match not in progress, player of another club, Redis unavailable (U)
- Counted once in the match, the player round stats, the coins and the hour, round and season leaderboards (I)
- Concurrent attempts of one player count one goal; concurrent goals of many players are all counted (I)
- A failure while saving gives the action back (U, I)
- Cup with squads: a goal outside the squad counts for the player only, with the stored rule or, in old cups, by the name (I)

### Auto goals

- Only due and online players score; next goal in 10 or 5 minutes (U, I)
- Retry times without a match and after an error, claim of another worker, logout during the goal (U)
- Message in `auto_goal:v1:scored_channel` (U, I); workers running at the same time count one goal (I)

### Levels

- Level up by the goals of the finished matches plus the current one (U, I); never down (U)

### Rewards

- Hour (top 3), round and season (top 10): amounts, ties, deleted players, missing VIP item (U)
- Season records (hour and round): every holder is paid, a lower value never replaces a record (U, I)
- Club prizes: league (first four of each division), cups (three placements), league win and draw bonus (U, I)
- Cups pay their stored prizes (U); Copa do Brasil and Copa Brazuca pay the same as before the rules were stored, with
  and without the backfill (I)
- Never paid twice, under concurrent calls and after a repeated run: every reward above (I)
- The hours missed while the worker was stopped are paid late, once, oldest first; the ones without a ranking are
  skipped and logged once (U, I)
- A failed payout is rolled back and can be paid later (I)

### Rules and prizes (`GET /game-rules`)

- Every value, a changed constant, the stored rules of each cup, old cups, no season, cache, a failure without details (U)
- What is shown is what is paid: every placement of the rankings and of the divisions, a changed constant, a cup edited by the
  admin, and how the VIPs expire (I)

### Rounds

- Start at the round date and finish 24 hours later; day and hour keys in São Paulo time (U, I)
- Finish: winner, standings, total stats, club bonus, round prizes, next round started, once (I)
- Cup draw: a winner is chosen and goes to the next match (I)
- The last round makes the season ranking, records and league prizes payable (I)
- `GET /game/status`: season, round and time of the server before, during and after the rounds, without a session (I)
- `GET /seasons/:seasonId/records`: date of the record, kept when another player ties it (I)
- `GET /players/me`: the color of the club (I)

### VIP

- Use of one, several or all items; the time starts now or is added to the active VIP (U, I)
- Refused: not enough items, wrong item, invalid quantity (U, I); concurrent use never spends more items than
  the player has (I)
- Expiry: 30 days for the prizes of the players, end of the next season for the ones of the clubs, also after they are given
  to a player and when the season changes its dates; never for a purchase; inventories and notifications (U, I)
- The lots that expire first are used and given first, and the expired ones never; concurrent gifts never give more than
  the club has (U, I)
- Limit of 21 active days: refused whole, with how much still fits (U, I); never exceeded by concurrent activations (I)
- Activation caps the running cooldowns and the next auto goal at 5 minutes, without creating them (I)

### Payments

The provider is a fake that follows its public documentation. No test calls the real one.

- Purchase: prices, quantities and items only from the store, limits; a repeated request, also at the same time, uses the
  same order; a failure of the provider leaves a failed order; an interrupted one is resumed (I)
- Webhook: the token of each order (U, I); forged, unknown order, invalid or too big body, rate limit (I)
- Credited once: 20 equal webhooks at the same time, together with the return of the player and the worker; the database
  refuses a second credit (I)
- Not credited: another amount, paid less, not confirmed, second payment of an order, payment of another order (I)
- Paid after the order failed, expired or was cancelled, also with the item withdrawn and repriced: only an admin credits it, once, and
  not after it was resolved; an order older than a day is expired before the worker saves it (U, I)
- The webhooks of one order save at most 10 payments; the first one and the return of the player do not block each other (I)
- Order and items are saved together or not at all; a failed notification changes nothing (U, I)
- The worker credits what the provider could not confirm before, gives up after a day and expires the orders (I)
- Status changes: only the ones that exist, and the ones of an admin (U); paid before the link is saved (I)
- Refund, reviews and reconciliation of the admin; an order is only seen by its player (I)
- No token, secret, email or body of the provider in logs and answers (I)
- Purchased items never expire (I)

### Transfers and proposals

- Proposal: only club leaders, reserves one transfer pass, one pending proposal per club and player (I)
- Accept between rounds (at once) and during a round (after it ends); competing proposals are refunded (I)
- Deny, cancel and expire (after 3 days) give the pass back once (I)
- Change of club with the player's own transfer pass (I)

### Player creation and rename

- `POST /players` says if the free transfer pass was given, and its item; without the item in the store the player is
  created anyway (U, I)
- `POST /players`: requests at the same time with one name or one account create one player, the other is a
  409 (I)
- Names are the same in any case ("Gol" and "gol"), for the 409 of `POST /players` and of the rename, also at the
  same time, and for `GET /players`; the name of a deleted player is free (I)
- An admin gets a 403 from `POST /players` and from the actions of the player and of the club, also with a player
  from before; nothing changes in the database (I)
- `PATCH /players/:playerId`: players that ask for the same name at the same time or one after the other, only one
  gets it, the other is a 409 and keeps its name (I)

### Invite a friend

- Code: random, valid, one for each player, also when it is asked for at the same time; 401, 403 for an admin and 404 without a
  player (U, I)
- Reward: one VIP of 24 hours that never expires and one notification, delivered after the commit; nothing for the invited
  player (U, I)
- Limit of 10 for each inviter, also with many players created at the same time; the others are recorded (U, I)
- An e-mail gives one reward: account deleted and created again with the code of the same inviter or of another one, creations
  at the same time, upper case; the e-mail is not stored with the invite (U, I)
- Once: the same creation at the same time or repeated, a creation that is refused or that fails after the reward (I)
- Ignored without stopping the creation: unknown, malformed, own code, deleted inviter; an admin cannot be invited (U, I)
- Without the VIP item in the store the invite is recorded without a reward (U, I)

### Share on Instagram

- Claim: handle with or without `@`, wrong ones refused; one pending claim for each player and none after the reward, also when
  they are sent at the same time or during the approval; an Instagram account in the claim of only one player, in any case (U, I)
- Approval: one VIP of 24 hours that never expires, one notification delivered after the commit, and the admin that approved (U, I)
- One reward under many approvals at the same time, a second one that starts before the commit of the first, and a repeated one (I)
- An approval and a rejection at the same time: only one counts; a reviewed claim cannot be rejected, nor a rejected one approved (U, I)
- Without the VIP item in the store, or when the commit fails, nothing changes and the admin can try again; deleted player (U, I)
- Deletion of the account: the pending claim is closed and never pays, the reviewed ones only lose the Instagram account, which is
  free for another player (U, I)
- An approval and the deletion at the same time, in both orders: paid before it, or closed and not paid; the deletion waits for the
  claim without having locked the player; a claim sent during the deletion never keeps the Instagram account (I)
- Rejection: required reason, which the player reads before sending another claim (I)
- List of the admin: pending first, filter, pages; 401, 403 for the wrong role, 400 and 404 (I)

### Account deletion (`DELETE /users`)

- No table has the name, the nickname, the e-mail, the accounts of Google and Instagram or the IP address afterwards, except the e-mail of
  the buyer in the payments; only the expected tables change, and the payments and the history stay (I)
- The same e-mail and nickname create a new account without the old data (I)
- Profile, chats, transfer proposals, payments, chat and share claims of the admin, and leaderboards show "Jogador aposentado" (I)
- Once: again is a 401, and at the same time only one is accepted; a failure in the middle changes nothing (I)
- A rename or a creation of player that runs at the same time does not bring a name back (I)
- President and vice-president leave the club, whose presidency can be claimed; cup squads (U, I)
- Sockets and presence; a failure of Redis does not undo it; 403 for an admin (I)

### Public player profile

- `GET /players/:playerId/profile`: only public fields, also when the player has email, coins, items, VIP and a mute; 404
  for an unknown player, 400 for an id that is not one; a deleted one has the history without the name (I)
- Goals and attempts with the match in progress, goals of the round and of the hour, first match; same position as
  `GET /rankings/all-time`, also in a tie (I)
- Achievements, placements of the paid rankings, transfers of the player only; titles only for who was in the club when the
  last match started, and never of a league in progress (I)

### Club kits

- Schema: every pattern, wrong colors and patterns, an unknown field; same file as the frontend (U)
- Every club of Série A and Série B, and XV de Jaú, have a valid kit with sources, and a number that can be read on the back (U)
- `GET /clubs`, `GET /clubs/:clubId`, `GET /players/me` and the public profile: the kit, or null without one that can be
  read (I)
- `seed:clubs` fills the kits, keeps the rows of the clubs and changes nothing when it runs again (I)

### Avatars

- 3D avatar: every choice, unknown fields and the size of the request; same options as the frontend (U, I)
- Save, list, change, equip and delete, only of the own player; limit and names, also concurrent (I)
- An avatar stored before the background existed has the default one; saved, equipped and in the public profile (U, I)
- A 2D avatar from before is answered as the default 3D one, in every route that shows an avatar (U, I)

### Admin panel: chat moderation and player lookup

- `GET /admin/chat/global`, `/admin/chat/club`, `/admin/chat/mutes`, `/admin/players`: order, pages, search with
  the wildcards of LIKE, deleted messages and players, no email (U, I)
- Mute with a required reason, old mutes without one, who muted, unmute; the reason and the admin are not sent to the player (U, I)
- 401 without a session, 403 for a player, 400 for unknown or invalid parameters (U, I)

### Admin panel: seasons

- Season, league, cups, start, cancelled start and manual rollover; the preview saves nothing and has the same
  calendar as what is created from it (I)
- Refused: wrong or repeated names, clubs and competitions, dates in the past or of another season, a skipped rollover
  or an irreversible action without its flag, changes after the first round (I)
- Drafts are deleted with everything in them, after a preview; refused with dates, started rounds, payouts, without a
  confirmation or when created by the rollover; a deleted season does not stop a rollover (I)
- Cups with any name: prizes, squad rule and clubs; wrong ones are refused (I)
- Edit of the rules of a cup: the edited prizes are the ones paid, also in Copa do Brasil and Copa Brazuca; refused after the
  payout; an edit and a payout, or an edit and the start of a round, at the same time (I)
- The rollover repeats only the cups with `repeatInNextSeason`, with their rules (I)
- Requests at the same time, also with the rollover worker, create one season, league and cup; a start and a deletion
  at the same time (I)
- 401 without a session, 403 for a player (I)

### Login

- Rate limit in production: per client behind a trusted proxy; not avoided by changing the IP headers, with or
  without a proxy (I); the client IP is always a valid one (U)

### Environment

- `TRUSTED_PROXIES`: IPs, ranges and names; a number of proxies or a short IP is refused; required in production,
  also when `NODE_ENV` is not set (U)
- Payments: https in production, webhook secret required and long (U)
- `HOST`: localhost by default, or an IP; refused when empty, a number or a name (U)

## Not tested

- Socket.IO: connection, authentication, rooms, `attempt_goal` and the subscribers that emit to the players
- HTTP routes, except `GET /game/status`, `GET /seasons/:seasonId/records`, `GET /players/me`,
  `GET /players/me/cooldowns`, `GET /players/me/invite`, `/players/me/share-claims`, `/admin/share-claims`, `GET /game-rules`, `GET /players/:playerId/profile`, `POST /players` (the success and the 409 of requests at the same time), `PATCH /players/:playerId` (the same), the avatars, the chat moderation and the seasons of the admin panel, the start
  login and the return from Google; session and roles in the other routes
- Payments: the real provider, which has no test environment; the `setInterval` of the worker
- Store purchases with coins
- Club presidency, roles and the squad picking of the Copa Brazuca
- Season pauses, which clubs are promoted and relegated by the rollover, third-place match
- Chat, news, notifications list, transfer market search
- Achievements, except the ones unlocked in the flows above
- The `setInterval` loop of the workers and the real expiration of keys in Redis
