import { getServerListFailure } from "./server-list.ts";

export type KeptData<Data> = {
  data: Data;
  /** The last attempt failed, so `data` is what the one before it loaded. */
  isOutdated: boolean;
};

/**
 * The same `load`, for data that is loaded again while it is on the screen: a failure after a first success keeps
 * what was loaded. A session that the API refuses is always a failure.
 */
export function keepLastData<Data>(
  load: (signal: AbortSignal) => Promise<Data>,
): (signal: AbortSignal) => Promise<KeptData<Data>> {
  let lastLoaded: { data: Data } | null = null;

  return async (signal) => {
    try {
      const data = await load(signal);
      lastLoaded = { data };

      return { data, isOutdated: false };
    } catch (error) {
      if (!lastLoaded || getServerListFailure(error, "").isSessionRefused) {
        throw error;
      }

      return { data: lastLoaded.data, isOutdated: true };
    }
  };
}
