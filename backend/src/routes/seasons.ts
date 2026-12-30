import { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "@/lib/drizzle";
import { changeNextSeasonDelay, createSeason } from "@/services/season";
import { assertSeasonNameKeepsRollovers } from "@/services/season/administration";
import {
  getSeasonCompetitions,
  getSeasonRecordsOverview,
  getSeasonsPage,
} from "@/services/season/overview";
import {
  SeasonScheduleError,
  ensureSeasonPauseDeletionOnlyMovesPendingMatches,
  ensureSeasonPausesOnlyOnPendingMatches,
  lockSeasonForReschedule,
  reuseExistingPauseDates,
  scheduleSeasonMatches,
} from "@/services/season/schedule";
import { SeasonAdministrationError } from "@/services/seasonAdministrationError";
import { isFiniteNumber, sortByDateAsc, toRoundStartDate, toZonedDayKey } from "@/utils";
import {
  getCurrentSeason,
  getSeasonById,
  getSeasonStartsAtById,
} from "@/repositories/seasonRepository";
import {
  createSeasonPauses,
  deleteSeasonPauseById,
  deleteSeasonPausesBySeasonId,
  getSeasonPausesBySeasonId,
} from "@/repositories/seasonPausesRepository";
import { paginationQuerySchema } from "@/utils/pagination";

function findDuplicatePauseDays(pauses: Array<{ date: Date }>): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();

  for (const pause of pauses) {
    const key = toZonedDayKey(pause.date);
    if (seen.has(key)) duplicates.add(key);
    seen.add(key);
  }

  return Array.from(duplicates).sort();
}

const MAX_NEXT_SEASON_DELAY_DAYS = 365;

// Database errors carry the SQL text, so only errors written for the client are sent to it.
function getClientErrorMessage(error: unknown, fallbackMessage: string): string {
  return error instanceof SeasonScheduleError ? error.message : fallbackMessage;
}

export async function publicSeasonsRoutes(fastify: FastifyInstance) {
  fastify.get("/seasons", async (request, reply) => {
    const { page, limit } = paginationQuerySchema.parse(request.query);

    try {
      return reply.status(200).send(await getSeasonsPage({ page, limit }));
    } catch (error) {
      request.log.error(error, "Failed to fetch seasons");
      throw new Error(error);
    }
  });

  fastify.get("/seasons/current", async (request, reply) => {
    try {
      const currentSeason = await getCurrentSeason({ db, now: new Date() });

      if (!currentSeason) {
        return reply.status(404).send({ error: "No current season found." });
      }

      return reply.status(200).send(currentSeason);
    } catch (error) {
      request.log.error(error, "Failed to fetch current season");
      throw new Error(error);
    }
  });

  fastify.get("/seasons/:seasonId/competitions", async (request, reply) => {
    const paramsSchema = z.object({
      seasonId: z.uuid(),
    });

    const { seasonId } = paramsSchema.parse(request.params);

    try {
      const competitions = await getSeasonCompetitions(seasonId);

      if (!competitions) {
        return reply.status(404).send({ error: "Season not found." });
      }

      return reply.status(200).send(competitions);
    } catch (error) {
      request.log.error(error, "Failed to fetch season competitions");
      throw new Error(error);
    }
  });

  fastify.get("/seasons/:seasonId/records", async (request, reply) => {
    const paramsSchema = z.object({
      seasonId: z.uuid(),
    });

    const { seasonId } = paramsSchema.parse(request.params);

    try {
      const records = await getSeasonRecordsOverview(seasonId);

      if (!records) {
        return reply.status(404).send({ error: "Season not found." });
      }

      return reply.status(200).send(records);
    } catch (error) {
      request.log.error(error, "Failed to fetch season records");
      throw new Error(error);
    }
  });
}

