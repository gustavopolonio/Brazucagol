"use client";

import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

import { DEFAULT_CLUB_KIT, type Avatar3dKit } from "@/components/avatar3d/avatar3dConfig";
import { Avatar3dErrorBoundary } from "@/components/avatar3d/Avatar3dErrorBoundary";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { usePlayerAvatar3dStore } from "@/stores/playerAvatar3dStore";

import { DEFAULT_GOALKEEPER_KIT, DEFAULT_WALL_KIT, type GoalkeeperKit, type WallKit } from "./goalkeeperKit";
import { PenaltyDirectionButtons } from "./PenaltyDirectionButtons";
import { KICK_ACTIONS, type KickActionId } from "./penaltyKickTypes";
import { canClosePenalty, PENALTY_PHASE_SECONDS, type KickMoments, type PenaltyOutcome } from "./penaltySequence";
import { PenaltyCanvas } from "./scene/PenaltyCanvas";
import { useKickCooldownText } from "./useKickCooldownText";
import { usePenaltyResult } from "./usePenaltyResult";
import { usePenaltySequence } from "./usePenaltySequence";

const OUTCOME_TEXTS: Record<PenaltyOutcome, { text: string; className: string }> = {
  goal: { text: "GOL!", className: "text-(--homepage-logo-gol)" },
  saved: { text: "Defendeu!", className: "text-white" },
  missed: { text: "Pra fora!", className: "text-white" },
};

const ACTION_TEXTS: Record<KickActionId, { title: string; close: string; resultFailure: string; sceneFailure: string }> = {
  penalty: {
    title: "Cobrança de pênalti",
    close: "Fechar pênalti",
    resultFailure: "Não foi possível cobrar o pênalti agora. Tente novamente.",
    sceneFailure: "Não foi possível carregar a cena do pênalti.",
  },
  free_kick: {
    title: "Cobrança de falta",
    close: "Fechar falta",
    resultFailure: "Não foi possível cobrar a falta agora. Tente novamente.",
    sceneFailure: "Não foi possível carregar a cena da falta.",
  },
};

/** Without WebGL the player still chooses and sees the result. */
function SceneUnavailable({ onReady }: Readonly<{ onReady: (kickMoments: Record<string, KickMoments>) => void }>) {
  useEffect(() => onReady({}), [onReady]);
  return null;
}

/** Tab goes around the buttons of the dialog and never reaches the page behind it. */
function keepFocusInside(dialog: HTMLElement, event: KeyboardEvent) {
  const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>("button:enabled"));
  const focusedIndex = buttons.findIndex((button) => button === document.activeElement);
  const step = event.shiftKey ? -1 : 1;
  const firstIndex = event.shiftKey ? buttons.length - 1 : 0;
  const nextIndex = focusedIndex === -1 ? firstIndex : (focusedIndex + step + buttons.length) % buttons.length;
  event.preventDefault();
  (buttons[nextIndex] ?? dialog).focus();
}

type PenaltySceneProps = {
  // Read once, when the scene opens.
  actionId: KickActionId;
  onClose: () => void;
  // They come from the clubs; the defaults are used until the clubs API exists.
  kickerKit?: Avatar3dKit;
  goalkeeperKit?: GoalkeeperKit;
  wallKit?: WallKit;
};

