"use client";

import { UserRound } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

/**
 * The club crest that the server sent, or a generic icon when there is none or it does not load.
 * Render it with the address as `key`, so that a new crest is tried after one that failed.
 */
export function RankingClubCrest({ imageUrl }: Readonly<{ imageUrl?: string }>) {
  const [hasFailed, setHasFailed] = useState(false);

  if (!imageUrl || hasFailed) {
    return <UserRound aria-hidden className="h-5 w-5 justify-self-center text-muted-foreground" />;
  }

  // `unoptimized`: the crest can be in any host, and next/image throws for the ones not in next.config.ts.
  // Empty `alt`: the name of the club is next to it.
  return (
    <Image
      alt=""
      className="h-7 w-7 justify-self-center object-contain"
      height={28}
      onError={() => setHasFailed(true)}
      src={imageUrl}
      unoptimized
      width={28}
    />
  );
}
