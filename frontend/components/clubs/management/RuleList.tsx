/** The rules of the server that explain why an action may be refused. */
export function RuleList({ rules }: Readonly<{ rules: string[] }>) {
  return (
    <ul className="mb-4 list-disc space-y-1 pl-5 text-sm font-semibold text-[var(--homepage-panel-text)]">
      {rules.map((rule) => (
        <li key={rule}>{rule}</li>
      ))}
    </ul>
  );
}
