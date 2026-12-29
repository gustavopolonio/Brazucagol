import { clubDivisionMovements, type NewClubDivisionMovement } from "@/db/schema";
import { Transaction } from "@/lib/drizzle";

interface CreateClubDivisionMovementsProps {
  db: Transaction;
  movements: NewClubDivisionMovement[];
}

export async function createClubDivisionMovements({
  db,
  movements,
}: CreateClubDivisionMovementsProps): Promise<void> {
  await db.insert(clubDivisionMovements).values(movements);
}
