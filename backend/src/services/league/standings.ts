import { getLeagueById, listLeagueDivisions } from "@/repositories/leagueRepository";
import { listLeagueStandings } from "@/repositories/leagueStandingsRepository";

export async function getLeagueStandingsByDivision(leagueId: string) {
  const league = await getLeagueById(leagueId);

  if (!league) {
    return null;
  }

  const [divisions, standings] = await Promise.all([
    listLeagueDivisions([leagueId]),
    listLeagueStandings(leagueId),
  ]);

  return {
    id: league.id,
    name: league.name,
    divisions: divisions.map((division) => ({
      number: division.divisionNumber,
      name: division.name,
      standings: standings
        .filter((standing) => standing.divisionNumber === division.divisionNumber)
        .map(({ divisionNumber: _divisionNumber, ...standing }, index) => ({
          position: index + 1,
          ...standing,
        })),
    })),
  };
}
