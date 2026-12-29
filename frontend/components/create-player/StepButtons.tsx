import { Button } from "@/components/ui/Button";

const buttonClassName = "rounded-full px-6 py-3 text-sm font-black";

/** Without `onContinue`, the button sends the form around it. */
export function StepButtons({
  continueLabel = "Continuar",
  isBackDisabled = false,
  isContinueDisabled = false,
  onBack,
  onContinue,
}: Readonly<{
  continueLabel?: string;
  isBackDisabled?: boolean;
  isContinueDisabled?: boolean;
  onBack?: () => void;
  onContinue?: () => void;
}>) {
  return (
    <div className="flex flex-wrap justify-end gap-3">
      {onBack ? (
        <Button className={buttonClassName} disabled={isBackDisabled} onClick={onBack} variant="secondary">
          Voltar
        </Button>
      ) : null}
      <Button
        className={buttonClassName}
        disabled={isContinueDisabled}
        onClick={onContinue}
        type={onContinue ? "button" : "submit"}
        variant="primary"
      >
        {continueLabel}
      </Button>
    </div>
  );
}
