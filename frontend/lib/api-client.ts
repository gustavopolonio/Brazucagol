import { SERVER_URL } from "./server-url.ts";

/** `ApiError.status` when the request got no response (server down, no network, blocked by CORS). */
export const NO_RESPONSE_STATUS = 0;

type QueryValue = boolean | number | string | null | undefined;

type ApiRequestOptions = {
  query?: Record<string, QueryValue>;
  signal?: AbortSignal;
};

type ApiRequestWithBodyOptions = ApiRequestOptions & {
  body?: unknown;
};

type ApiMethod = "DELETE" | "GET" | "PATCH" | "POST" | "PUT";

type CreateApiClientOptions = {
  baseUrl: string | null;
  fetchImplementation?: typeof fetch;
};

/**
 * `serverMessage` is what the API answered, for code that needs to tell errors apart. It is in English
 * and may have internal details: show the user a generic message instead.
 */
export class ApiError extends Error {
  /** What the API answered, not checked. `undefined` without a response, `null` when it is not JSON. */
  readonly responseBody: unknown;
  readonly serverMessage: string | null;
  readonly status: number;

  constructor({
    responseBody,
    serverMessage,
    status,
  }: {
    responseBody?: unknown;
    serverMessage: string | null;
    status: number;
  }) {
    super(status === NO_RESPONSE_STATUS ? "The API did not respond" : `The API answered with status ${status}`);
    this.name = "ApiError";
    this.responseBody = responseBody;
    this.serverMessage = serverMessage;
    this.status = status;
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** The API answers `{ error }`, or `{ error: <code>, message }` in the global error handler. */
function getServerMessage(responseBody: unknown): string | null {
  if (typeof responseBody !== "object" || responseBody === null) {
    return null;
  }

  if ("message" in responseBody && typeof responseBody.message === "string") {
    return responseBody.message;
  }

  if ("error" in responseBody && typeof responseBody.error === "string") {
    return responseBody.error;
  }

  return null;
}

function buildQueryString(query: ApiRequestOptions["query"]): string {
  const searchParams = new URLSearchParams();

  for (const [name, value] of Object.entries(query ?? {})) {
    if (value !== null && value !== undefined) {
      searchParams.set(name, String(value));
    }
  }

  const queryString = searchParams.toString();
  return queryString ? `?${queryString}` : "";
}

export function createApiClient({
  baseUrl,
  fetchImplementation = (input, init) => fetch(input, init),
}: CreateApiClientOptions) {
  async function request<ResponseBody>(
    method: ApiMethod,
    path: `/${string}`,
    { body, query, signal }: ApiRequestWithBodyOptions = {},
  ): Promise<ResponseBody> {
    if (!baseUrl) {
      throw new Error("NEXT_PUBLIC_SERVER_URL is not set");
    }

    let response: Response;
    let responseText: string;

    try {
      response = await fetchImplementation(`${baseUrl}${path}${buildQueryString(query)}`, {
        // Sends the session cookie to the API, which is on another origin.
        credentials: "include",
        method,
        signal,
        // Fastify refuses an empty body that is announced as JSON.
        ...(body === undefined
          ? {}
          : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
      });
      responseText = await response.text();
    } catch (error) {
      if (signal?.aborted) {
        throw error;
      }

      throw new ApiError({ serverMessage: null, status: NO_RESPONSE_STATUS });
    }

    const responseBody = parseJson(responseText);

    if (!response.ok) {
      throw new ApiError({ responseBody, serverMessage: getServerMessage(responseBody), status: response.status });
    }

    if (responseText && responseBody === null && responseText.trim() !== "null") {
      throw new ApiError({ serverMessage: null, status: response.status });
    }

    // The caller declares the type of the endpoint: the body is not validated here.
    return (responseText ? responseBody : undefined) as ResponseBody;
  }

  return {
    delete: <ResponseBody = void>(path: `/${string}`, options?: ApiRequestWithBodyOptions) =>
      request<ResponseBody>("DELETE", path, options),
    get: <ResponseBody>(path: `/${string}`, options?: ApiRequestOptions) =>
      request<ResponseBody>("GET", path, options),
    patch: <ResponseBody = void>(path: `/${string}`, options?: ApiRequestWithBodyOptions) =>
      request<ResponseBody>("PATCH", path, options),
    post: <ResponseBody = void>(path: `/${string}`, options?: ApiRequestWithBodyOptions) =>
      request<ResponseBody>("POST", path, options),
    put: <ResponseBody = void>(path: `/${string}`, options?: ApiRequestWithBodyOptions) =>
      request<ResponseBody>("PUT", path, options),
  };
}

export const apiClient = createApiClient({ baseUrl: SERVER_URL });
