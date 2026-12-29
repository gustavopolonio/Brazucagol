import { ArrowUp, ArrowUpLeft, ArrowUpRight, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

import type { KickType } from "./penaltyKickTypes";

const DIRECTION_ICONS: Record<KickType["direction"], LucideIcon> = { left: ArrowUpLeft, center: ArrowUp, right: ArrowUpRight };

type PenaltyDirectionButtonsProps = {
  isDisabled: boolean;
  kickTypes: readonly KickType[];
  selectedKickTypeId: string | null;
  onChoose: (kickTypeId: string) => void;
};

export function PenaltyDirectionButtons({ isDisabled, kickTypes, selectedKickTypeId, onChoose }: Readonly<PenaltyDirectionButtonsProps>) {
  return (
    <div className="pointer-events-auto grid w-full max-w-xl grid-cols-3 gap-3">
      {kickTypes.map((kickType) => {
        const DirectionIcon = DIRECTION_ICONS[kickType.direction];
        const isSelected = kickType.id === selectedKickTypeId;

        return (
          <Button
            className={cn(
              "min-h-20 touch-manipulation flex-col gap-1 border-2 text-base font-black uppercase tracking-[0.06em] active:translate-y-0.5",
              // A phone lying on its side has little height.
              "[@media(max-height:480px)]:min-h-12 [@media(max-height:480px)]:flex-row",
              isSelected && "border-white disabled:opacity-100",
            )}
            disabled={isDisabled}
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
