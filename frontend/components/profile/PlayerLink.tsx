import Link from "next/link";
import type { ReactNode } from "react";

import { getPlayerHref } from "@/components/profile/profile-view";
import { cn } from "@/lib/cn";
import { SERVER_URL } from "@/lib/server-url";

/** The name of a player, with a link to its profile. It is not a link with mock data, which has only one profile. */
export function PlayerLink({
  children,
  className,
  onClick,
  playerId,
  title,
}: Readonly<{
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  playerId: string;
  title?: string;
}>) {
  if (!SERVER_URL) {
    return (
      <span className={className} title={title}>
        {children}
      </span>
    );
  }

  // Without `prefetch`, because a table can have a hundred of these links.
  return (
    <Link
      className={cn("transition hover:underline hover:opacity-80", className)}
      href={getPlayerHref(playerId)}
      onClick={onClick}
      prefetch={false}
      title={title}
    >
      {children}
    </Link>
  );
}
