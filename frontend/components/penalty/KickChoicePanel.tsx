import { cn } from "@/lib/cn";

import type { KickChoice } from "./kickChoice";
import { PenaltyDirectionButtons } from "./PenaltyDirectionButtons";
import type { KickType } from "./penaltyKickTypes";

type KickChoicePanelProps = KickChoice & {
  kickTypes: readonly KickType[];
  onChoose: (kickTypeId: string) => void;
  selectedKickTypeId: string | null;
};

export function KickChoicePanel({ cooldownText, isLocked, kickTypes, onChoose, selectedKickTypeId }: Readonly<KickChoicePanelProps>) {
  return (
    <div className="flex w-full flex-col items-center gap-3">
      <p
        className={cn(
          "rounded-3xl bg-black/45 px-4 py-2 text-center text-base font-black text-balance text-white",
          cooldownText === null && "[@media(max-height:480px)]:hidden",
        )}
        role="status"
      >
        {cooldownText ?? "Escolha o canto"}
      </p>
      <PenaltyDirectionButtons isDisabled={isLocked} kickTypes={kickTypes} onChoose={onChoose} selectedKickTypeId={selectedKickTypeId} />
    </div>
  );
}
