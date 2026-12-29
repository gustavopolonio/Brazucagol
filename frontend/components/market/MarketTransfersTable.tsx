"use client";

import { useState } from "react";

import { MarketClubCell } from "@/components/market/MarketClubCell";
import { marketTransfers } from "@/components/market/market-data";
import { MarketPlayerCell } from "@/components/market/MarketPlayerCell";
import { Button } from "@/components/ui/Button";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";

const TRANSFERS_PER_PAGE = 20;

/** The latest transfers of the game. Only in the mock data: the API does not have them. */
export function MarketTransfersTable() {
  const [visibleTransfersCount, setVisibleTransfersCount] = useState(TRANSFERS_PER_PAGE);

  const visibleMarketTransfers = marketTransfers.slice(0, visibleTransfersCount);
  const hasMoreTransfersToShow = visibleTransfersCount < marketTransfers.length;

  function handleLoadMoreTransfers() {
    setVisibleTransfersCount((currentVisibleTransfersCount) =>
      Math.min(currentVisibleTransfersCount + TRANSFERS_PER_PAGE, marketTransfers.length),
    );
  }

  return (
    <>
      <TableContainer>
        <Table>
          <TableHeader>
            <TableRow className="bg-[linear-gradient(180deg,rgba(247,247,247,0.95)_0%,rgba(238,248,208,0.75)_100%)] text-[var(--homepage-panel-text-strong)]">
              <TableHead>Data</TableHead>
              <TableHead>Jogador</TableHead>
              <TableHead>Saindo</TableHead>
              <TableHead>Chegando</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {visibleMarketTransfers.map((marketTransfer) => (
              <TableRow
                className="border-t border-[var(--homepage-panel-divider-soft)] text-[var(--homepage-panel-text)] even:bg-[rgba(247,247,247,0.65)]"
                key={`${marketTransfer.movedAt}-${marketTransfer.playerName}`}
              >
                <TableCell>
                  <span className="text-sm font-black text-[var(--homepage-panel-text-strong)]">
                    {marketTransfer.movedAt}
                  </span>
                </TableCell>

                <TableCell>
                  <MarketPlayerCell
                    playerName={marketTransfer.playerName}
                    totalGoals={marketTransfer.totalGoals}
                  />
                </TableCell>

                <TableCell>
                  <MarketClubCell
                    clubImageUrl={marketTransfer.previousClubImageUrl}
                    clubName={marketTransfer.previousClubName}
                    clubShortName={marketTransfer.previousClubShortName}
                    showDepartureIndicator
                  />
                </TableCell>

                <TableCell>
                  <MarketClubCell
                    clubImageUrl={marketTransfer.arrivedClubImageUrl}
                    clubName={marketTransfer.arrivedClubName}
                    clubShortName={marketTransfer.arrivedClubShortName}
                    showArrivalIndicator
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      {hasMoreTransfersToShow ? (
        <div className="mt-4 flex justify-center">
          <Button
            className="rounded-full px-5 py-3 text-sm font-black"
            onClick={handleLoadMoreTransfers}
            radius="full"
            variant="secondary"
          >
            Carregar mais 20
          </Button>
        </div>
      ) : null}
    </>
  );
}
