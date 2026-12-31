"use client";

import { Avatar3dViewer } from "@/components/avatar3d/Avatar3dViewer";
import { usePlayerClubKit } from "@/components/avatar3d/usePlayerClubKit";
import { usePlayerAvatar3dStore } from "@/stores/playerAvatar3dStore";

export function PlayerAvatar({
  playerName,
}: Readonly<{
  playerName: string;
}>) {
  const avatar3dConfig = usePlayerAvatar3dStore((state) => state.avatar3dConfig);
  const clubKit = usePlayerClubKit();
  const isLoaded = usePlayerAvatar3dStore((state) => state.isLoaded);

  return (
    <div aria-label={playerName} role="img" className="h-[42px] w-[42px] shrink-0 overflow-hidden rounded-full border border-white/90 bg-[linear-gradient(180deg,var(--homepage-avatar-skin-start)_0%,var(--homepage-avatar-skin-end)_100%)] shadow-[0_2px_4px_var(--homepage-avatar-shadow)]">
      {isLoaded ? <Avatar3dViewer className="h-full w-full" clubKit={clubKit} config={avatar3dConfig} variant="face" /> : null}
    </div>
  );
}
