import { importWithoutStartingWorker, useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq, sql } from "drizzle-orm";
import Fastify, { type FastifyInstance } from "fastify";
import { STANDARD_CUP_RULES, type StoredCupRules } from "@/config/cupRules";
import { competitions, matches, rewardPayouts, users } from "@/db/schema";
import {
  createClub,
  createCup,
  createCupMatch,
  createLeague,
  createSeason,
  createSessionCookie,
  getVipItemId,
  HOUR_IN_SECONDS,
  readClubCoins,
  readClubItemQuantity,
} from "@/integrationTests/fixtures";
import { db } from "@/lib/drizzle";
import { adminRoutes } from "@/plugins/adminRoutes";
import { errorHandler } from "@/plugins/errorHandler";
import { getStoredCupRulesForPayout, listFinishedCups } from "@/repositories/cupRepository";
import { tryCreateRewardPayout } from "@/repositories/rewardPayoutsRepository";
import { processCupPrizes } from "@/services/clubPrizesService";
import { editCupRules } from "@/services/season/cupRulesEdit";

const { runClubPrizesOnce } = await importWithoutStartingWorker(
  () => import("@/workers/seasonLeaderboardRewardsWorker")
);

const NOW = new Date("2026-03-10T15:30:00.000Z");
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const OLD_RULES: StoredCupRules = {
  prizes: [
    { coins: 10, vipQuantity: 1 },
    { coins: 5, vipQuantity: 0 },
  ],
  usesSquads: false,
};
const NEW_PRIZES = [
  { coins: 3000, vipQuantity: 7 },
  { coins: 2000, vipQuantity: 0 },
  { coins: 1000, vipQuantity: 5 },
];
const PAID_NEW_PRIZES = [
  [3000, 7],
  [2000, 0],
  [1000, 5],
];

let fastify: FastifyInstance;
let adminCookie: string;
let seasonId: string;

useIntegrationServices({ now: NOW });

before(async () => {
  fastify = Fastify();
  fastify.setErrorHandler(errorHandler);
  fastify.register(adminRoutes);
  await fastify.ready();
});

after(() => fastify.close());

beforeEach(async () => {
  const [{ adminUserId }] = await db
    .insert(users)
    .values({ name: "Admin", email: "admin@throwaway.test", role: "admin" })
    .returning({ adminUserId: users.id });
  adminCookie = await createSessionCookie(adminUserId);
  seasonId = await createSeason({
    startsAt: new Date("2026-02-01T22:00:00.000Z"),
    endsAt: new Date("2026-03-20T22:00:00.000Z"),
  });
});

async function editCup(cupId: string, payload: object, editedSeasonId = seasonId) {
  const response = await fastify.inject({
    method: "PATCH",
    url: `/admin/seasons/${editedSeasonId}/cups/${cupId}`,
    payload,
    headers: { cookie: adminCookie },
  });
  return { status: response.statusCode, body: response.json() };
}

async function assertEditRefused(
  cupId: string,
  payload: object,
  expectedStatus: number,
  expectedError: string
) {
  const { status, body } = await editCup(cupId, payload);
  assert.deepEqual([status, body.error], [expectedStatus, expectedError], JSON.stringify(body));
}

async function readStoredRules(cupId: string) {
  const [cup] = await db.select().from(competitions).where(eq(competitions.id, cupId));
  return cup.cupRules;
}

// Returns the champion, the finalist and the third place.
async function finishCup(cupId: string): Promise<string[]> {
  const [champion, finalist, third, fourth] = await Promise.all(
    [1, 2, 3, 4].map((placement) => createClub(`${placement} of ${cupId}`))
  );
  const finishedMatch = {
    roundSlug: "final" as const,
    competitionId: cupId,
    status: "finished" as const,
    date: new Date("2026-03-08T22:00:00.000Z"),
  };
  await createCupMatch({
    ...finishedMatch,
    clubHomeId: finalist,
    clubAwayId: champion,
    winnerClubId: champion,
  });
  await createCupMatch({
    ...finishedMatch,
    clubHomeId: third,
    clubAwayId: fourth,
    winnerClubId: third,
    isThirdPlace: true,
  });
  return [champion, finalist, third];
}

async function readPaidPrizes(clubIds: string[]) {
  const vipItemId = await getVipItemId(24 * HOUR_IN_SECONDS);
  return Promise.all(
    clubIds.map(async (clubId) => [
      await readClubCoins(clubId),
      await readClubItemQuantity(clubId, vipItemId),
    ])
  );
}

// The query of another connection is waiting for a lock. The test timeout ends it if that never happens.
async function waitForBlockedQuery(): Promise<void> {
  let blockedCount = 0;
  while (blockedCount === 0) {
    const { rows } = await db.execute<{ blockedCount: number }>(
      sql`select count(*)::int as "blockedCount" from pg_locks where not granted`
    );
    blockedCount = rows[0].blockedCount;
  }
}

