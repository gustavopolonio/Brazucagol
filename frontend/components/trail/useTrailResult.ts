import { mockResultSource } from "@/components/penalty/usePenaltyResult";
import { getGameplayClient } from "@/lib/gameplay";
import { SERVER_URL } from "@/lib/server-url";

import { createServerTrailResultSource, type TrailResultSource } from "./trailResult";

const mockTrailResultSource: TrailResultSource = {
  hasOwnTimeLimit: mockResultSource.hasOwnTimeLimit,
  // The action bar has no messages on mock data.
  requestResult: async () => ({ result: await mockResultSource.requestResult("trail"), showInActionBar: () => {} }),
};

const resultSource = SERVER_URL ? createServerTrailResultSource(getGameplayClient) : mockTrailResultSource;

/** The server decides the result, or a mock when the app runs without one. The picks are not sent: they are only visual. */
export function useTrailResult(): TrailResultSource {
  return resultSource;
}