export async function seasonsRoutes(fastify: FastifyInstance) {
  fastify.post("/seasons", async (request, reply) => {
    const bodySchema = z.object({
      seasonName: z.string().trim().min(1).max(50),
      startsAt: z.iso.datetime({ offset: true }).optional(),
      endsAt: z.iso.datetime({ offset: true }).optional(),
      skipRollover: z.boolean().optional().default(false),
    });

    const { seasonName, startsAt, endsAt, skipRollover } = bodySchema.parse(request.body);

    const parsedStartsAt = startsAt ? new Date(startsAt) : undefined;
    const parsedEndsAt = endsAt ? new Date(endsAt) : undefined;

    if (parsedStartsAt && !isFiniteNumber(parsedStartsAt.getTime())) {
      return reply.status(400).send({ error: "Invalid startsAt datetime." });
    }
    if (parsedEndsAt && !isFiniteNumber(parsedEndsAt.getTime())) {
      return reply.status(400).send({ error: "Invalid endsAt datetime." });
    }

    try {
      const season = await db.transaction(async (transaction) => {
        await assertSeasonNameKeepsRollovers({ db: transaction, seasonName, skipRollover });

        return createSeason(seasonName, {
          db: transaction,
          startsAt: parsedStartsAt,
          endsAt: parsedEndsAt,
        });
      });

      return reply.status(201).send({
        id: season.id,
        seasonName: season.name,
        startsAt: season.startsAt ? season.startsAt.toISOString() : null,
        endsAt: season.endsAt ? season.endsAt.toISOString() : null,
        createdAt: season.createdAt.toISOString(),
      });
    } catch (error) {
      if (error instanceof SeasonAdministrationError) {
        return reply.status(error.statusCode).send({ error: error.code, message: error.message });
      }

      request.log.error(error, "Failed to create season");
      throw new Error(error);
    }
  });

  fastify.patch("/seasons/:seasonId/next-season-delay", async (request, reply) => {
    const paramsSchema = z.object({
      seasonId: z.uuid(),
    });

    const bodySchema = z.object({
      nextSeasonDelayDays: z.number().int().min(0).max(MAX_NEXT_SEASON_DELAY_DAYS),
    });

    const { seasonId } = paramsSchema.parse(request.params);
    const { nextSeasonDelayDays } = bodySchema.parse(request.body);

    const result = await changeNextSeasonDelay({ seasonId, nextSeasonDelayDays });

    if (result === "season_not_found") {
      return reply.status(404).send({ error: "Season not found." });
    }

    if (result === "already_rolled_over") {
      return reply.status(409).send({ error: "The next season was already created." });
    }

    return reply.status(200).send({ seasonId, nextSeasonDelayDays });
  });

  fastify.get("/seasons/:seasonId/pauses", async (request, reply) => {
    const paramsSchema = z.object({
      seasonId: z.uuid(),
    });

    const { seasonId } = paramsSchema.parse(request.params);

    const season = await getSeasonById({ db, seasonId });

    if (!season) {
      return reply.status(404).send({ error: "Season not found." });
    }

    const pauses = await getSeasonPausesBySeasonId({ db, seasonId });

    return reply.status(200).send({
      seasonId,
      pauses: pauses.map((pause) => ({
        id: pause.id,
        date: pause.date.toISOString(),
        reason: pause.reason,
      })),
    });
  });

  fastify.post("/seasons/:seasonId/pauses", async (request, reply) => {
    const paramsSchema = z.object({
      seasonId: z.uuid(),
    });

    const bodySchema = z.object({
      pauses: z.array(
        z.object({
          date: z.iso.datetime({ offset: true }),
          reason: z.string().trim().min(1).max(255).optional(),
        })
      ),
      dryRun: z.boolean().optional().default(false),
    });

    const { seasonId } = paramsSchema.parse(request.params);
    const { pauses, dryRun } = bodySchema.parse(request.body);

    const pausesToCreate: Array<{ date: Date; reason?: string }> = [];

    for (const pause of pauses) {
      const pauseDate = new Date(pause.date);

      if (!isFiniteNumber(pauseDate.getTime())) {
        return reply.status(400).send({ error: "Invalid pause startsAt datetime." });
      }

      pausesToCreate.push({
        date: toRoundStartDate(pauseDate),
        reason: pause.reason,
      });
    }

    const duplicatePauseDays = findDuplicatePauseDays(pausesToCreate);

    if (duplicatePauseDays.length > 0) {
      return reply.status(400).send({
        error: `Duplicate pause date(s): ${duplicatePauseDays.join(", ")}. Only one pause per day is allowed.`,
      });
    }

    const season = await getSeasonStartsAtById({ db, seasonId });

    if (!season) {
      return reply.status(404).send({ error: "Season not found." });
    }

    if (!season.startsAt) {
      return reply.status(400).send({ error: "Season is missing startsAt. Schedule it first." });
    }

    try {
      const result = await db.transaction(async (tx) => {
        const lockedSeason = await lockSeasonForReschedule({ db: tx, seasonId });

        if (!lockedSeason?.startsAt) {
          throw new SeasonScheduleError("Season is missing startsAt. Schedule it first.");
        }

        await ensureSeasonPausesOnlyOnPendingMatches({
          db: tx,
          seasonId,
          pausesToCreate,
        });

        if (!dryRun) {
          const existingPauses = await getSeasonPausesBySeasonId({ db: tx, seasonId });

          await createSeasonPauses({
            db: tx,
            seasonId,
            pauses: reuseExistingPauseDates({ pausesToCreate, existingPauses }),
          });
        }

        const allPauses = await getSeasonPausesBySeasonId({ db: tx, seasonId });
        const allPausesByDate = allPauses.map((pause) => ({ date: pause.date }));

        if (dryRun) {
          allPausesByDate.push(...pausesToCreate.map((pause) => ({ date: pause.date })));
          sortByDateAsc(allPausesByDate);
        }

        const uniquePausesByDay = new Map<string, { date: Date }>();

        for (const pause of allPausesByDate) {
          const dayKey = toZonedDayKey(pause.date);
          if (!uniquePausesByDay.has(dayKey)) {
            uniquePausesByDay.set(dayKey, pause);
          }
        }

        const pausesForSchedule = sortByDateAsc(Array.from(uniquePausesByDay.values())).map(
          (pause) => ({ date: pause.date })
        );

        return scheduleSeasonMatches({
          db: tx,
          seasonId,
          seasonStartsAt: lockedSeason.startsAt,
          pauses: pausesForSchedule,
          dryRun: dryRun,
          requireAllPendingMatches: false,
        });
      });

      return reply.status(200).send({
        seasonId,
        dryRun: dryRun,
        endsAt: result.seasonEndsAt.toISOString(),
      });
    } catch (error) {
      request.log.error(error, "Failed to create season pauses");
      return reply.status(400).send({
        error: getClientErrorMessage(error, "Failed to create season pauses."),
      });
    }
  });

  fastify.delete("/seasons/:seasonId/pauses/:pauseId", async (request, reply) => {
    const paramsSchema = z.object({
      seasonId: z.uuid(),
      pauseId: z.uuid(),
    });

    const { seasonId, pauseId } = paramsSchema.parse(request.params);

    const season = await getSeasonStartsAtById({ db, seasonId });

    if (!season) {
      return reply.status(404).send({ error: "Season not found." });
    }

    if (!season.startsAt) {
      return reply.status(400).send({ error: "Season is missing startsAt. Schedule it first." });
    }

    try {
      const result = await db.transaction(async (tx) => {
        const lockedSeason = await lockSeasonForReschedule({ db: tx, seasonId });

        if (!lockedSeason?.startsAt) {
          throw new SeasonScheduleError("Season is missing startsAt. Schedule it first.");
        }

        const [deletedPause] = await deleteSeasonPauseById({ db: tx, seasonId, pauseId });

        if (!deletedPause) throw new SeasonScheduleError("Pause not found.");

        await ensureSeasonPauseDeletionOnlyMovesPendingMatches({
          db: tx,
          seasonId,
          pauseDate: deletedPause.date,
        });

        const pauses = await getSeasonPausesBySeasonId({ db: tx, seasonId });

        return scheduleSeasonMatches({
          db: tx,
          seasonId,
          seasonStartsAt: lockedSeason.startsAt,
          pauses: pauses.map((pause) => ({ date: pause.date })),
          dryRun: false,
          requireAllPendingMatches: false,
        });
      });

      return reply.status(200).send({
        seasonId,
        endsAt: result.seasonEndsAt.toISOString(),
      });
    } catch (error) {
      request.log.error(error, "Failed to delete season pause");
      return reply.status(400).send({
        error: getClientErrorMessage(error, "Failed to delete season pause."),
      });
    }
  });

  fastify.post("/seasons/:seasonId/schedule", async (request, reply) => {
    const paramsSchema = z.object({
      seasonId: z.uuid(),
    });

    const bodySchema = z.object({
      seasonStartsAt: z.iso.datetime({ offset: true }),
      pauses: z
        .array(
          z.object({
            date: z.iso.datetime({ offset: true }),
            reason: z.string().trim().min(1).max(255).optional(),
          })
        )
        .optional()
        .default([]),
      dryRun: z.boolean().optional().default(false),
    });

    const { seasonId } = paramsSchema.parse(request.params);
    const {
      seasonStartsAt: seasonStartsAtBodyInput,
      pauses: pausesBodyInput,
      dryRun,
    } = bodySchema.parse(request.body);

    const seasonStartsAtInput = new Date(seasonStartsAtBodyInput);
    if (!isFiniteNumber(seasonStartsAtInput.getTime())) {
      return reply.status(400).send({ error: "Invalid startsAt datetime." });
    }

    const seasonStartsAt = toRoundStartDate(seasonStartsAtInput);

    const pauses: Array<{ date: Date; reason?: string }> = [];

    for (const pause of pausesBodyInput) {
      const pauseDate = new Date(pause.date);
      if (!isFiniteNumber(pauseDate.getTime())) {
        return reply.status(400).send({ error: "Invalid pause startsAt datetime." });
      }

      pauses.push({
        date: toRoundStartDate(pauseDate),
        reason: pause.reason,
      });
    }

    const duplicateDays = findDuplicatePauseDays(pauses);

    if (duplicateDays.length > 0) {
      return reply.status(400).send({
        error: `Duplicate pause date(s): ${duplicateDays.join(", ")}. Only one pause per day is allowed.`,
      });
    }

    try {
      const seasonSchedule = await db.transaction(async (tx) => {
        if (!dryRun) {
          await lockSeasonForReschedule({ db: tx, seasonId });
          await deleteSeasonPausesBySeasonId({ db: tx, seasonId }); // Deleting possible pauses already created for this season

          if (pauses.length !== 0) {
            await createSeasonPauses({ db: tx, seasonId, pauses });
          }
        }

        return scheduleSeasonMatches({
          db: tx,
          seasonId,
          seasonStartsAt,
          pauses: pauses.map((pause) => ({ date: pause.date })),
          dryRun: dryRun,
        });
      });

      return reply.status(200).send({
        seasonId,
        seasonStartsAt: seasonStartsAt.toISOString(),
        seasonEndsAt: seasonSchedule.seasonEndsAt.toISOString(),
        dryRun: dryRun,
        rounds: seasonSchedule.schedule.map((round) => {
          const base = {
            date: round.date.toISOString(),
            competitionId: round.competitionId,
            type: round.competitionType,
          };

          return round.kind === "league"
            ? { ...base, leagueRound: round.leagueRound }
            : { ...base, cupRoundId: round.cupRoundId, cupStage: round.cupStage };
        }),
      });
    } catch (error) {
      request.log.error(error, "Failed to schedule season matches");
      return reply.status(400).send({
        error: error instanceof Error ? error.message : "Failed to schedule season matches.",
      });
    }
  });
}
