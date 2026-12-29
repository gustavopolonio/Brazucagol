import { Shield } from "lucide-react";

import type { ClubSummary } from "@/components/clubs/club-view";
import { ClubBadge } from "@/components/layout/ClubBadge";
import { RemoteImage } from "@/components/ui/RemoteImage";

export function ClubHeader({ club }: Readonly<{ club: ClubSummary }>) {
  const { colors, division, imageUrl, membersCount, name, region, shortName, stadium } = club;
  const facts = [
    { label: "Divisão", value: division?.name },
    { label: "Região", value: region },
    { label: "Estádio", value: stadium },
    { label: "Jogadores", value: membersCount.toLocaleString("pt-BR") },
  ].filter(({ value }) => value);

  return (
    <section className="overflow-hidden rounded-[28px] border border-[var(--homepage-panel-border)] bg-white shadow-[0_20px_38px_rgba(73,54,20,0.12)]">
      {/* The colors are only decoration: no text is over them. */}
      <div aria-hidden="true" className="flex h-4">
        {colors.map((color, colorIndex) => (
          <span className="flex-1" key={colorIndex} style={{ backgroundColor: color }} />
        ))}
      </div>

      <div className="flex items-center gap-5 p-5 max-sm:flex-col max-sm:text-center">
        <span className="flex h-24 w-24 shrink-0 items-center justify-center rounded-[22px] border border-[var(--homepage-panel-divider)] bg-white p-2 shadow-[0_10px_22px_rgba(73,54,20,0.08)]">
          {shortName ? (
            <ClubBadge imageUrl={imageUrl} shortName={shortName} />
          ) : (
            <RemoteImage
              alt={`Escudo ${name}`}
              fallback={
                <Shield aria-label={`Escudo ${name}`} className="h-14 w-14 text-muted-foreground" role="img" />
              }
              imageUrl={imageUrl}
              key={imageUrl}
            />
          )}
        </span>

        <div className="min-w-0 space-y-3">
          <h2 className="text-2xl font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">{name}</h2>
          <dl className="flex flex-wrap gap-x-6 gap-y-2 max-sm:justify-center">
            {facts.map(({ label, value }) => (
              <div className="min-w-0" key={label}>
                <dt className="text-xs font-black uppercase tracking-[0.12em] text-[var(--homepage-panel-text-muted)]">
                  {label}
                </dt>
                <dd className="text-sm font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
