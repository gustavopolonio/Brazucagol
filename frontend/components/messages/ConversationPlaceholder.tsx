import type { ReactNode } from "react";

import { Button } from "@/components/ui/Button";

/** Why there are no messages on the screen. */
export function ConversationPlaceholder({
  children,
  onRetry,
  role,
}: Readonly<{
  children: ReactNode;
  onRetry?: () => void;
  role?: "alert" | "status";
}>) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
      <p
        className="rounded-[14px] bg-white/90 px-4 py-3 text-sm font-bold text-[var(--homepage-panel-text)]"
        role={role}
      >
        {children}
      </p>
      {onRetry ? (
        <Button className="rounded-full px-6 py-3 text-sm font-black" onClick={onRetry} variant="primary">
          Tentar novamente
        </Button>
      ) : null}
    </div>
  );
}
