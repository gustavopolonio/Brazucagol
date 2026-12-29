"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

import { useKickChoice } from "@/components/penalty/useKickChoice";
import { Button } from "@/components/ui/Button";
import { getResultText } from "@/lib/action-bar-messages";
import { cn } from "@/lib/cn";
import { keepFocusInside } from "@/lib/keep-focus-inside";

import { TrailBoard } from "./TrailBoard";
import { TRAIL_STEPS } from "./trailSteps";
import { canCloseTrail, TRAIL_PHASE_SECONDS, type TrailSequence } from "./trailSequence";
import { useTrailResult } from "./useTrailResult";
import { useTrailSequence } from "./useTrailSequence";

const NO_RETURN_TEXT = "Ao escolher a primeira peça, a jogada começa e não pode ser cancelada.";
const RESULT_FAILURE_TEXT = "Não foi possível fazer a jogada agora. Tente novamente.";

function getMoveEndText({ isGoal, pickedPieceIds }: TrailSequence): string {
  if (pickedPieceIds.length < TRAIL_STEPS.length) return "A marcação cortou a jogada.";
  return isGoal ? "Bola na rede!" : "O goleiro defendeu.";
}

/** What happens in the board. It never says that the pick matters, because it does not. */
function getStatusText(sequence: TrailSequence): string {
  switch (sequence.phase) {
  case "waiting":
    return "Começando a jogada...";
  case "ready":
  case "choosing":
    return TRAIL_STEPS[sequence.pickedPieceIds.length].prompt;
  case "passing":
    return "Bola rolando...";
  case "shot":
    return "Chute para o gol!";
  case "lost":
  case "result":
    return getMoveEndText(sequence);
  case "closing":
  case "failed":
    return "";
  }
}

type TrailSceneProps = {
  // Of the club of the player. Without one the pieces have a shield.
  crestImageUrl?: string;
  onClose: () => void;
};

/** The trail, a move of button football in the whole screen. The first pick sends the attempt, and its result comes before the ball moves. */
export function TrailScene({ crestImageUrl, onClose }: Readonly<TrailSceneProps>) {
  const { sequence, pickPiece, requestClose } = useTrailSequence(useTrailResult(), onClose);
  const dialogRef = useRef<HTMLDivElement>(null);
  const noReturnTextId = useId();
  const { failureText, isGoal, phase } = sequence;
  const isReady = phase === "ready";
  const { cooldownText, isLocked } = useKickChoice("trail", !isReady);
  const isFirstPickLocked = isReady && isLocked;
  const hasNoReturnText = isReady && !isLocked;

  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  // A disabled button would lose the focus. It goes to the first piece of the next step, but never to the one that starts the
  // move: a key that is still down must not take the shot.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.querySelector("button:enabled:focus")) return;
    const nextPiece = isReady ? null : dialog.querySelector<HTMLElement>("[data-trail-piece]:enabled");
    (nextPiece ?? dialog).focus();
  }, [isFirstPickLocked, isReady, phase]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") requestClose();
      if (event.key === "Tab" && dialogRef.current) keepFocusInside(dialogRef.current, event);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [requestClose]);

  return createPortal(
    <div
      aria-describedby={hasNoReturnText ? noReturnTextId : undefined}
      aria-label="Jogada de tiki-taka"
      aria-modal="true"
      className={cn(
        "fixed inset-0 z-[1000] flex touch-none flex-col gap-3 overflow-hidden bg-[linear-gradient(180deg,#1d5a2a_0%,#0f3a1c_100%)] pt-[calc(env(safe-area-inset-top)+12px)] pr-[calc(env(safe-area-inset-right)+16px)] pb-[calc(env(safe-area-inset-bottom)+16px)] pl-[calc(env(safe-area-inset-left)+16px)] outline-none transition-opacity select-none [@media(max-height:480px)]:gap-2",
        phase === "closing" && "opacity-0",
      )}
      data-trail-phase={phase}
      ref={dialogRef}
      role="dialog"
      style={{ transitionDuration: `${TRAIL_PHASE_SECONDS.closing}s` }}
      tabIndex={-1}
    >
      <div className="flex min-h-12 items-center justify-between">
        <p aria-hidden className="text-lg font-black tracking-[0.08em] text-white uppercase">Tiki-taka</p>
        {canCloseTrail(sequence) && phase !== "failed" ? (
          <Button
            aria-label="Fechar tiki-taka"
            className="flex h-12 w-12 items-center justify-center bg-black/45 text-white hover:bg-black/60"
            onClick={requestClose}
            radius="full"
          >
            <X aria-hidden />
          </Button>
        ) : null}
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center [container-type:size]">
        <TrailBoard crestImageUrl={crestImageUrl} isLocked={isFirstPickLocked} onPick={pickPiece} sequence={sequence} />
        {/* At the bottom, so it does not cover the picks nor what happens in the goal. */}
        <div aria-live="assertive" className="pointer-events-none absolute inset-x-0 bottom-[3%] flex justify-center px-4">
          {phase === "result" && isGoal !== null ? (
            <p
              className={cn(
                "-rotate-2 text-center text-[clamp(38px,min(9vw,13cqh),88px)] leading-none font-black text-balance italic [-webkit-text-stroke:2px_#10233f] [paint-order:stroke_fill] [text-shadow:0_5px_0_#10233f,0_12px_28px_rgba(0,0,0,0.5)]",
                isGoal ? "text-(--homepage-logo-gol)" : "text-white",
              )}
            >
              {getResultText("trail", isGoal)}
            </p>
          ) : null}
        </div>
      </div>

      {/* Always as tall, so that the board does not change its size. */}
      <div className="relative mx-auto flex h-36 w-full max-w-[1180px] flex-col items-center justify-center gap-3 rounded-[18px] bg-white px-4 text-center [@media(max-height:480px)]:h-16 [@media(max-height:480px)]:flex-row">
        <p className="text-xl leading-tight font-black text-balance text-[#2c7a37] [@media(max-height:480px)]:text-base" role="status">{(isReady && cooldownText) || getStatusText(sequence)}</p>
        {hasNoReturnText ? (
          <p className="text-sm leading-tight font-bold text-balance text-(--homepage-panel-text-strong)" id={noReturnTextId}>{NO_RETURN_TEXT}</p>
        ) : null}
      </div>

      {phase === "failed" ? (
        <div className="absolute inset-0 flex items-center justify-center bg-black/45 p-6">
          <div className="flex w-full max-w-sm flex-col items-center gap-5 rounded-[20px] bg-white p-6 text-center shadow-[0_28px_70px_rgba(0,0,0,0.4)]" role="alert">
            <p className="text-lg font-black text-(--homepage-panel-text-strong)">{failureText ?? RESULT_FAILURE_TEXT}</p>
            <Button autoFocus className="min-h-12 w-full touch-manipulation text-base font-black" onClick={requestClose} radius="xl" variant="primary">
              Fechar
            </Button>
          </div>
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
