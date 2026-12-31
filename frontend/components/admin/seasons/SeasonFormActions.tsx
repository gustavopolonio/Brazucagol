import { Button } from "@/components/ui/Button";

export function SeasonFormActions({
  isBusy,
  isSubmitDisabled = false,
  onCancel,
  submitLabel,
}: Readonly<{
  isBusy: boolean;
  isSubmitDisabled?: boolean;
  onCancel: () => void;
  submitLabel: string;
}>) {
  return (
    <div className="flex flex-wrap justify-end gap-3">
      <Button
        className="rounded-full px-5 py-2.5 text-sm font-black"
        disabled={isBusy}
        onClick={onCancel}
        variant="secondary"
      >
        Cancelar
      </Button>
      <Button
        className="rounded-full px-5 py-2.5 text-sm font-black"
        disabled={isBusy || isSubmitDisabled}
        type="submit"
        variant="primary"
      >
        {isBusy ? "Aguarde..." : submitLabel}
      </Button>
    </div>
  );
}
