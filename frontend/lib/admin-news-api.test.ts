import assert from "node:assert/strict";
import { test } from "node:test";

import { createAdminNewsApi } from "./admin-news-api.ts";
import { ApiError, createApiClient } from "./api-client.ts";

const VALUES = {
  body: "Linha 1\n\nLinha 2",
  coverImageUrl: null,
  publishedAt: null,
  summary: null,
  title: "Título",
};
const NEWS_POST = { ...VALUES, id: "news-id" };

function createTestApi(createResponse: () => Response) {
  const requests: { body: unknown; method: string | undefined; url: string }[] = [];
  const adminNewsApi = createAdminNewsApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      requests.push({
        body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
        method: init?.method,
        url: String(input),
      });
      return createResponse();
    },
  }));

  return { adminNewsApi, requests };
}

test("reads the drafts and the posts with a date", async () => {
  const news = [NEWS_POST, { ...NEWS_POST, id: "other-id", publishedAt: "2026-12-28T22:30:00.000Z" }];
  const { adminNewsApi, requests } = createTestApi(() =>
    Response.json({ news, nextBefore: "2026-12-28T22:30:00.000Z_other-id" }),
  );

  assert.deepEqual(await adminNewsApi.getLatestNews(2), { hasMore: true, news });
  assert.deepEqual(requests, [{ body: undefined, method: "GET", url: "http://api.test/admin/news?limit=2" }]);
});

test("leaves out the posts that it cannot read", async () => {
  const unreadableNews = [
    null,
    {},
    { ...NEWS_POST, id: 1 },
    { ...NEWS_POST, title: null },
    { ...NEWS_POST, body: null },
    { ...NEWS_POST, summary: undefined },
    { ...NEWS_POST, coverImageUrl: 1 },
    { ...NEWS_POST, publishedAt: undefined },
    { ...NEWS_POST, publishedAt: "tomorrow" },
  ];
  const { adminNewsApi } = createTestApi(() => Response.json({ news: [...unreadableNews, NEWS_POST], nextBefore: null }));

  assert.deepEqual(await adminNewsApi.getLatestNews(10), { hasMore: false, news: [NEWS_POST] });
  await assert.rejects(
    createTestApi(() => Response.json({ news: unreadableNews })).adminNewsApi.getLatestNews(10),
    /cannot be read/,
  );
});

test("creates, changes and deletes a post", async () => {
  const { adminNewsApi, requests } = createTestApi(() => new Response(null, { status: 204 }));

  await adminNewsApi.createNewsPost(VALUES);
  await adminNewsApi.updateNewsPost("news-id", { title: "Outro título" });
  await adminNewsApi.deleteNewsPost("../players/me");

  assert.deepEqual(requests, [
    { body: VALUES, method: "POST", url: "http://api.test/admin/news" },
    { body: { title: "Outro título" }, method: "PATCH", url: "http://api.test/admin/news/news-id" },
    { body: undefined, method: "DELETE", url: "http://api.test/admin/news/..%2Fplayers%2Fme" },
  ]);
});

test("keeps the refusal of the API", async () => {
  const { adminNewsApi } = createTestApi(() => Response.json({ error: "Forbidden" }, { status: 403 }));

  for (const request of [
    adminNewsApi.getLatestNews(10),
    adminNewsApi.createNewsPost(VALUES),
    adminNewsApi.updateNewsPost("news-id", VALUES),
    adminNewsApi.deleteNewsPost("news-id"),
  ]) {
    await assert.rejects(request, (error) => error instanceof ApiError && error.status === 403);
  }
});
