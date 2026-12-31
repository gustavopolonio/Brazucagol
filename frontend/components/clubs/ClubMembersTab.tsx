"use client";

import { Star } from "lucide-react";
import { useState } from "react";

import type { ClubMemberRow } from "@/components/clubs/club-view";
import { useClubMembers } from "@/components/clubs/useClub";
import { LevelIconBadge } from "@/components/layout/LevelIconBadge";
import { PlayerLink } from "@/components/profile/PlayerLink";
import { CLUB_ROLE_LABELS } from "@/components/switch-club/switch-club-view";
import { Button } from "@/components/ui/Button";
import { ServerListContent } from "@/components/ui/ServerListContent";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";
import { cn } from "@/lib/cn";

const MEMBERS_PER_PAGE = 20;

export function ClubMembersTab({ clubId }: Readonly<{ clubId: string }>) {
  const { list, reload } = useClubMembers(clubId);

  return (
    <ServerListContent emptyMessage="Este clube ainda não tem jogadores." list={list} onReload={reload}>
      {(members) => <MembersTable members={members} />}
    </ServerListContent>
  );
}

/** The API sends every member at once, so the pages are only of the screen. */
function MembersTable({ members }: Readonly<{ members: ClubMemberRow[] }>) {
  const [visibleMembersCount, setVisibleMembersCount] = useState(MEMBERS_PER_PAGE);

  return (
    <>
      <TableContainer>
        <Table>
          <TableHeader>
            <TableRow className="bg-[linear-gradient(180deg,rgba(247,247,247,0.95)_0%,rgba(238,248,208,0.75)_100%)] text-[var(--homepage-panel-text-strong)]">
              {["Jogador", "Nível", "Cargo"].map((columnTitle) => (
                <TableHead className="max-sm:px-2 max-sm:tracking-normal" key={columnTitle}>
                  {columnTitle}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>

          <TableBody>
            {members.slice(0, visibleMembersCount).map(({ id, levelIconUrl, levelNumber, name, role }) => (
              <TableRow
                className="border-t border-[var(--homepage-panel-divider-soft)] text-[var(--homepage-panel-text)] even:bg-[rgba(247,247,247,0.65)]"
                key={id}
              >
                <TableCell className="font-black wrap-anywhere text-[var(--homepage-panel-text-strong)] max-sm:px-2 max-sm:text-sm">
                  <PlayerLink playerId={id}>{name}</PlayerLink>
                </TableCell>
                <TableCell className="max-sm:px-2">
                  <span className="flex items-center gap-1 text-sm font-black">
                    <LevelIconBadge className="shrink-0" icon={Star} imageUrl={levelIconUrl} />
                    {levelNumber}
                  </span>
                </TableCell>
                <TableCell className="max-sm:px-2">
                  <span
                    className={cn(
                      "text-sm font-bold",
                      role !== "player" &&
                        "rounded-full border border-[var(--homepage-highlight-border)] bg-[var(--homepage-highlight-start)] px-3 py-1 font-black text-[var(--homepage-highlight-value)] max-sm:px-2 max-sm:text-xs",
                    )}
                  >
                    {CLUB_ROLE_LABELS[role]}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      {visibleMembersCount < members.length ? (
        <div className="mt-4 flex justify-center">
          <Button
            className="rounded-full px-5 py-3 text-sm"
            onClick={() => setVisibleMembersCount((currentCount) => currentCount + MEMBERS_PER_PAGE)}
            variant="secondary"
          >
            Carregar mais {MEMBERS_PER_PAGE}
          </Button>
        </div>
      ) : null}
    </>
  );
}
