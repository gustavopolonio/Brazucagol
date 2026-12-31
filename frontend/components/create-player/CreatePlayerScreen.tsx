"use client";

import Link from "next/link";
import { useState } from "react";

import type { Avatar3dConfig } from "@/components/avatar3d/avatar3dConfig";
import { AvatarStep } from "@/components/create-player/AvatarStep";
import { ClubStep } from "@/components/create-player/ClubStep";
import {
  CREATE_PLAYER_STEPS,
  getNextStep,
  type ClubChoice,
  type CreatePlayerStep,
} from "@/components/create-player/create-player-view";
import { NicknameStep } from "@/components/create-player/NicknameStep";
import { ReviewStep } from "@/components/create-player/ReviewStep";
import { StepSection } from "@/components/create-player/StepSection";
import { useCreatePlayer } from "@/components/create-player/useCreatePlayer";
import { useNewPlayerAvatar } from "@/components/create-player/useNewPlayerAvatar";
import { BackgroundPitch } from "@/components/layout/BackgroundPitch";
import { OldScoreboardLogo } from "@/components/layout/OldScoreboardLogo";
import { PanelCard } from "@/components/layout/PanelCard";
import { LogoutButton } from "@/components/session/LogoutButton";
import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { ActionFeedbackBox } from "@/components/ui/ActionFeedbackBox";
import { Button } from "@/components/ui/Button";
import { SERVER_URL } from "@/lib/server-url";

const STEP_TEXTS: Record<CreatePlayerStep, { description?: string; title: string }> = {
  avatar: { description: "Deixe o seu jogador com a sua cara.", title: "Monte o visual" },
  club: {
    description: "Você pode entrar em qualquer clube. Depois, trocar de time usa um Passe de Transferência.",
    title: "Escolha o seu clube",
  },
  created: { title: "Tudo pronto!" },
  nickname: { description: "É o nome que os outros jogadores vão ver.", title: "Escolha o seu apelido" },
  review: { description: "Confira tudo antes de entrar em campo.", title: "Confirme o seu jogador" },
};

/** For a logged in user without a player. `SessionGuard` opens the game when the session has one. */
export function CreatePlayerScreen() {
  const { clubList, createPlayer, feedback, isCreating, reloadClubs } = useCreatePlayer();
  const { avatar3dConfig, chooseAvatar } = useNewPlayerAvatar();
  const [step, setStep] = useState<CreatePlayerStep>("nickname");
  const [hasReachedReview, setHasReachedReview] = useState(false);
  const [nickname, setNickname] = useState("");
  const [club, setClub] = useState<ClubChoice | null>(null);
  // The feedback stays on the screen only until the player changes something.
  const [isFeedbackShown, setIsFeedbackShown] = useState(false);
  const shownFeedback = isFeedbackShown ? feedback : null;
  const stepIndex = CREATE_PLAYER_STEPS.findIndex((createPlayerStep) => createPlayerStep === step);

  function goToStep(nextStep: CreatePlayerStep) {
    setIsFeedbackShown(false);
    setStep(nextStep);
    setHasReachedReview(hasReachedReview || nextStep === "review");
  }

  function goToNextStep() {
    goToStep(getNextStep(step, hasReachedReview && club !== null));
  }

  function handleNicknameChange(nextNickname: string) {
    setIsFeedbackShown(false);
    setNickname(nextNickname);
  }

  function handleSelectClub(nextClub: ClubChoice) {
    setIsFeedbackShown(false);
    setClub(nextClub);
  }

  function handleChooseAvatar(nextAvatar3dConfig: Avatar3dConfig) {
    setIsFeedbackShown(false);
    chooseAvatar(nextAvatar3dConfig);
  }

  function handleCreate(chosenClub: ClubChoice) {
    createPlayer({ avatar: avatar3dConfig, clubId: chosenClub.id, playerName: nickname.trim() }, (answerStep) => {
      if (answerStep === "club") {
        setClub(null);
        reloadClubs();
      }

      setStep(answerStep);
      setIsFeedbackShown(true);
    });
  }

  return (
    <BackgroundPitch>
      <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col items-center justify-center gap-8 py-10">
        <OldScoreboardLogo />
        <div className="w-full">
          <PanelCard title="Crie seu jogador">
            <div className="space-y-5 rounded-b-[18px] border border-border bg-[linear-gradient(180deg,var(--card)_0%,var(--homepage-panel-surface-muted)_100%)] px-4 pb-5 pt-10 sm:px-6">
              {shownFeedback ? <ActionFeedbackBox feedback={shownFeedback} /> : null}
              <StepSection
                {...STEP_TEXTS[step]}
                key={step}
                progressText={stepIndex >= 0 ? `Passo ${stepIndex + 1} de ${CREATE_PLAYER_STEPS.length}` : undefined}
              >
                {renderStep()}
              </StepSection>
              {step === "created" ? null : (
                <div className="flex justify-center border-t border-[var(--homepage-panel-divider)] pt-4">
                  <LogoutButton label="Sair" />
                </div>
              )}
            </div>
          </PanelCard>
        </div>
      </div>
    </BackgroundPitch>
  );

  function renderStep() {
    switch (step) {
    case "nickname":
      return <NicknameStep nickname={nickname} onContinue={goToNextStep} onNicknameChange={handleNicknameChange} />;

    case "club":
      return (
        <ClubStep
          clubList={clubList}
          onBack={() => goToStep("nickname")}
          onContinue={goToNextStep}
          onReload={reloadClubs}
          onSelectClub={handleSelectClub}
          selectedClub={club}
        />
      );

    case "avatar":
      return (
        <AvatarStep
          avatar3dConfig={avatar3dConfig}
          clubKit={club?.avatar3dKit}
          onBack={() => goToStep("club")}
          onChooseAvatar={handleChooseAvatar}
          onContinue={goToNextStep}
        />
      );

    case "review":
      return club ? (
        <ReviewStep
          avatar3dConfig={avatar3dConfig}
          club={club}
          hasFailed={shownFeedback?.tone === "error"}
          isCreating={isCreating}
          nickname={nickname.trim()}
          onBack={() => goToStep("avatar")}
          onChange={goToStep}
          onCreate={() => handleCreate(club)}
        />
      ) : null;

    case "created":
      return <EnterGameButton />;
    }
  }
}

/** Loads the session again, and `SessionGuard` opens the game. */
function EnterGameButton() {
  const { reloadSession } = usePlayerSession();
  const className = "rounded-full px-6 py-3 text-sm font-black";

  return SERVER_URL ? (
    <Button className={className} onClick={reloadSession} variant="primary">
      Entrar em campo
    </Button>
  ) : (
    <Link className="font-black underline" href="/">
      Entrar em campo
    </Link>
  );
}
