import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, createApiClient, NO_RESPONSE_STATUS } from "./api-client.ts";

type RecordedRequest = { init: RequestInit | undefined; url: string };

function createTestClient(respond: () => Promise<Response> | Response) {
  const requests: RecordedRequest[] = [];
  const client = createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      requests.push({ init, url: String(input) });
      return respond();
    },
  });

  return { client, requests };
}

async function getApiError(request: Promise<unknown>): Promise<ApiError> {
  const error = await request.then(() => null, (reason: unknown) => reason);
  assert.ok(error instanceof ApiError);
  return error;
}

test("sends the session cookie in every method", async () => {
  const { client, requests } = createTestClient(() => new Response(null, { status: 204 }));

  await client.get("/items");
  await client.post("/items");
  await client.put("/items");
  await client.patch("/items");
  await client.delete("/items");

  assert.deepEqual(requests.map(({ init }) => init?.method), ["GET", "POST", "PUT", "PATCH", "DELETE"]);
  assert.ok(requests.every(({ init }) => init?.credentials === "include"));
});

test("builds the URL with the query and returns the JSON body", async () => {
  const { client, requests } = createTestClient(() => Response.json({ name: "Zico" }));

  const player = await client.get<{ name: string }>("/players", {
    query: { cursor: null, limit: 10, playerName: "Zé & Cia", season: undefined },
  });

  assert.deepEqual(player, { name: "Zico" });
  assert.equal(requests[0].url, "http://api.test/players?limit=10&playerName=Z%C3%A9+%26+Cia");
});

test("sends a JSON body, and announces no content type without one", async () => {
  const { client, requests } = createTestClient(() => new Response(null, { status: 204 }));

  assert.equal(await client.post("/players", { body: { name: "Zico" } }), undefined);
  await client.post("/players");

  assert.equal(requests[0].init?.body, '{"name":"Zico"}');
  assert.deepEqual(requests[0].init?.headers, { "Content-Type": "application/json" });
  assert.equal(requests[1].init?.body, undefined);
  assert.equal(requests[1].init?.headers, undefined);
});

test("maps an error answer to its status and server message", async () => {
  const answers: [Response, number, string | null][] = [
    [Response.json({ error: "Unauthorized" }, { status: 401 }), 401, "Unauthorized"],
    [Response.json({ error: "ValidationError", message: "Invalid request data" }, { status: 400 }), 400, "Invalid request data"],
    [new Response("<html>Bad gateway</html>", { status: 502 }), 502, null],
    [new Response(null, { status: 500 }), 500, null],
  ];

  for (const [answer, status, serverMessage] of answers) {
    const { client } = createTestClient(() => answer);
    const error = await getApiError(client.get("/players"));

    assert.equal(error.status, status);
    assert.equal(error.serverMessage, serverMessage);
  }
});

test("maps a request without an answer, or with an unreadable one, to an ApiError", async () => {
  const unreachable = createTestClient(() => Promise.reject(new TypeError("Failed to fetch")));
  const unreadable = createTestClient(() => new Response("<html></html>", { status: 200 }));

  assert.equal((await getApiError(unreachable.client.get("/players"))).status, NO_RESPONSE_STATUS);
  assert.equal((await getApiError(unreadable.client.get("/players"))).status, 200);
});

test("keeps the abort error of a request canceled by the caller", async () => {
  const abortController = new AbortController();
  abortController.abort();
  const { client } = createTestClient(() => Promise.reject(abortController.signal.reason));

  await assert.rejects(client.get("/players", { signal: abortController.signal }), { name: "AbortError" });
});

test("refuses requests when there is no server URL", async () => {
  await assert.rejects(createApiClient({ baseUrl: null }).get("/players"), /NEXT_PUBLIC_SERVER_URL/);
});
