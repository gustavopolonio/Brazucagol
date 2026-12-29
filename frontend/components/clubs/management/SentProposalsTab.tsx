"use client";

import Link from "next/link";
import { useState } from "react";

import { ClubSection } from "@/components/clubs/ClubSection";
import { PROPOSALS_PER_PAGE } from "@/components/clubs/management/management-loaders";
import { getProposalStatusText } from "@/components/clubs/management/management-view";
import { useClubSentProposals } from "@/components/clubs/management/useClubManagement";
import { formatDateTime } from "@/components/market/market-view";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { ServerDataContent } from "@/components/ui/ServerDataContent";

/** Every transfer proposal that the club sent, open or not. For the president and the vice-president. */
export function SentProposalsTab({ clubId }: Readonly<{ clubId: string }>) {
  const { content, isLoadingMore, reload, showMore } = useClubSentProposals(clubId);
  const [openedDate] = useState(() => new Date());

  return (
    <ClubSection title="Propostas enviadas">
      <p className="mb-4 text-sm font-semibold text-[var(--homepage-panel-text-muted)]">
        Todas as propostas que o clube já enviou. Para enviar uma, vá ao{" "}
        <Link className="font-black underline" href="/mercado">
          mercado
        </Link>
        .
      </p>
      <ServerDataContent content={content} onReload={reload}>
        {({ loadedPagesCount, proposals, total }) =>
          proposals.length > 0 ? (
            <>
              <ul className="space-y-2">
                {proposals.map((proposal) => (
                  <li
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[14px] border border-[var(--homepage-panel-divider)] bg-white px-3 py-2"
                    key={proposal.id}
                  >
                    <div className="min-w-0">
                      <p className="font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">
                        {proposal.targetPlayer.name}
                      </p>
                      <p className="text-xs font-bold text-[var(--homepage-panel-text-muted)]">
                        Enviada em {formatDateTime(new Date(proposal.createdAt))}. Prazo:{" "}
                        {formatDateTime(new Date(proposal.expiresAt))}.
                      </p>
                    </div>
                    <span className="text-sm font-black text-[var(--homepage-panel-text-strong)]">
                      {getProposalStatusText(proposal, openedDate)}
                    </span>
                  </li>
                ))}
              </ul>

              {loadedPagesCount * PROPOSALS_PER_PAGE < total ? (
                <div className="mt-4 flex justify-center">
                  <Button
                    className="rounded-full px-5 py-3 text-sm"
                    disabled={isLoadingMore}
                    onClick={showMore}
                    variant="secondary"
                  >
                    {isLoadingMore ? "Carregando..." : `Carregar mais ${PROPOSALS_PER_PAGE}`}
                  </Button>
                </div>
              ) : null}
            </>
          ) : (
            <InfoBox>O clube ainda não enviou nenhuma proposta.</InfoBox>
          )
        }
      </ServerDataContent>
    </ClubSection>
  );
}
