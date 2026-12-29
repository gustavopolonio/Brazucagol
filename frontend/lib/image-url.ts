/** Only absolute http(s) addresses: anything else that the server sends is not an image to load. */
export function getImageUrl(value: string | null): string | undefined {
  try {
    const { href, protocol } = new URL(value ?? "");

    return ["http:", "https:"].includes(protocol) ? href : undefined;
  } catch {
    return undefined;
  }
}
