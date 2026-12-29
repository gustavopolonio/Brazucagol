import type { ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

/** A line above the composer. */
export function ConversationNotice({
  children,
  isError,
  onDismiss,
}: Readonly<{
  children: ReactNode;
  isError?: boolean;
  onDismiss?: () => void;
}>) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 border-t border-[var(--homepage-panel-divider)] bg-white px-4 py-2 text-xs font-bold",
        isError ? "text-destructive" : "text-[var(--homepage-panel-text-muted)]",
      )}
      role={isError ? "alert" : "status"}
    >
      <p className="min-w-0">{children}</p>
      {onDismiss ? (
        <Button className="shrink-0 underline" onClick={onDismiss}>
          Fechar
        </Button>
      ) : null}
    </div>
  );
}
