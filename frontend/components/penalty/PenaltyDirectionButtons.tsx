import { ArrowUp, ArrowUpLeft, ArrowUpRight, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

import { PENALTY_KICK_TYPES, type PenaltyKickType } from "./penaltyKickTypes";

const CENTER_WIDTH = 1;

function getDirectionIcon({ target }: PenaltyKickType): LucideIcon {
  if (Math.abs(target.x) < CENTER_WIDTH) return ArrowUp;
  return target.x < 0 ? ArrowUpLeft : ArrowUpRight;
}

type PenaltyDirectionButtonsProps = {
  selectedKickTypeId: string | null;
  onChoose: (kickTypeId: string) => void;
};

export function PenaltyDirectionButtons({ selectedKickTypeId, onChoose }: Readonly<PenaltyDirectionButtonsProps>) {
  return (
    <div className="pointer-events-auto grid w-full max-w-xl grid-cols-3 gap-3">
      {PENALTY_KICK_TYPES.map((kickType) => {
        const DirectionIcon = getDirectionIcon(kickType);
        const isSelected = kickType.id === selectedKickTypeId;

        return (
          <Button
            className={cn(
              "min-h-20 touch-manipulation flex-col gap-1 border-2 text-base font-black uppercase tracking-[0.06em] active:translate-y-0.5",
              // A phone lying on its side has little height.
              "[@media(max-height:480px)]:min-h-12 [@media(max-height:480px)]:flex-row",
              isSelected && "border-white disabled:opacity-100",
            )}
            disabled={selectedKickTypeId !== null}
            key={kickType.id}
            onClick={() => onChoose(kickType.id)}
            radius="xl"
            variant="primary"
          >
            <DirectionIcon aria-hidden className="h-7 w-7" strokeWidth={3} />
            {kickType.label}
          </Button>
        );
      })}
    </div>
  );
}
