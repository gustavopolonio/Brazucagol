import { type NewCompetition } from "@/db/schema";
import { Transaction } from "@/lib/drizzle";
import { insertCompetition } from "@/repositories/competitionSetupRepository";
import { getSeasonById } from "@/repositories/seasonRepository";

interface CreateCompetitionProps {
  db: Transaction;
  seasonId: string;
  competitionName: string;
  competitionType: NewCompetition["type"];
  cupRules?: NewCompetition["cupRules"]; // Cup only
}

export async function createCompetition({
  db,
  seasonId,
  competitionName,
  competitionType,
  cupRules,
}: CreateCompetitionProps) {
  console.log(`Creating ${competitionType} competition...`);

  const season = await getSeasonById({ db, seasonId });

  if (!season) throw new Error(`Season not found. Season id: ${seasonId}`);

  const competition = await insertCompetition({
    db,
    competition: { seasonId, name: competitionName, type: competitionType, cupRules },
  });

  console.log(`
    ${competitionType} competition created
    id: ${competition.id}
    name: ${competition.name}  
  `);

  return competition;
}
