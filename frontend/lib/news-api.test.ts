import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, createApiClient } from "./api-client.ts";
import { createNewsApi, createNewsFeed, type LatestNews } from "./news-api.ts";

const NEWS = {
  coverImageUrl: "https://images.test/cover.png",
  id: "news-id",
  publishedAt: "2026-12-28T22:30:00.000Z",
  summary: "Resumo",
  title: "Título",
};
const NEWS_POST = { ...NEWS, body: "Primeira linha\nSegunda linha", updatedAt: "2026-12-28T22:30:00.000Z" };

/** Answers each request with the next response. */
function createTestApi(responseBodies: unknown[], status = 200) {
  const urls: string[] = [];
  const newsApi = createNewsApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input) => {
      urls.push(String(input));
      return Response.json(responseBodies[urls.length - 1], { status });
    },
  }));

  return { newsApi, urls };
}

test("reads the latest news, with or without a summary and a cover", async () => {
  const news = [NEWS, { ...NEWS, coverImageUrl: null, id: "other-id", summary: null }];
  const { newsApi, urls } = createTestApi([{ news, nextBefore: null }]);

  assert.deepEqual(await newsApi.getLatestNews(10), { hasMore: false, news });
  assert.deepEqual(urls, ["http://api.test/news?limit=10"]);
});

test("tells when there are older news", async () => {
  const { newsApi } = createTestApi([{ news: [NEWS], nextBefore: "2026-12-28T22:30:00.000Z_news-id" }]);

  assert.deepEqual(await newsApi.getLatestNews(1), { hasMore: true, news: [NEWS] });
});

test("asks for at most 50 posts at once", async () => {
  const olderNews = { ...NEWS, id: "older-id" };
  const { newsApi, urls } = createTestApi([
    { news: [NEWS], nextBefore: "2026-12-28T22:30:00.000Z_news-id" },
    { news: [olderNews], nextBefore: "2026-12-01T22:30:00.000Z_older-id" },
  ]);

  assert.deepEqual(await newsApi.getLatestNews(60), { hasMore: true, news: [NEWS, olderNews] });
  assert.deepEqual(urls, [
    "http://api.test/news?limit=50",
    "http://api.test/news?before=2026-12-28T22%3A30%3A00.000Z_news-id&limit=10",
  ]);
});

test("does not ask for more after the last page", async () => {
  const { newsApi, urls } = createTestApi([{ news: [NEWS], nextBefore: null }]);

  assert.deepEqual(await newsApi.getLatestNews(60), { hasMore: false, news: [NEWS] });
  assert.equal(urls.length, 1);
});

test("an empty list is not an error", async () => {
  const { newsApi } = createTestApi([{ news: [], nextBefore: null }]);

  assert.deepEqual(await newsApi.getLatestNews(10), { hasMore: false, news: [] });
});

test("leaves out the news that it cannot read", async () => {
  const unreadableNews = [
    null,
    "news",
    {},
    { ...NEWS, id: 1 },
    { ...NEWS, title: null },
    { ...NEWS, summary: undefined },
    { ...NEWS, coverImageUrl: 1 },
    { ...NEWS, publishedAt: null },
    { ...NEWS, publishedAt: "yesterday" },
  ];

  assert.deepEqual(
    await createTestApi([{ news: [...unreadableNews, NEWS], nextBefore: 1 }]).newsApi.getLatestNews(10),
    { hasMore: false, news: [NEWS] },
  );
  await assert.rejects(createTestApi([{ news: unreadableNews }]).newsApi.getLatestNews(10), /cannot be read/);
});

test("rejects an answer without the list", async () => {
  for (const responseBody of [null, [], {}, "text", { news: null }, { news: {} }]) {
    await assert.rejects(createTestApi([responseBody]).newsApi.getLatestNews(10), /without the list/);
  }
});

test("reads one post", async () => {
  const { newsApi, urls } = createTestApi([NEWS_POST]);

  assert.deepEqual(await newsApi.getNewsPost("news-id"), NEWS_POST);
  assert.deepEqual(urls, ["http://api.test/news/news-id"]);
});

test("the id in the address of the screen cannot change the endpoint", async () => {
  const { newsApi, urls } = createTestApi([NEWS_POST]);
  await newsApi.getNewsPost("../players/me?a=b");

  assert.deepEqual(urls, ["http://api.test/news/..%2Fplayers%2Fme%3Fa%3Db"]);
});

test("a post that does not exist, or an id that is not valid, is not an error", async () => {
  for (const status of [400, 404]) {
    assert.equal(await createTestApi([{ error: "News not found." }], status).newsApi.getNewsPost("news-id"), null);
  }
});

test("rejects a post that it cannot read", async () => {
  for (const responseBody of [null, [], {}, "text", NEWS, { ...NEWS_POST, body: null }, { ...NEWS_POST, title: 1 }]) {
    await assert.rejects(createTestApi([responseBody]).newsApi.getNewsPost("news-id"), /cannot be read/);
  }
});

test("keeps the error of the API", async () => {
  const { newsApi } = createTestApi([{ error: "InternalServerError" }, { error: "InternalServerError" }], 500);

  await assert.rejects(newsApi.getLatestNews(10), ApiError);
  await assert.rejects(newsApi.getNewsPost("news-id"), ApiError);
});

test("the feed has one more page after each request for more", async () => {
  const counts: number[] = [];
  const latestNews: LatestNews = { hasMore: true, news: [NEWS] };
  const newsFeed = createNewsFeed({
    getLatestNews: async (count) => {
      counts.push(count);
      return latestNews;
    },
  });
  const { signal } = new AbortController();

  assert.deepEqual(await newsFeed.load(signal), { data: latestNews, isOutdated: false });
  newsFeed.wantMore();
  await newsFeed.load(signal);
  await newsFeed.load(signal);

  assert.deepEqual(counts, [10, 20, 20]);
});
