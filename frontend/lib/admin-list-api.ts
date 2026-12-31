import type { createApiClient } from "./api-client.ts";
import { readList, type Unverified } from "./game-data-api.ts";
import type { ListStart } from "./growing-list.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get">;

/** The most entries that each list of the administration returns at once. */
export const MAX_ENTRIES_PER_REQUEST = 100;

/** The first `count` entries of an endpoint that is asked by the number of the page. */
export async function getFirstEntries<Entry>(
  client: ApiClient,
  path: `/${string}`,
  listName: string,
  isEntry: (value: unknown) => value is Entry,
  count: number,
  { search, signal, status }: { search?: string; signal?: AbortSignal; status?: string },
): Promise<ListStart<Entry>> {
  // The same in every request, because the server finds the start of a page with it.
  const limit = Math.min(count, MAX_ENTRIES_PER_REQUEST);
  const entries: Entry[] = [];
  let total = 0;

  for (let page = 1; (page - 1) * limit < count; page += 1) {
    const response = await client.get<Unverified<Record<string, unknown>>>(path, {
      query: { limit, page, search, status },
      signal,
    });

    entries.push(...readList(response?.[listName], isEntry));
    total = typeof response?.total === "number" ? response.total : 0;

    if (page * limit >= total) {
      break;
    }
  }

  return { hasMore: total > count, items: entries.slice(0, count) };
}
