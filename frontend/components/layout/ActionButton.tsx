'use client';

import Image from "next/image";
import { useCallback, useSyncExternalStore, type MouseEventHandler } from "react";

import { Button } from "@/components/ui/Button";
import type { ActionButtonData, ActionButtonState } from "@/components/layout/layoutTypes";
import { cn } from "@/lib/cn";
import { formatCooldown, getRemainingSeconds, startCountdown } from "@/lib/cooldown-countdown";

type ActionButtonProps = {
  actionButton: ActionButtonData;
  // Only for development: ignores the cooldown.
  isForcedReady?: boolean;
  // It only shows the state of something automatic: never clickable.
  isInformational?: boolean;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  state: ActionButtonState;
};

function useRemainingSeconds(deadline: number | null): number {
  const subscribe = useCallback(
    (onTick: () => void) => (deadline === null ? () => {} : startCountdown(deadline, onTick)),
    [deadline],
  );
  const getSnapshot = () => (deadline === null ? 0 : getRemainingSeconds(deadline));

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function ActionButton({ actionButton, isForcedReady = false, isInformational = false, onClick, state }: Readonly<ActionButtonProps>) {
  const { appearance, cooldownDeadline, cooldownTotalSeconds, isBlocked } = state;
  const countdownSeconds = useRemainingSeconds(cooldownDeadline);
  const remainingSeconds = isForcedReady ? 0 : countdownSeconds;
  const progressPercent = Math.min(
    100,
    Math.max(0, ((cooldownTotalSeconds - remainingSeconds) / cooldownTotalSeconds) * 100),
  );
  const isAvailable = remainingSeconds <= 0;

  return (
    <Button
      aria-busy={appearance === "waiting" && isAvailable}
      className={cn(
        "group flex min-h-27 flex-col items-center justify-end gap-2 text-center transition enabled:hover:-translate-y-1 disabled:opacity-100",
        isInformational && "disabled:cursor-default",
        appearance === "inactive" && "grayscale disabled:opacity-60",
      )}
      disabled={isInformational || isBlocked || !isAvailable}
      onClick={onClick}
      variant="unstyled"
    >
      <span
        className="relative flex h-19.5 w-19.5 items-center justify-center rounded-full p-1.5 shadow-[0_4px_0_var(--homepage-action-shadow)]"
        style={{
          background: `conic-gradient(from 0deg, ${actionButton.primaryColor} 0deg ${progressPercent * 3.6}deg, var(--homepage-action-track) ${progressPercent * 3.6}deg 360deg)`,
        }}
      >
        <span
          className="relative flex h-full w-full items-center justify-center rounded-full border-4 border-(--homepage-action-inner-border) text-sm font-black uppercase tracking-[0.18em] text-foreground"
          style={{
            background: `linear-gradient(180deg, ${actionButton.secondaryColor} 0%, ${actionButton.primaryColor} 100%)`,
          }}
        >
          {isAvailable ? (
            <Image
              alt="Bola de futebol"
              className={cn(
                "h-full w-full object-contain drop-shadow-[0_1px_2px_var(--homepage-action-ball-shadow)]",
                appearance === "normal" && "animate-[spin_7.4s_linear_infinite]",
                appearance === "waiting" && "animate-pulse",
              )}
              width={44}
              height={44}
              src="/images/ui/soccer-ball.png"
            />
          ) : (
            <span className="text-[18px] font-black tracking-[0.02em] text-white drop-shadow-[0_1px_2px_var(--homepage-action-text-shadow)]">
              {formatCooldown(remainingSeconds)}
            </span>
          )}
        </span>
      </span>
      <span className="text-[13px] font-black uppercase tracking-[0.14em] text-white">{actionButton.label}</span>
      {isInformational && appearance === "inactive" ? <span className="sr-only">inativo</span> : null}
    </Button>
  );
}
