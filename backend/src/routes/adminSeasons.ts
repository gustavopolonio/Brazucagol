import { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { db } from "@/lib/drizzle";
import { runPreviewableTransaction } from "@/lib/previewTransaction";
import { COPA_BRAZUCA_NAME, COPA_DO_BRASIL_NAME } from "@/services/cup";
import {
  addCupToSeason,
  addLeagueToSeason,
  cancelSeasonStart,
  createDraftSeason,
  startSeason,
} from "@/services/season/administration";
import { getSeasonsPageForAdmin } from "@/services/season/overview";
import { rolloverSeason, type SeasonRolloverNotReadyReason } from "@/services/season/rollover";
import { SeasonAdministrationError } from "@/services/seasonAdministrationError";
import { paginationQuerySchema } from "@/utils/pagination";

const seasonParamsSchema = z.object({ seasonId: z.uuid() });

const createSeasonBodySchema = z.strictObject({
  name: z.string().trim().min(1).max(50),
  skipRollover: z.boolean().default(false),
});

// These actions cannot be undone (a start can, until the first round), so they need confirm: true.
// dryRun: true returns what would be created, without saving it.
const confirmationSchema = z.strictObject({
  dryRun: z.boolean().default(false),
  confirm: z.boolean().default(false),
});

function isPreviewOrConfirmed({ dryRun, confirm }: z.infer<typeof confirmationSchema>): boolean {
  return dryRun || confirm;
}

const CONFIRMATION_ISSUE = {
  path: ["confirm"],
  message: "confirm must be true, or dryRun to preview without saving",
};

const createLeagueBodySchema = confirmationSchema
  .extend({ divisionClubIds: z.array(z.array(z.uuid())).optional() })
  .refine(isPreviewOrConfirmed, CONFIRMATION_ISSUE);

const createCupBodySchema = confirmationSchema
  .extend({
    // The prizes and the squad rule depend on the name of the cup, so only these are accepted.
    name: z.enum([COPA_DO_BRASIL_NAME, COPA_BRAZUCA_NAME]),
    clubIds: z.array(z.uuid()).optional(),
  })
  .refine(isPreviewOrConfirmed, CONFIRMATION_ISSUE);

const startSeasonBodySchema = confirmationSchema
  .extend({
    startsAt: z.iso.datetime({ offset: true }).transform((startsAt) => new Date(startsAt)),
    skipRollover: z.boolean().default(false),
  })
  .refine(isPreviewOrConfirmed, CONFIRMATION_ISSUE);

const rolloverBodySchema = confirmationSchema.refine(isPreviewOrConfirmed, CONFIRMATION_ISSUE);

const cancelStartBodySchema = z.strictObject({ confirm: z.literal(true) });

const ROLLOVER_NOT_READY_MESSAGES: Record<SeasonRolloverNotReadyReason, string> = {
  season_not_ended: "The season has not ended yet.",
  season_without_matches: "The season has no matches.",
  matches_not_finished: "The season still has matches to finish.",
  rewards_not_paid: "The rewards of the season were not all paid yet.",
  later_season_exists: "A later season was already created by hand.",
};

function replyWithSeasonAdministrationError(error: unknown, reply: FastifyReply) {
  if (error instanceof SeasonAdministrationError) {
    return reply.status(error.statusCode).send({ error: error.code, message: error.message });
  }

  throw error;
}

export async function adminSeasonsRoutes(fastify: FastifyInstance) {
  fastify.get("/admin/seasons", async (request, reply) => {
    const { page, limit } = paginationQuerySchema.strict().parse(request.query);

    return reply.status(200).send(await getSeasonsPageForAdmin({ page, limit }));
  });

  fastify.post("/admin/seasons", async (request, reply) => {
    const { name, skipRollover } = createSeasonBodySchema.parse(request.body);

    try {
      const season = await db.transaction((transaction) =>
        createDraftSeason({ db: transaction, seasonName: name, skipRollover })
      );

      return reply.status(201).send(season);
    } catch (error) {
      return replyWithSeasonAdministrationError(error, reply);
    }
  });

  fastify.post("/admin/seasons/:seasonId/leagues", async (request, reply) => {
    const { seasonId } = seasonParamsSchema.parse(request.params);
    const { divisionClubIds, dryRun } = createLeagueBodySchema.parse(request.body);

    try {
      const league = await runPreviewableTransaction({
        dryRun,
        run: (transaction) => addLeagueToSeason({ db: transaction, seasonId, divisionClubIds }),
      });

      return reply
        .status(dryRun ? 200 : 201)
        .send({ ...league, id: dryRun ? null : league.id, dryRun });
    } catch (error) {
      return replyWithSeasonAdministrationError(error, reply);
    }
  });

  fastify.post("/admin/seasons/:seasonId/cups", async (request, reply) => {
    const { seasonId } = seasonParamsSchema.parse(request.params);
    const { name, clubIds, dryRun } = createCupBodySchema.parse(request.body);

    try {
      const cup = await runPreviewableTransaction({
        dryRun,
        run: (transaction) =>
          addCupToSeason({ db: transaction, seasonId, cupName: name, drawnClubIds: clubIds }),
      });

      return reply.status(dryRun ? 200 : 201).send({ ...cup, id: dryRun ? null : cup.id, dryRun });
    } catch (error) {
      return replyWithSeasonAdministrationError(error, reply);
    }
  });

  fastify.post("/admin/seasons/:seasonId/start", async (request, reply) => {
    const { seasonId } = seasonParamsSchema.parse(request.params);
    const { startsAt, skipRollover, dryRun } = startSeasonBodySchema.parse(request.body);

    try {
      const calendar = await runPreviewableTransaction({
        dryRun,
        run: (transaction) => startSeason({ db: transaction, seasonId, startsAt, skipRollover }),
      });

      return reply.status(200).send({ ...calendar, dryRun });
    } catch (error) {
      return replyWithSeasonAdministrationError(error, reply);
    }
  });

  fastify.post("/admin/seasons/:seasonId/cancel-start", async (request, reply) => {
    const { seasonId } = seasonParamsSchema.parse(request.params);
    cancelStartBodySchema.parse(request.body);

    try {
      await db.transaction((transaction) => cancelSeasonStart({ db: transaction, seasonId }));

      return reply.status(204).send();
    } catch (error) {
      return replyWithSeasonAdministrationError(error, reply);
    }
  });

  fastify.post("/admin/seasons/:seasonId/rollover", async (request, reply) => {
    const { seasonId } = seasonParamsSchema.parse(request.params);
    const { dryRun } = rolloverBodySchema.parse(request.body);

    try {
      const result = await rolloverSeason(seasonId, { dryRun });

      if (result.status === "not_ready") {
        return reply
          .status(409)
          .send({ error: result.reason, message: ROLLOVER_NOT_READY_MESSAGES[result.reason] });
      }

      if (result.status === "already_rolled_over") {
        return reply.status(409).send({
          error: "already_rolled_over",
          message: "The next season was already created.",
          nextSeasonId: result.seasonId,
        });
      }

      return reply.status(dryRun ? 200 : 201).send({
        dryRun,
        seasonId: dryRun ? null : result.seasonId,
        seasonName: result.seasonName,
        startsAt: result.startsAt,
        endsAt: result.endsAt,
      });
    } catch (error) {
      return replyWithSeasonAdministrationError(error, reply);
    }
  });
}
