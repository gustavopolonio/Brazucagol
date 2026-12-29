/** Nothing when the server has no color that can be shown. */
export function ClubColors({ colors }: Readonly<{ colors: string[] }>) {
  return colors.length > 0 ? (
    <span aria-hidden className="flex h-4 shrink-0 overflow-hidden rounded-full border border-black/25">
      {colors.map((color, colorIndex) => (
        <span className="w-3" key={colorIndex} style={{ backgroundColor: color }} />
      ))}
    </span>
  ) : null;
}
