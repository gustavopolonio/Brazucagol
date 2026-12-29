import { RoundsSecondaryButton } from "@/components/rounds/RoundsSecondaryButton";

/** A row of buttons to choose one option. Shows nothing when there is nothing to choose. */
export function ChoiceButtons<Value extends number | string>({
  label,
  onValueChange,
  options,
  value,
}: Readonly<{
  label: string;
  onValueChange: (value: Value) => void;
  options: { label: string; value: Value }[];
  value: Value;
}>) {
  if (options.length < 2) {
    return null;
  }

  return (
    <div aria-label={label} className="flex flex-wrap gap-2" role="group">
      {options.map((option) => (
        <RoundsSecondaryButton
          active={option.value === value}
          aria-pressed={option.value === value}
          key={option.value}
          onClick={() => onValueChange(option.value)}
        >
          {option.label}
        </RoundsSecondaryButton>
      ))}
    </div>
  );
}
