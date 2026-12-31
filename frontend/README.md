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
| `NEXT_PUBLIC_INSTAGRAM_HANDLE` | Instagram account of the game, which the players tag in `/compartilhar`. Without it, `brazucagol`. Read when the app is built. |

**Without `NEXT_PUBLIC_SERVER_URL` the app runs on mock data**: every screen opens without login, and there is
no session, API request or socket. This is only for working on the screens without a backend. Always set it in
a real deploy, because without it nobody is asked to log in.

With it, every screen inside `GameLayout` asks for a login, and for a player. The backend must run with this
app's exact origin in `CLIENT_URL`, and both must be on the same site (the session cookie is `SameSite=Lax`).

## Login

The API only has the login with Google (`backend/src/lib/auth.ts`), and the first one creates the account. So there
is one screen for both, without a password. `components/session/SessionGuard.tsx` shows it in the address that the
user opened, and Google comes back to that same address, with its query and hash. `/entrar` is the same screen in an
address of its own: it goes to the home when the user has a player, and it is where to see the screen with mock data.

A login that fails comes back to `/entrar?error=<code>`: the API chooses that address, from its `CLIENT_URL`.
`lib/google-login.ts` has the text of each known code, and the code is taken out of the address. A user without a
player sees "Crie seu jogador" (#181).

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
  (level, goals, club and VIP) for the header, "Minha conta" and `/niveis`. It loads the profile when the
  session is ready, and again after a goal, a reconnection, a failure or the end of the VIP. Call its `refresh()`
  after an action that changes the player.
- `components/profile/ProfilePage.tsx`: `/perfil` and `/jogadores/[playerId]`, the profile of any player, show the same
  `GET /players/:playerId/profile`, which has only what anyone can know. `/perfil` asks for the player of
  `stores/playerProfileStore.ts` and loads again after each goal. `PlayerLink.tsx` is the link to it, in `/ranking`, in
  the members of a club and in the header of a private chat. "Mensagem privada" sends with the chat client, with the same
  draft of that chat. With mock data there is only one profile, so no name is a link.
- `components/settings/DeleteAccountModal.tsx`: "Excluir conta" in `/configuracoes`. The nickname has to be typed as it is. It
  calls `DELETE /users`, logs out and opens `/entrar` as a new page, so that nothing of the player stays in memory. A failure
  keeps the window open with "Tentar novamente". With mock data it only closes the window. What the API deletes and keeps is
  in "Account deletion" of the README of the backend.
- `lib/game-status.ts`: `getGameStatusClient()` keeps `stores/gameStatusStore.ts` equal to `GET /game/status` (season, round
  and time of the server), for the top bar (`components/layout/RoundClock.tsx`). The clock counts to the end of the round, or
  to the start of the next one. How long is left comes only from the dates of the server, so a device with a wrong clock shows
  the right time. No event of the socket tells that a round changed: the status is loaded again when the time of the round is
  over, then every 10 s until the workers of the server change it, once a minute while the tab is visible, and after a
  reconnection. After a failure the clock goes on until the time of the round is over.
- `components/homepage/SeasonRecordBox.tsx`: the records of the current season (`GET /seasons/:seasonId/records`) below the
  rankings of the hour and of the round, loaded again once a minute while the tab is visible. The date is when the server saved
  the record, right after the hour or the round ended. Of the players with the same record it shows the first 3, by name.
- The top bar and the season records need a backend with `GET /game/status` and `recordedAt` in the records (#233). Without
  them the top bar and the records, also in `/premiacoes`, show an error.
- `lib/avatar.ts`: `getAvatarClient()` keeps `stores/playerAvatar3dStore.ts` equal to `GET /players/me/avatar`, for the
  header, `/perfil` and the kick scenes. Its `save()` and `equip()` change it. Until it is loaded the avatar cannot be
  edited, and a kick uses the default one. The editor keeps what was not saved in `stores/avatarDraftStore.ts`, and
  opens again with it after a login. The look of a player that is not created yet is kept there too. The background
  ("Editar fundo") is one of the choices of the avatar, so each saved avatar has its own. Every option, color and default
  of `components/avatar3d` is also in
  `backend/src/utils/avatarConfig.ts`: change both, or a test of the backend fails.
- `lib/screen-refresh.ts` and `lib/keep-last-data.ts`: for a screen that loads its data again after an event of the
  socket (`/noticias` after `news:published`, `/conquistas` after an unlocked achievement) and after a reconnection.
  When that fails, the screen keeps what it had and offers to try again.
- `components/news/news-markdown.ts`: rules of the body of a post, which is markdown. HTML is shown as text, and
  images need an http(s) address. A link needs one too, and opens in another tab, or the path of a screen of the game,
  such as `[Mercado](/mercado?a=1#b)`, and opens in the same one. Any other link, such as `mailto:` or `../mercado`,
  is only its text, and so is an address without the marks of a link. Nobody checks that the screen exists. Lists,
  quotes, links, bold and italics work up to the 20,000 characters of the API, but some bodies would stop the page and
  are shown as plain text: the ones with more than 40 columns of spaces, quotes and lists before the text of a line
  (a tab is 4), 60 marks that are opened and not closed, 1,000 loose asterisks after a word, 2,000 items of lists and
  lines of quotes, 500 lines of `---` or `===`, or 4,500 marks of bold and italics. The title and the summary are always
  plain text. It uses `react-markdown`, which never renders HTML by default, and `remark-breaks`, for
  the single line breaks: about 37 KB (gzip), loaded only by `/noticias/[newsId]` and `/admin`.
- `components/session/AdminGuard.tsx`: shows `/admin`, `/admin/pagamentos` and `/admin/compartilhamentos` only when the `role` of the session is `admin` (the `admin` status
  of `usePlayerSession()`), and "Página não encontrada" to anyone else. It only hides the screen: the API checks
  `users.role` in every request (`backend/src/lib/authorization.ts`) and answers 403. No screen makes an admin: it is
  a change in the database. An admin cannot create a player nor play, so `/admin` does not use `GameLayout`,
  and `SessionGuard` sends an admin that opens any other screen, or that just logged in, to `/admin`.
- `components/admin/news`: a post is saved only from its preview, which is the `NewsArticleContent` of the page of the
  post. So the preview always follows that page, and shows the markdown the same way (#175). The dates are in Brasília time, and an edit sends only the fields that changed.
- `components/admin/useAdminList.ts`: a list of the chat moderation in `/admin`. "Ver mais" and every action load it again
  from the first item, so it has no repeated or missing items when the chat moves meanwhile.
- `components/admin/seasons`: the seasons, the league and the cups in `/admin`, with the `/admin/seasons` endpoints of
  `backend/README.md`. `SeasonPreviewModal.tsx` sends the action with `dryRun: true`, shows what it would do, and only then
  lets the admin send `confirm: true`. The league and the cup are confirmed with the clubs of the preview, in the same order,
  so what is saved is what was shown. Creating a season and cancelling a start have no preview in the API. When the server
  answers `season_would_block_rollover`, the screen explains it and sends `skipRollover: true` only if the admin insists.
  `lib/admin-season-messages.ts` has the text of each refusal, and a test reads the codes of the backend: a new 409 without
  a text fails it. The limits of the prizes and the names of the standard cups are copies in `admin-seasons-view.ts`.
- `components/admin/payments`: `/admin/pagamentos`, the payments of `GET /admin/payments/reviews`, which were not credited and
  wait for a person. See "Runbook" in `backend/README.md`. "Creditar" starts with the codes of the payment, which can be
  changed, and only credits what InfinitePay confirms. The server can answer 200 without crediting (`needs_review`), and the
  screen then says that nothing was credited. "Resolvido" only takes the payment out of the list: never use it after a credit,
  which already does that. `lib/admin-payment-messages.ts` has the text of each refusal, in Portuguese. A test reads the
  reasons and the status of the orders from the backend: a new one without a text fails it.
- `components/admin/share-claims`: `/admin/compartilhamentos`, the Stories that the players say to have posted and that wait for an
  admin (`GET /admin/share-claims?status=pending`). "Aprovar" gives the VIP and is safe to repeat. "Recusar" needs a reason, which
  the player reads. See "Share on Instagram" in `backend/README.md`.
- `lib/item-lots.ts`: when the items expire (#227), for `/inventario`, "Cofre" and "Gestão" of a club. It needs a backend with
  the `lots` and `expiredItems` of `GET /players/items` and `GET /clubs/:clubId/items` (PR #230): without them these screens show
  an error. The server says what expired; the device only counts the days, in Brasília time. The notifications have their own
  text, with the date in place of the days, because they are read later.
- `lib/items-refresh.ts` and `components/inventory/useItemsRefresh.ts`: while an item that can expire is on one of these
  screens, the items are loaded again once a minute and when the tab is visible again. So an expired item can still be used
  or given on the screen for up to a minute, and the server refuses it. The clock of the device decides nothing: only an item
  that the server sends as expired says "venceu em", and one with a past date that the server still sends as valid says
  "vencimento: ... (confirmando...)". When the items cannot be loaded again, the last ones stay with a notice.
- `components/inventory/vip-time.ts`: the 21 days of active VIP are a copy of `backend/src/config/vip.ts`, only to show how
  much still fits. The server refuses the VIP above it, with `active_vip_limit_exceeded`, and the message uses its numbers.
  With mock data, `/inventario` has 7 days of active VIP, so the VIP of 15 days shows that refusal, and an expired VIP.
- `components/store/ServerStore.tsx`: `/loja` with the items and the prices of `GET /store/items`, the coins and the
  purchases of the player. The names with `coinPriceCents` are whole coins, not cents. `buy-store-item.ts` buys with coins,
  here and in "Comprar passe" of `/trocar-time`, and then updates the header and the profile. A type of item that the app
  does not know is shown in "Outros". The cart is only in the mock data (`MockStore.tsx`), where "Finalizar compra" only
  shows a message.
- `components/store/usePaymentOrder.ts`: the purchase in real money. It asks the API for an order, only with the item and the
  quantity, and leaves the app to the page of InfinitePay. The player comes back to `/loja` with the codes of the payment
  in the address: they are taken out of it and sent to the API, which asks the provider if the payment is real. The notice
  (`PaymentOrderNotice.tsx`) checks the order for about two minutes, and then the player can check it with a button. The last
  purchase stays in `localStorage` until it ends, so it also shows up after a reload or a return without paying. When it is
  paid, the store and the profile are loaded again. See "Payments" in `backend/README.md`.
- `components/rules/useGameRules.ts`: the rules and the prizes of `GET /game-rules`, for `/regras` and `/premiacoes`. No value is
  copied here: `game-rules-data.ts` is only the mock data. The server lets the browser keep the answer for one minute.
- `components/achievements/AchievementUnlockNotice.tsx`: tells about an unlocked achievement in any screen, with a
  link to `/conquistas`. It stays below the kick scenes, which must not show the result of the kick too early.
- `components/create-player/CreatePlayerScreen.tsx`: nickname, club, avatar and confirmation for a logged in user without
  a player. `SessionGuard` shows it in any address, and opens the game there when the session has a player. With mock
  data it is only in `/criar-jogador`.
- `lib/invite-code.ts` and `components/invite/InviteCodeKeeper.tsx`: an invite link (`?ref=<code>`) opened in any screen. The code
  goes to `localStorage`, so it survives the login with Google, and leaves the address. The last link is the one that counts.
  `useCreatePlayer.ts` sends it as `inviteCode` and forgets it when the account has a player. The server ignores a wrong code
  without saying so, and a `ref` that is not a code is never kept. Without `localStorage` the code stays in the address.
- `components/invite/InvitePage.tsx`: `/convidar`, with the link of the player and how many rewards it already gave
  (`GET /players/me/invite`). "Compartilhar" is only in the browsers that have it. See "Invite a friend" in `backend/README.md`.
- `components/share/SharePage.tsx`: `/compartilhar`, with the image or the video for the Story, the account to tag, and the `@` that the player
  sends to an admin. `lib/instagram.ts` is the only place with the official account. The image (PNG, 1080x1920) is made in the browser:
  `components/avatar3d/Avatar3dPicture.tsx` draws the avatar once in a hidden canvas, and `story-image.ts` puts it on the
  background of the player with the texts. The crest comes through the image optimizer of Next, because the browser refuses to
  save a canvas with an image of another site. A crest that does not load is left out. On a phone the button opens the share
  sheet with the file; anywhere else, or if the browser refuses, it downloads the image.
- `components/share/StoryVideoRecorder.tsx`: the video for the Story, recorded in the browser. See "Video for the Story".
- `components/penalty/penaltyResult.ts`: turns that outcome into what a kick scene shows, for any action type. The
  scene of the penalty or of the free kick sends its only attempt when the player chooses a direction, and the
  run-up starts with the answer: an answer without a kick (cooldown, offline...) becomes a message. After 8 s the scene gives up, and a result
  that arrives later is shown by the action bar. With mock data the scene draws its own result.
- `components/trail/`: the scene of the trail (tiki-taka), a board of button football. The first pick, a piece of the
  defence, sends the only attempt and restarts the cooldown: the scene says it before, and closing before it costs
  nothing. The ball waits for the result. **The rest is staged**: the picks are never sent and change nothing. With a
  goal the three picks are shown as correct; without one, a step drawn by the scene shows its pick as the wrong one,
  whichever it is. The chance is the `GOAL_PROBABILITY_TRAIL` of the backend, not the number of pieces, so no text may
  say that there is a right piece to find. A scene that is closed before it tells the result cancels nothing: the
  action bar tells it (`showOutcome()` of the gameplay client). A cooldown that starts in another tab locks the first
  pick with the time that is left, like in the kick scenes (`components/penalty/useKickChoice.ts`).
- Mock data only, in development: `?trailReady` ignores the cooldown and `?trailOutcome=goal|missed|error|timeout`
  says the result (`saved`, from the shared list, is also accepted, and is no goal). The ones of the kicks are in
  `components/penalty/penaltyDevelopmentOptions.ts`.

The browser authenticates the socket with the Better Auth session cookie, sent in the handshake. No token is
sent: the cookie is httpOnly and signed, and `session.token` alone would be refused.

**This needs a backend that contains PR #59.** Without it, the backend ignores the cookie and rejects every
socket: the client goes from `connected` to `rejected` in some milliseconds, sends no heartbeat, and tries
again after 2, 10, 30 and then every 60 seconds. Merge order: #54, #59, then this frontend (#116).

The action bar also needs `GET /matches/current` (PR #90) and `GET /players/me/cooldowns` (PR #123): without
them its actions stay disabled. Without PR #53 an offline player gets no result, only the message of the timeout.
Without PR #55 a player that the server took out of play only comes back with a new connection.

### Known gaps

- There is no login with email and password: the backend does not have `emailAndPassword` in its Better Auth
  configuration, so there is no form, no password rules and no "forgot my password".
- The server sends the results to every tab of the player and does not say which one asked. Only goals and misses
  say their action. So two tabs that take the same kick at the same moment show the same (real, counted once)
  result, and an answer such as `cooldown` of another tab can end the wait of a scene: it then shows the message
  instead of the kick, and the action bar shows the real result.
- The header hides the round and the hour goals with real data, because `GET /players/me` does not have them. The search of
  the top bar does nothing yet (#120).
- The top bar calls the season by its name ("Temporada 2026/2027"), because the API does not number the seasons.
- When the clock of the device is changed with the game open, the clock of the round is wrong for up to a minute.
- The profile does not show the representative of the club nor the bio, which the backend does not have. The position is
  the one of `/ranking`, which counts only finished matches, and the goals include the match in progress. The profile of
  another player does not change by itself while it is open.
- The profile of a deleted player is "Jogador aposentado", with the history, the default avatar and no private message. The
  ranking of the home has no links.
- An account without a player cannot be deleted in the app, because `/configuracoes` asks for a player. An admin cannot either:
  the API refuses it.
- The options of the avatar that cost coins are not charged yet, and the API accepts them from everyone (#42).
- "Minha conta" shows the VIP in Brasília time, but the message after using a VIP in the inventory uses the time zone
  of the device.
- `/inventario` and the items of a club follow the items that expire, but not the ones that are received with the screen open.
  Who cannot see the items of the club does not get their dates, so its "VIPs guardados" in "Cofre" only change when the club
  is loaded again. "Minha conta" with mock data does not follow the VIPs used in the inventory.
- With `NEXT_PUBLIC_SERVER_URL` set, every screen asks for login, even rules and news (product decision pending).
- `/niveis` and `/ranking` need `GET /levels` and `GET /rankings/all-time`, which are only in PR #90. Without it
  both screens show an error with a "Tentar novamente" button. Merge #90 before this change (#139).
- The levels seeded by PR #72 have placeholder icons (`level-1`), not addresses, so every level shows a star until
  they have an image. The ranking shows the number of the level, because the API does not send its icon there.
- The home has no news box: news are only in `/noticias`, and no other screen tells about a new one.
- The posts have no category in the API, so `/noticias` shows it only with mock data.
- `/admin` shows the messages of the global chat and of the clubs, but not the private ones, which cannot be deleted
  either. The lists do not change by themselves: a new message shows up after "Buscar", and a mute that ended stays in
  "Jogadores silenciados" until the list is loaded again.
- The reason of a mute is required, and only the admins see it. A mute from before that may not have one, and shows "Sem
  motivo registrado". `GET /admin/players` does not say if the player is already muted, so the search always offers to
  mute and to end the mute.
- "Temporadas" in `/admin` does not change by itself: it is loaded again after each action. The API does not say if the prizes
  of a cup were paid, so "Editar regras" is offered until the next season exists, and the server refuses it after the payment.
- A cup is created without `repeatInNextSeason`, because the API only takes it in an edit. When the choice is not the
  default one, the screen sends an edit right after the creation, and says so if only the edit fails.
- "Temporadas" cannot choose the clubs of each division (they are drawn), nor change the pauses and the days before the next
  season (`/seasons/:seasonId/next-season-delay`).
- `/admin/pagamentos` does not change by itself: it is loaded again after each action. It has no list of orders and does not record
  a refund (`/admin/payments/orders` and `/refund`), so a payment whose webhook never arrived, which is not in the reviews,
  still needs the request of the runbook.
- "Publicar agora" uses the clock of the device: when it is ahead of the server, the post waits until that time.
- An edited or deleted post is not announced by the server: the screen shows it as it was until it is loaded again.
- `/conquistas` shows only the achievements of the logged in player. The ones of another player are in its profile, which
  has them in `GET /players/:playerId/profile`, so `GET /players/:playerId/achievements` is not used. The API has no progress of the locked ones (for example 40 of 100 goals).
- The icons of the achievements are in `components/achievements/AchievementCards.tsx`, by the `iconKey` of
  `backend/src/config/achievements.ts`. A new key shows a medal until it is added there.
- The notice of an unlocked achievement is only shown to a player that is connected at that moment. The others find it
  in the list of notifications, which also links to `/conquistas`.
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
- `usesSquads`, in the cups of `GET /seasons/:seasonId/competitions`, says which ones are played with a squad, and never
  the name. The tab of the squad has the name of the cup, or is "Escalação" when the season has none or more than one:
  with more than one, the player chooses the cup inside it. The cups are loaded with the page for that name. Only the
  members of the club can read the squad: the others see a message in its place, as in "Cofre".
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
- The leaderboards of the home and the crest of the header do not open the page of the club.
- In `/regras` only the numbers and the cups come from the server. The sentences are of the app: a new kind of rule, and the 3
  points of a win and the 1 of a draw, are changed in `components/rules/game-rules-view.ts`.
- `/mercado` shows the transfer proposals with real data. The table with the latest transfers of the game is only
  in the mock data, because no endpoint has them.
- `/mercado` does not use `GET /clubs/:clubId/transfer-proposals`, the list of the proposals that a club sent (#160).
  It shows and cancels only the ones that were sent in the same browser (`stores/sentProposalsStore.ts`), and does not
  know which ones were already answered.
- The header shows the new club right after a transfer. When the transfer waits for the end of the round, no event
  tells that it happened: the header shows the previous club until the profile is loaded again.
- "Comprar passe" in `/trocar-time` only uses coins. With real money it is bought in `/loja`, one kind of item at a time: the
  API accepts more in one order, but there is no cart with the real data.
- Only the last purchase in real money has a notice in `/loja`, and only in the browser where it was made.
- The rename item (#33) and the avatar items show up in `/loja` when `GET /store/items` has them, but nothing uses them yet.
- `POST /store/purchases` does not take the price that the player saw. If it changes while the store is open, the server
  charges the new one.
- `GET /players/purchases` has no pages: `/loja` gets every purchase and shows 20 at a time. It has only what the player
  bought, not the free transfer pass nor the prizes.
- `/convidar` does not change by itself when a friend creates a player: the reward shows up when the screen is opened again. The
  notification arrives at once. The copy button needs https or localhost: in another address the player copies the link by hand.
- `/compartilhar` does not change by itself when an admin decides: the player opens it again. An approval also sends a notification, a
  rejection does not. The share sheet needs https, and nothing tells the app if the player really posted it. The avatar
  has the default kit, not the colors of the club, as in the other screens.
- The video of `/compartilhar` was not tried on a real phone nor posted on Instagram yet. See "Video for the Story".
- Create player: the avatar has the default kit, not the colors of the club. The options with a price cannot be chosen
  there, because a new player has no coins.
- Create player: a name that is taken is only known after the confirmation, which then goes back to the nickname.
- Create player: a store without the transfer pass item (`seed:store-items` not run) gives no free pass. Only the answer
  of `POST /players` says it (`freeTransferPass`), so the screen shows it after the creation and waits for "Entrar em
  campo" to open the game.
- The backend checks the session after it accepts the connection, so even with #59 a socket that it rejects is
  `connected` for some milliseconds first.
- The names and the clubs of the leaderboards need a backend that contains PR #133. Without it, and for deleted
  players, the home shows a label like "Jogador CF3349" and a generic icon.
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

## Video for the Story

The second option of `/compartilhar`: the avatar of the player juggling for 7.2 s (two loops of the clip), with the same
texts as the image. Nothing is sent to a server. It only starts, and only downloads `public/avatar/juggle-animations.glb`, when
the player touches "Gravar vídeo".

- `components/avatar3d/Avatar3dJuggler.tsx` draws the avatar and the ball in a hidden canvas. `story-film.ts` puts each picture
  between the background and the texts, in the canvas that the player sees, and `MediaRecorder` records that canvas. A
  recorder follows the real time, so the pose does too: a slow device gives fewer pictures, never a slower player.
- `story-video.ts` has the rules: formats, sizes, messages, and what happens after each event (`getNextVideoState`).
  `story-video-store.ts` keeps the state and is the only place that revokes the address of a video.

| | |
| --- | --- |
| Format | MP4 with H.264, no sound, 30 pictures per second. Never WebM, which is not a format for a Story |
| Full size | 1080x1920, about 7 MB (target of 8 Mbit/s) |
| Smaller size | 720x1280, about 4.5 MB (target of 5 Mbit/s) |

- **The avatar has the default kit, not the one of the club**, as in the image and in the other screens. The kits of the clubs are
  a feature of their own.
- The app never looks at the version of the browser: `MediaRecorder.isTypeSupported` decides. It is asked for `video/mp4` **with** the
  codec `avc1`, because with only `video/mp4` the browser may save another codec in the file. A browser that says no gets a text
  that explains it, and the image is the way to share.
- Tried on a Mac, with mock data: Chrome 159 (headless) and a WebKit view of macOS 15.3 (`WKWebView`, not the Safari app). Both
  recorded 1080x1920 with H.264. **Not tried: a real phone (Android or iPhone), the Safari app, Edge, Firefox, the share sheet of
  a phone, and posting the video on Instagram.** Chrome writes a fragmented MP4, and nobody checked yet if Instagram accepts it.
- 720x1280 is used from the start on a weak device (the `low` quality of `stores/avatar3dQualityStore.ts`), and in a second try when the
  device refuses 1080x1920 or draws fewer than 20 pictures per second. It also uses the simple lights of `low`. With
  fewer than 12 per second in this size too, there is no video.
- A browser does not draw a page that is not on the screen. The recording stops there, and another one starts when the player
  is back, with a notice.
- Cancelling, changing to "Imagem" or leaving the screen stops the recording and frees the canvases and the GPU. A video that is
  ready stays while the player is in the screen.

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
       INFINITEPAY_WEBHOOK_SECRET=throwaway-secret-only-for-local-checks \
       INFINITEPAY_API_BASE_URL=http://localhost:1 \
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
   - `http://localhost:3312/login/without-player`: "create player" screen, no socket;
   - `http://localhost:3312/login/missing-player`: the client connects and the server rejects it.

   For `/admin`, open `without-player` once, and then make it an admin in the **throwaway** database:
   `psql -h localhost -p 55416 -U postgres throwaway_brazucagol -c "update users set role = 'admin' where name = 'without-player'"`.

   `redis-cli -p 56416 zrange gameplay:v1:online_players 0 -1 withscores` shows the last heartbeat. Use
   `localhost`, not `127.0.0.1`: the API answers there too, but without the socket.
7. Stop the three servers and remove the rest:

   ```sh
   docker stop throwaway-postgres throwaway-redis
   git worktree remove ../brazucagol-throwaway-backend   # from the root of this branch
   ```
