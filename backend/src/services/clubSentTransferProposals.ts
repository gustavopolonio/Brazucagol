import { z } from "zod";
import { clubTransferProposalStatusEnum } from "@/db/schema";
import { db } from "@/lib/drizzle";
import {
  countSentClubTransferProposals,
  listSentClubTransferProposals,
} from "@/repositories/clubTransferProposalsRepository";
import { assertClubLeaderRoleAccess, getActorMembershipForClub } from "@/services/clubAccess";
import { getPaginationOffset, type Pagination } from "@/utils/pagination";

export const clubSentTransferProposalsPageSchema = z.strictObject({
  proposals: z.array(
    z.strictObject({
      id: z.uuid(),
      // A proposal past `expiresAt` stays "pending" until the expiration worker resolves it
      status: z.enum(clubTransferProposalStatusEnum.enumValues),
      targetPlayer: z.strictObject({ id: z.uuid(), name: z.string() }),
      createdAt: z.iso.datetime(),
      expiresAt: z.iso.datetime(),
    })
  ),
  page: z.number().int().positive(),
  limit: z.number().int().positive(),
  total: z.number().int().nonnegative(),
});

export type ClubSentTransferProposalsPage = z.infer<typeof clubSentTransferProposalsPageSchema>;

interface GetClubSentTransferProposalsPageParams extends Pagination {
  userId: string;
  clubId: string;
}

export async function getClubSentTransferProposalsPage({
  userId,
  clubId,
  page,
  limit,
}: GetClubSentTransferProposalsPageParams): Promise<ClubSentTransferProposalsPage> {
  const actorMembership = await getActorMembershipForClub({ userId, clubId });

  assertClubLeaderRoleAccess(
    actorMembership.role,
    "Actor does not have permission to access this club resource."
  );

  const [proposals, total] = await Promise.all([
    listSentClubTransferProposals({
      db,
      proposerClubId: clubId,
      limit,
      offset: getPaginationOffset({ page, limit }),
    }),
    countSentClubTransferProposals({ db, proposerClubId: clubId }),
  ]);

  return clubSentTransferProposalsPageSchema.parse({
    proposals: proposals.map((proposal) => ({
      ...proposal,
      createdAt: proposal.createdAt.toISOString(),
      expiresAt: proposal.expiresAt.toISOString(),
    })),
    page,
    limit,
    total,
  });
}