/** The penalty or the free kick, in the whole screen. */
export function PenaltyScene({
  actionId,
  onClose,
  kickerKit = DEFAULT_CLUB_KIT,
  goalkeeperKit = DEFAULT_GOALKEEPER_KIT,
  wallKit = DEFAULT_WALL_KIT,
}: Readonly<PenaltySceneProps>) {
  const kickerConfig = usePlayerAvatar3dStore((state) => state.avatar3dConfig);
  const resultSource = usePenaltyResult();
  const { sequence, sequenceRef, startChoosing, failScene, chooseKick, requestClose } = usePenaltySequence(actionId, resultSource, onClose);
  const dialogRef = useRef<HTMLDivElement>(null);
  const { phase, kickTypeId, outcome, failureText } = sequence;
  const hasChosen = kickTypeId !== null;
  // After the choice, the answer of this attempt says everything.
  const currentCooldownText = useKickCooldownText(actionId);
  const cooldownText = hasChosen ? null : currentCooldownText;
  const isChoiceLocked = hasChosen || cooldownText !== null;
  const texts = ACTION_TEXTS[actionId];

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

  // A disabled button would lose the focus.
  useEffect(() => {
    if (isChoiceLocked && !dialogRef.current?.querySelector("button:enabled:focus")) dialogRef.current?.focus();
  }, [isChoiceLocked]);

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
      aria-label={texts.title}
      aria-modal="true"
      className={cn(
        "fixed inset-0 z-[1000] touch-none overflow-hidden bg-[linear-gradient(180deg,#3f8fd6_0%,#a9d8f5_38%,#3f9d2c_39%,#378f26_100%)] outline-none transition-opacity select-none",
        phase === "closing" && "opacity-0",
      )}
      data-penalty-phase={phase}
      ref={dialogRef}
      role="dialog"
      style={{ transitionDuration: `${PENALTY_PHASE_SECONDS.closing}s` }}
      tabIndex={-1}
    >
      <Avatar3dErrorBoundary fallback={<SceneUnavailable onReady={startChoosing} />}>
        <PenaltyCanvas
          actionId={actionId}
          goalkeeperKit={goalkeeperKit}
          kickerConfig={kickerConfig}
          kickerKit={kickerKit}
          onLoadFailed={failScene}
          onReady={startChoosing}
          sequenceRef={sequenceRef}
          wallKit={wallKit}
        />
      </Avatar3dErrorBoundary>

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-between pt-[calc(env(safe-area-inset-top)+16px)] pr-[calc(env(safe-area-inset-right)+16px)] pb-[calc(env(safe-area-inset-bottom)+20px)] pl-[calc(env(safe-area-inset-left)+16px)]">
        <div className="flex min-h-12 w-full items-start justify-end">
          {canClosePenalty(sequence) && phase !== "failed" ? (
            <Button
              aria-label={texts.close}
              className="pointer-events-auto flex h-12 w-12 items-center justify-center bg-black/45 text-white hover:bg-black/60"
              onClick={requestClose}
              radius="full"
            >
              <X aria-hidden />
            </Button>
          ) : null}
        </div>

        {phase === "idle" ? (
          <p className="rounded-full bg-black/45 px-5 py-3 text-base font-black text-white" role="status">Entrando em campo...</p>
        ) : null}

        {phase === "choosing" ? (
          <div className="flex w-full flex-col items-center gap-3">
            <p
              className={cn(
                "rounded-full bg-black/45 px-4 py-2 text-center text-base font-black text-white",
                cooldownText === null && "[@media(max-height:480px)]:hidden",
              )}
            >
              {cooldownText ?? "Escolha o canto"}
            </p>
            <PenaltyDirectionButtons isDisabled={isChoiceLocked} kickTypes={KICK_ACTIONS[actionId].kickTypes} onChoose={chooseKick} selectedKickTypeId={kickTypeId} />
          </div>
        ) : null}
      </div>

      {phase === "failed" ? (
        <div className="absolute inset-0 flex items-center justify-center bg-black/45 p-6">
          <div className="flex w-full max-w-sm flex-col items-center gap-5 rounded-[20px] bg-white p-6 text-center shadow-[0_28px_70px_rgba(0,0,0,0.4)]" role="alert">
            <p className="text-lg font-black text-(--homepage-panel-text-strong)">{failureText ?? (hasChosen ? texts.resultFailure : texts.sceneFailure)}</p>
            <Button autoFocus className="min-h-12 w-full touch-manipulation text-base font-black" onClick={requestClose} radius="xl" variant="primary">
              Fechar
            </Button>
          </div>
        </div>
      ) : null}

      {/* On the empty grass, so it does not cover what happens in the goal. */}
      <div aria-live="assertive" className="pointer-events-none absolute inset-x-0 bottom-[12%] flex justify-center px-4">
        {phase === "result" && outcome ? (
          <p
            className={cn(
              "-rotate-3 text-center text-[clamp(56px,16vw,132px)] leading-none font-black uppercase italic [-webkit-text-stroke:2px_#10233f] [text-shadow:0_5px_0_#10233f,0_12px_28px_rgba(0,0,0,0.5)]",
              OUTCOME_TEXTS[outcome].className,
            )}
          >
            {OUTCOME_TEXTS[outcome].text}
          </p>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
