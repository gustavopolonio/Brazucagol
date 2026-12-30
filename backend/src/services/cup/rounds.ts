import { type NewCupRound } from "@/db/schema";
import { type Transaction } from "@/lib/drizzle";
import { insertMissingCupRounds } from "@/repositories/competitionSetupRepository";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

const CUP_ROUNDS: NewCupRound[] = [
  { stage: 0, totalClubs: 2, name: "Final", slug: "final" },
  { stage: 1, totalClubs: 4, name: "Semifinal", slug: "semifinal" },
  { stage: 2, totalClubs: 8, name: "Quarterfinal", slug: "quarterfinal" },
  { stage: 3, totalClubs: 16, name: "Round of 16", slug: "round_of_16" },
  { stage: 4, totalClubs: 32, name: "Round of 32", slug: "round_of_32" },
  { stage: 5, totalClubs: 64, name: "Round of 64", slug: "round_of_64" },
  { stage: 6, totalClubs: 128, name: "Round of 128", slug: "round_of_128" },
];

export const MAX_CUP_CLUBS = Math.max(...CUP_ROUNDS.map((round) => round.totalClubs));

interface SeedCupRoundsProps {
  db: Transaction | DbClient;
}

// The rounds are shared by every cup. Existing ones are kept as they are.
export async function seedCupRounds({ db }: SeedCupRoundsProps): Promise<number> {
  await insertMissingCupRounds({ db, rounds: CUP_ROUNDS });

  return CUP_ROUNDS.length;
}