for (const { name, cupRules } of [
  { name: "Copa do Brasil", cupRules: undefined }, // From before the rules were stored
  { name: "Copa do Brasil", cupRules: STANDARD_CUP_RULES.get("Copa do Brasil") },
  { name: "Copa Brazuca", cupRules: STANDARD_CUP_RULES.get("Copa Brazuca") },
  { name: "Copa de Verão", cupRules: OLD_RULES },
]) {
  test(`the edited prizes are the ones paid at the end of the cup, once: ${name}, ${cupRules ? "stored" : "old"} rules`, async () => {
    const cupId = await createCup({ seasonId, name, cupRules });
    const preview = await editCup(cupId, { prizes: NEW_PRIZES, dryRun: true });
    assert.deepEqual(await readStoredRules(cupId), cupRules ?? null);

    const edit = await editCup(cupId, { prizes: NEW_PRIZES, confirm: true });

    const isStandardCup = STANDARD_CUP_RULES.has(name);
    const expectedRules = {
      prizes: NEW_PRIZES,
      usesSquads: name === "Copa Brazuca",
      repeatInNextSeason: isStandardCup,
    };
    assert.deepEqual(edit, {
      status: 200,
      body: { id: cupId, name, ...expectedRules, dryRun: false },
    });
    assert.deepEqual(preview, { status: 200, body: { ...edit.body, dryRun: true } });
    assert.deepEqual(await readStoredRules(cupId), expectedRules);

    const podiumClubIds = await finishCup(cupId);
    await runClubPrizesOnce();
    await runClubPrizesOnce();
    assert.deepEqual(await readPaidPrizes(podiumClubIds), PAID_NEW_PRIZES);

    for (const payload of [
      { prizes: OLD_RULES.prizes, confirm: true },
      { prizes: OLD_RULES.prizes, dryRun: true },
      { usesSquads: true, confirm: true },
      { repeatInNextSeason: !isStandardCup, confirm: true },
    ]) {
      await assertEditRefused(cupId, payload, 409, "cup_prizes_already_paid");
    }
    assert.deepEqual(await readStoredRules(cupId), expectedRules);
  });
}

test("only the prizes of the cup stop an edit, not the rewards of its rounds, and one of them is enough", async () => {
  const cupId = await createCup({ seasonId, name: "Copa de Verão", cupRules: OLD_RULES });
  await db.insert(rewardPayouts).values({ type: "round", periodKey: `${cupId}:${UNKNOWN_ID}` });

  assert.equal((await editCup(cupId, { prizes: NEW_PRIZES, confirm: true })).status, 200);

  await db.insert(rewardPayouts).values({ type: "cup_prize", periodKey: `${cupId}:1` });
  await assertEditRefused(cupId, { prizes: [], confirm: true }, 409, "cup_prizes_already_paid");
});

test("an edit during the payment waits for it and is refused, so the old prizes are all paid", async () => {
  const cupId = await createCup({ seasonId, name: "Copa de Verão", cupRules: OLD_RULES });
  const podiumClubIds = await finishCup(cupId);
  let edit: ReturnType<typeof editCup>;

  // The steps of the first prize, stopped before its commit. The prize itself is left for later
  await db.transaction(async (transaction) => {
    await getStoredCupRulesForPayout({ db: transaction, cupId });
    await tryCreateRewardPayout({ db: transaction, type: "cup_prize", periodKey: `${cupId}:1` });
    edit = editCup(cupId, { prizes: NEW_PRIZES, confirm: true });
    await waitForBlockedQuery();
  });

  const { status, body } = await edit;
  assert.deepEqual([status, body.error], [409, "cup_prizes_already_paid"]);
  await runClubPrizesOnce();
  assert.deepEqual(await readPaidPrizes(podiumClubIds), [
    [0, 0],
    [5, 0],
    [0, 0],
  ]);
});

test("a payment during an edit waits for it and pays only the new prizes", async () => {
  const cupId = await createCup({ seasonId, name: "Copa de Verão", cupRules: OLD_RULES });
  const podiumClubIds = await finishCup(cupId);
  const [finishedCup] = await listFinishedCups({ db }); // Read with the old prizes
  let payment: ReturnType<typeof processCupPrizes>;

  await db.transaction(async (transaction) => {
    await editCupRules({ db: transaction, seasonId, cupId, prizes: NEW_PRIZES });
    payment = processCupPrizes(finishedCup);
    await waitForBlockedQuery();
  });

  assert.deepEqual(await payment, { paidPrizesCount: 3, isPaid: true });
  assert.deepEqual(await readPaidPrizes(podiumClubIds), PAID_NEW_PRIZES);
});

