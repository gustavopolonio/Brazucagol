// `pnpm <script> -- <arguments>` also forwards the "--" separator, which parseArgs would treat as
// the end of the options.
export function getScriptArguments(): string[] {
  const scriptArguments = process.argv.slice(2);

  return scriptArguments[0] === "--" ? scriptArguments.slice(1) : scriptArguments;
}
