import { apiClient, type createApiClient } from "./api-client.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "delete">;

export function createAccountApi(client: ApiClient) {
  return {
    /** Deletes the account of the session, which ends with it. It cannot be undone. */
    deleteAccount: (): Promise<void> => client.delete("/users"),
  };
}

export const accountApi = createAccountApi(apiClient);
