import Link from "next/link";
import type { ReactNode } from "react";

import { getClubHref } from "@/components/clubs/club-view";
import { cn } from "@/lib/cn";

/** The crest or the name of a club, with a link to its page. Without a `clubId` it is not a link. */
export function ClubLink({
  children,
  className,
  clubId,
  title,
}: Readonly<{
  children: ReactNode;
  className?: string;
  clubId?: string;
  title?: string;
}>) {
  if (!clubId) {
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
      href={getClubHref(clubId)}
      prefetch={false}
      title={title}
    >
      {children}
    </Link>
  );
}
