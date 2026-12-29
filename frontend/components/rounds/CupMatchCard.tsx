import { ClubLink } from "@/components/clubs/ClubLink";
import { ClubCrest } from "@/components/rounds/ClubCrest";
import { formatDateAndTime } from "@/components/rounds/rounds-formatters";
import type { CupMatchCard as CupMatchCardData } from "@/components/rounds/rounds-view";
import { cn } from "@/lib/cn";

export function CupMatchCard({ matchCard }: Readonly<{ matchCard: CupMatchCardData }>) {
  const { away, awayScore, date, home, homeScore, isDecidedByCoinFlip, label, status } = matchCard;

  return (
    <article className="rounded-[18px] border border-[var(--rounds-divider)] bg-[linear-gradient(180deg,var(--rounds-surface-strong)_0%,var(--rounds-surface-soft)_100%)] px-4 py-3 shadow-[0_8px_16px_var(--rounds-shell-shadow)]">
      <p className="flex flex-wrap items-center justify-between gap-x-3 text-xs font-black text-[var(--rounds-text-muted)]">
        <span className="uppercase tracking-[0.08em]">{label}</span>
        <span>{status === "live" ? "Ao vivo" : date ? formatDateAndTime(date) : "Data a definir"}</span>
      </p>

      {[
        { club: home, score: homeScore, side: "home" },
        { club: away, score: awayScore, side: "away" },
      ].map(({ club, score, side }) => (
        <div
          className={cn(
            "mt-2 flex items-center gap-2 text-sm text-[var(--rounds-text-primary)]",
            club.isWinner ? "font-black" : "font-semibold",
          )}
          key={side}
        >
          <ClubLink className="flex min-w-0 flex-1 items-center gap-2" clubId={club.id}>
            <ClubCrest className="h-7 w-7 text-muted-foreground" clubName={club.name} imageUrl={club.imageUrl} />
            <span className="min-w-0 flex-1 wrap-anywhere">
              {club.name}
              {club.isWinner ? <span className="sr-only"> (vencedor)</span> : null}
            </span>
          </ClubLink>
          {status === "scheduled" ? null : (
            <span
              className={cn(
                "min-w-9 rounded-[8px] px-2 py-0.5 text-center tabular-nums",
                club.isWinner
                  ? "bg-[var(--rounds-highlight-end)] text-[var(--rounds-highlight-text)]"
                  : "bg-[var(--rounds-surface-muted)]",
              )}
            >
              {score.toLocaleString("pt-BR")}
            </span>
          )}
        </div>
      ))}

      {isDecidedByCoinFlip ? (
        <p className="mt-2 text-xs font-bold text-[var(--rounds-text-secondary)]">Empate decidido no cara ou coroa.</p>
      ) : null}
    </article>
  );
}
