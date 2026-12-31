"use client";

import type { ReactNode } from "react";

import type { Avatar3dConfig } from "@/components/avatar3d/avatar3dConfig";
import { Avatar3dViewer } from "@/components/avatar3d/Avatar3dViewer";
import { ClubColors } from "@/components/create-player/ClubColors";
import type { ClubChoice, CreatePlayerStep } from "@/components/create-player/create-player-view";
import { StepButtons } from "@/components/create-player/StepButtons";
import { Button } from "@/components/ui/Button";
import { ClubCrest } from "@/components/ui/ClubCrest";
import { InfoBox } from "@/components/ui/InfoBox";

export function ReviewStep({
  avatar3dConfig,
  club,
  hasFailed,
  isCreating,
  nickname,
  onBack,
  onChange,
  onCreate,
}: Readonly<{
  avatar3dConfig: Avatar3dConfig;
  club: ClubChoice;
  hasFailed: boolean;
  isCreating: boolean;
  nickname: string;
  onBack: () => void;
  /** Goes to the step that changes one of the choices. */
  onChange: (step: CreatePlayerStep) => void;
  onCreate: () => void;
}>) {
  return (
    <div className="space-y-5">
      <div className="grid items-center gap-4 sm:grid-cols-[200px_1fr]">
        <Avatar3dViewer
          className="h-[260px] w-full rounded-[18px] border border-[var(--homepage-panel-divider)] bg-white"
          clubKit={club.avatar3dKit}
          config={avatar3dConfig}
        />
        <dl className="space-y-3">
          <Choice changeLabel="Mudar apelido" isDisabled={isCreating} label="Apelido" onChange={() => onChange("nickname")}>
            {nickname}
          </Choice>
          <Choice changeLabel="Mudar clube" isDisabled={isCreating} label="Clube" onChange={() => onChange("club")}>
            <span className="flex items-center gap-3">
              <ClubCrest {...club} />
              <span className="min-w-0 break-words">{club.name}</span>
              <ClubColors colors={club.colors} />
            </span>
          </Choice>
          <Choice changeLabel="Mudar visual" isDisabled={isCreating} label="Visual" onChange={() => onChange("avatar")}>
            Camisa {avatar3dConfig.shirtNumber}
          </Choice>
        </dl>
      </div>

      <InfoBox>
        Você pode ganhar 1 Passe de Transferência grátis, que serve para trocar de time uma vez. A confirmação aparece
        logo depois de criar o jogador.
      </InfoBox>

      <StepButtons
        continueLabel={getCreateLabel()}
        isBackDisabled={isCreating}
        isContinueDisabled={isCreating}
        onBack={onBack}
        onContinue={onCreate}
      />
    </div>
  );

  function getCreateLabel(): string {
    if (isCreating) {
      return "Criando...";
    }

    return hasFailed ? "Tentar novamente" : "Criar jogador";
  }
}

function Choice({
  changeLabel,
  children,
  isDisabled,
  label,
  onChange,
}: Readonly<{
  changeLabel: string;
  children: ReactNode;
  isDisabled: boolean;
  label: string;
  onChange: () => void;
}>) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[var(--homepage-panel-divider)] bg-white/80 p-3">
      <div className="min-w-0">
        <dt className="text-xs font-black uppercase tracking-[0.12em] text-[var(--homepage-panel-text-muted)]">{label}</dt>
        <dd className="mt-1 break-words text-base font-black text-[var(--homepage-panel-text-strong)]">{children}</dd>
      </div>
      <Button
        aria-label={changeLabel}
        className="shrink-0 text-xs font-black"
        disabled={isDisabled}
        onClick={onChange}
        radius="full"
        size="sm"
        variant="secondary"
      >
        Mudar
      </Button>
    </div>
  );
}
