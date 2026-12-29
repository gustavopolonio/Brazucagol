import type { ReactNode } from "react";

import { RoundsSecondaryButton } from "@/components/rounds/RoundsSecondaryButton";

export function RoundsControlButton({
  icon,
  iconPosition = "start",
  label,
  onClick,
}: Readonly<{
  icon: ReactNode;
  iconPosition?: "start" | "end";
  label: string;
  /** The button is disabled without it. */
  onClick?: () => void;
}>) {
  return (
    <RoundsSecondaryButton className="space-x-1" disabled={!onClick} onClick={onClick}>
      {iconPosition === "start" ? icon : null}
      <span className="max-sm:sr-only">{label}</span>
      {iconPosition === "end" ? icon : null}
    </RoundsSecondaryButton>
  );
}
