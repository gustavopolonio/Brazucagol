import { ApiError, NO_RESPONSE_STATUS } from "./api-client.ts";

export type ServerListFailure = {
  /** The API did not accept the session (401 or 403), so it has to be checked again. */
  isSessionRefused: boolean;
  message: string;
};

export type ServerData<Data> =
  | { data: Data; status: "ready" }
  | { failure: ServerListFailure; status: "failed" }
  | { status: "loading" };

export type ServerList<Item> =
  | { failure: ServerListFailure; status: "failed" }
  | { items: Item[]; status: "ready" }
  | { status: "loading" };

export function getServerListFailure(error: unknown, defaultMessage: string): ServerListFailure {
  const status = error instanceof ApiError ? error.status : null;

  switch (status) {
  case 401:
    return { isSessionRefused: true, message: "Sua sessão terminou. Entre novamente." };

  case 403:
    return { isSessionRefused: true, message: defaultMessage };

  case NO_RESPONSE_STATUS:
    return { isSessionRefused: false, message: "Não foi possível falar com o servidor." };

  default:
    return { isSessionRefused: false, message: defaultMessage };
  }
}
