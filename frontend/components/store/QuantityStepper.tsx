import { Minus, Plus } from "lucide-react";

import { Button } from "@/components/ui/Button";

export function QuantityStepper({
  canDecrease,
  canIncrease,
  decreaseLabel,
  increaseLabel,
  onQuantityChange,
  quantity,
}: Readonly<{
  canDecrease: boolean;
  canIncrease: boolean;
  decreaseLabel: string;
  increaseLabel: string;
  onQuantityChange: (nextQuantity: number) => void;
  quantity: number;
}>) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-full bg-white/75 p-1">
      <Button
        aria-label={decreaseLabel}
        className="flex h-9 w-9 items-center justify-center rounded-full"
        disabled={!canDecrease}
        onClick={() => onQuantityChange(quantity - 1)}
        variant="secondary"
      >
        <Minus className="h-4 w-4" strokeWidth={3} />
      </Button>
      <span aria-live="polite" className="text-sm font-black text-[var(--homepage-panel-text-strong)]">
        {quantity}
      </span>
      <Button
        aria-label={increaseLabel}
        className="flex h-9 w-9 items-center justify-center rounded-full"
        disabled={!canIncrease}
        onClick={() => onQuantityChange(quantity + 1)}
        variant="secondary"
      >
        <Plus className="h-4 w-4" strokeWidth={3} />
      </Button>
    </div>
  );
}
