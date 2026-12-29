import { Shield } from "lucide-react";

import { RemoteImage } from "@/components/ui/RemoteImage";
import { cn } from "@/lib/cn";

/** The crest of a club of the API, or a shield when it has none or it does not load. */
export function ClubCrest({
  className,
  clubName,
  imageUrl,
}: Readonly<{
  className?: string;
  clubName: string;
  imageUrl?: string;
}>) {
  return (
    <span className={cn("flex shrink-0 items-center justify-center", className)}>
      <RemoteImage
        alt={`Escudo ${clubName}`}
        fallback={<Shield aria-hidden="true" className="h-2/3 w-2/3" />}
        imageUrl={imageUrl}
        key={imageUrl}
      />
    </span>
  );
}