test("prizes can be added to a finished cup that had none, or taken away before they are paid", async () => {
  const cupRules = { prizes: [], usesSquads: false };
  const cupId = await createCup({ seasonId, name: "Copa de Verão", cupRules });
  const otherCupId = await createCup({ seasonId, name: "Copa de Inverno", cupRules: OLD_RULES });
  const podiumClubIds = await finishCup(cupId);
  const otherPodiumClubIds = await finishCup(otherCupId);
  const otherCup = (await listFinishedCups({ db })).find(
    ({ competitionId }) => competitionId === otherCupId
  );
  assert.equal((await editCup(otherCupId, { prizes: [], confirm: true })).status, 200);
  assert.deepEqual(await processCupPrizes(otherCup), { paidPrizesCount: 0, isPaid: false });
  await runClubPrizesOnce();
  assert.equal((await editCup(cupId, { prizes: NEW_PRIZES, confirm: true })).status, 200);

  await runClubPrizesOnce();

  assert.deepEqual(await readPaidPrizes(podiumClubIds), PAID_NEW_PRIZES);
  assert.deepEqual((await readPaidPrizes(otherPodiumClubIds)).flat(), [0, 0, 0, 0, 0, 0]);
});

test("the squad rule only changes before the cup starts, and the other rules also after", async () => {
  const cupId = await createCup({ seasonId, name: "Copa de Verão", cupRules: OLD_RULES });
  const createSemifinal = async () =>
    createCupMatch({
      roundSlug: "semifinal",
      competitionId: cupId,
      clubHomeId: await createClub("Home"),
      clubAwayId: await createClub("Away"),
      date: NOW,
    });
  const semifinalId = await createSemifinal();
  assert.equal((await editCup(cupId, { usesSquads: true, confirm: true })).status, 200);
  assert.equal((await readStoredRules(cupId)).usesSquads, true);

  // The edit waits for a round that is starting
  let edit: ReturnType<typeof editCup>;
  await db.transaction(async (transaction) => {
    await transaction
      .update(matches)
      .set({ status: "in_progress" })
      .where(eq(matches.id, semifinalId));
    edit = editCup(cupId, { usesSquads: false, confirm: true });
    await waitForBlockedQuery();
  });
  const { status, body } = await edit;
  assert.deepEqual([status, body.error], [409, "cup_already_started"]);
  assert.match(body.message, /already started/);

  await db.update(matches).set({ status: "finished" });
  await assertEditRefused(
    cupId,
    { usesSquads: false, prizes: NEW_PRIZES, dryRun: true },
    409,
    "cup_already_started"
  );
  const rules = { prizes: NEW_PRIZES, usesSquads: true, repeatInNextSeason: true };
  assert.equal((await editCup(cupId, { ...rules, confirm: true })).status, 200);
  assert.deepEqual(await readStoredRules(cupId), rules);
});

test("the season list shows the flag, also of cups saved without it", async () => {
  await createCup({ seasonId, name: "Copa Brazuca", cupRules: OLD_RULES });
  await createCup({ seasonId, name: "Copa de Verão", cupRules: OLD_RULES });
  const editedCupId = await createCup({ seasonId, name: "Copa do Brasil" });
  await editCup(editedCupId, { repeatInNextSeason: false, confirm: true });

  const response = await fastify.inject({
    method: "GET",
    url: "/admin/seasons",
    headers: { cookie: adminCookie },
  });

  assert.deepEqual(
    response
      .json()
      .seasons[0].competitions.map(({ name, cupRules }) => [name, cupRules.repeatInNextSeason]),
    [
      ["Copa Brazuca", true],
      ["Copa de Verão", false],
      ["Copa do Brasil", false],
    ]
  );
});

test("wrong rules, cups and seasons are refused without saving anything", async () => {
  const cupId = await createCup({ seasonId, name: "Copa de Verão", cupRules: OLD_RULES });
  const { competitionId: leagueId } = await createLeague({
    seasonId,
    clubIds: [await createClub("Club")],
  });

  for (const payload of [
    { prizes: NEW_PRIZES },
    { confirm: true },
    { name: "Other", confirm: true },
    { repeatInNextSeason: "yes", confirm: true },
    ...[
      [{ coins: 0, vipQuantity: 0 }],
      [{ coins: 1_000_001, vipQuantity: 1 }],
      [{ coins: 1, vipQuantity: 1_001 }],
      [...NEW_PRIZES, { coins: 1, vipQuantity: 1 }],
    ].map((prizes) => ({ prizes, confirm: true })),
  ]) {
    await assertEditRefused(cupId, payload, 400, "ValidationError");
  }
  for (const wrongCupId of [UNKNOWN_ID, leagueId]) {
    await assertEditRefused(
      wrongCupId,
      { prizes: [], confirm: true },
      404,
      "competition_not_found"
    );
  }
  const { status, body } = await editCup(cupId, { prizes: [], confirm: true }, UNKNOWN_ID);
  assert.deepEqual([status, body.error], [404, "season_not_found"]);
  assert.deepEqual(await readStoredRules(cupId), OLD_RULES);
});
