import assert from "node:assert/strict";
import { test } from "node:test";

import { toMockNewsListItems, toNewsArticle, toNewsListItem } from "./news-view.ts";

const NEWS = {
  coverImageUrl: "https://images.test/cover.png",
  id: "news-id",
  // Still the day before in Brasília.
  publishedAt: "2026-12-29T01:30:00.000Z",
  summary: "Resumo",
  title: "<b>Título</b>",
};

test("an item of the list links to the post and has its date in Brasília", () => {
  assert.deepEqual(toNewsListItem(NEWS), {
    coverImageUrl: "https://images.test/cover.png",
    href: "/noticias/news-id#gazeta",
    id: "news-id",
    publishedDateText: "28 de dezembro de 2026",
    text: "Resumo",
    title: "<b>Título</b>",
  });
});

test("the summary and the cover are optional", () => {
  const { coverImageUrl, text } = toNewsListItem({ ...NEWS, coverImageUrl: null, summary: null });

  assert.equal(coverImageUrl, undefined);
  assert.equal(text, "");
});

test("only http(s) covers are used", () => {
  for (const coverImageUrl of ["javascript:alert(1)", "data:image/png;base64,AAAA", "/cover.png", "cover"]) {
    assert.equal(toNewsListItem({ ...NEWS, coverImageUrl }).coverImageUrl, undefined);
    assert.equal(toNewsArticle({ ...NEWS, body: "Texto", coverImageUrl }).coverImageUrl, undefined);
  }
});

test("the id of a post cannot change the address of the link", () => {
  assert.equal(toNewsListItem({ ...NEWS, id: "../perfil?a#b" }).href, "/noticias/..%2Fperfil%3Fa%23b#gazeta");
});

test("the text of the complete post is not changed", () => {
  const body = "Linha 1\n\n<script>alert(1)</script>";

  assert.deepEqual(toNewsArticle({ ...NEWS, body }), {
    body,
    coverImageUrl: "https://images.test/cover.png",
    publishedDateText: "28 de dezembro de 2026",
    title: "<b>Título</b>",
  });
});

test("the mock stories go from the newest one to the oldest one, without a link", () => {
  const story = { category: "Copa", highlight: "Destaque.", summary: "Resumo.", title: "Título" };

  assert.deepEqual(
    toMockNewsListItems([
      { ...story, id: "older", publishedAt: "2026-04-17T21:10:00-03:00" },
      { ...story, id: "newer", publishedAt: "2026-04-18T09:30:00-03:00" },
    ]),
    [
      {
        category: "Copa",
        id: "newer",
        publishedDateText: "18 de abril de 2026",
        text: "Resumo. Destaque.",
        title: "Título",
      },
      {
        category: "Copa",
        id: "older",
        publishedDateText: "17 de abril de 2026",
        text: "Resumo. Destaque.",
        title: "Título",
      },
    ],
  );
});
