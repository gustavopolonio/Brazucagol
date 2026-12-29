import { Shield } from "lucide-react";

import { ClubBadge } from "@/components/layout/ClubBadge";
import { RemoteImage } from "@/components/ui/RemoteImage";

/** The crest of a club of the API, or a shield when it has none. The mock clubs show their short name instead. */
export function ClubCrest({
  imageUrl,
  name,
  shortName,
}: Readonly<{
  imageUrl?: string;
  name: string;
  shortName?: string;
}>) {
  const label = `Escudo ${name}`;

  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white p-1.5 shadow-[0_4px_10px_rgba(73,54,20,0.12)]">
      {shortName ? (
        <ClubBadge imageUrl={imageUrl} shortName={shortName} />
      ) : (
        <RemoteImage
          alt={label}
          fallback={<Shield aria-label={label} className="h-5 w-5 text-muted-foreground" role="img" />}
          imageUrl={imageUrl}
          key={imageUrl}
        />
      )}
    </span>
  );
}
