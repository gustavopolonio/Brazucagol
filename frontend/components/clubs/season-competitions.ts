import type { competitionsApi, Season, SeasonCompetitions } from "@/lib/competitions-api";

/** The current season and its competitions, or `null` while no season was created. */
export type LoadSeasonCompetitions = (
  signal: AbortSignal,
) => Promise<(SeasonCompetitions & { season: Season }) | null>;

/** More than one tab of the club needs them: they are loaded only once, but a failure or no season is tried again. */
export function createSeasonCompetitionsLoader({
  getCurrentSeason,
  getSeasonCompetitions,
}: Pick<typeof competitionsApi, "getCurrentSeason" | "getSeasonCompetitions">): LoadSeasonCompetitions {
  let loadedCompetitions: Awaited<ReturnType<LoadSeasonCompetitions>> = null;

  return async (signal) => {
    if (loadedCompetitions) {
      return loadedCompetitions;
    }

    const season = await getCurrentSeason(signal);

    if (season) {
      loadedCompetitions = { ...(await getSeasonCompetitions(season.id, signal)), season };
    }

    return loadedCompetitions;
  };
}
