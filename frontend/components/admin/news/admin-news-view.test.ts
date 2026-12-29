import assert from "node:assert/strict";
import { test } from "node:test";

import {
  getChangedNewsValues,
  getNewsFormErrors,
  getNewsStatusText,
  getPublicationOptions,
  getSaveTexts,
  parseBrasiliaDateTimeInput,
  toBrasiliaDateTimeInput,
  toNewsFormValues,
  toNewsPostValues,
  toPreviewNewsPost,
  type NewsFormValues,
} from "./admin-news-view.ts";

const CURRENT_DATE = new Date("2026-12-29T15:00:00.000Z");
const CURRENT_TIMESTAMP = CURRENT_DATE.getTime();
const PAST = "2026-12-28T22:30:15.123Z";
const FUTURE = "2026-12-31T01:30:15.123Z";

const DRAFT = {
  body: "Texto",
  coverImageUrl: null,
  id: "news-id",
  publishedAt: null,
  summary: null,
  title: "Título",
};
const FORM_VALUES: NewsFormValues = {
  body: "Texto",
  coverImageUrl: "",
  publication: "draft",
  scheduledFor: "",
  summary: "",
  title: "Título",
};

function getErrorFields(changedValues: Partial<NewsFormValues>): string[] {
  return Object.keys(getNewsFormErrors({ ...FORM_VALUES, ...changedValues }, CURRENT_TIMESTAMP));
}

test("the status of a post comes from its date", () => {
  assert.equal(getNewsStatusText(null, CURRENT_TIMESTAMP), "Rascunho");
  assert.equal(getNewsStatusText(PAST, CURRENT_TIMESTAMP), "Publicada em 28/12/2026, 19:30 (Brasília)");
  assert.equal(getNewsStatusText(FUTURE, CURRENT_TIMESTAMP), "Agendada para 30/12/2026, 22:30 (Brasília)");
  assert.match(getNewsStatusText(FUTURE, Date.parse(FUTURE)), /^Publicada em/);
});

test("the first option of publication never changes who sees the post", () => {
  const getFirstOption = (publishedAt: string | null) =>
    getPublicationOptions({ ...DRAFT, publishedAt }, CURRENT_TIMESTAMP)[0].value;

  assert.equal(getPublicationOptions(null, CURRENT_TIMESTAMP)[0].value, "draft");
  assert.equal(getFirstOption(null), "draft");
  assert.equal(getFirstOption(FUTURE), "keep");
  assert.equal(getFirstOption(PAST), "keep");
});

test("the form starts with the option that keeps the post as it is", () => {
  assert.equal(toNewsFormValues(null, CURRENT_TIMESTAMP).publication, "draft");
  assert.deepEqual(toNewsFormValues(DRAFT, CURRENT_TIMESTAMP), FORM_VALUES);
  assert.deepEqual(toNewsFormValues({ ...DRAFT, publishedAt: FUTURE }, CURRENT_TIMESTAMP), {
    ...FORM_VALUES,
    publication: "keep",
    scheduledFor: "2026-12-30T22:30",
  });
  assert.equal(toNewsFormValues({ ...DRAFT, publishedAt: PAST }, CURRENT_TIMESTAMP).scheduledFor, "");
});

test("the date of the form is in Brasília time, whatever the device uses", () => {
  assert.deepEqual(parseBrasiliaDateTimeInput("2026-12-30T22:30"), new Date("2026-12-31T01:30:00.000Z"));
  assert.equal(toBrasiliaDateTimeInput(new Date("2026-12-31T01:30:00.000Z")), "2026-12-30T22:30");
  assert.equal(toBrasiliaDateTimeInput(new Date("2027-01-02T04:05:00.000Z")), "2027-01-02T01:05");

  for (const value of ["", "2026-12-30", "text", "12026-12-30T22:30"]) {
    assert.equal(parseBrasiliaDateTimeInput(value), null);
  }
});

test("tells which field the server would refuse", () => {
  assert.deepEqual(getErrorFields({}), []);
  assert.deepEqual(getErrorFields({ body: "Linha 1\r\n\tLinha 2", coverImageUrl: " https://images.test/cover.png " }), []);
  assert.deepEqual(getErrorFields({ body: " \n", title: "  " }), ["title", "body"]);
  assert.deepEqual(getErrorFields({ title: "Um\tdois" }), ["title"]);
  assert.deepEqual(getErrorFields({ summary: "Um\u0000dois" }), ["summary"]);
  assert.deepEqual(getErrorFields({ body: "Um\u0007dois" }), ["body"]);
});

test("the cover needs an https address with a domain", () => {
  for (const coverImageUrl of [
    "cover.png",
    "http://images.test/cover.png",
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "https://localhost/cover.png",
    "https://127.0.0.1/cover.png",
    `https://images.test/${"a".repeat(500)}`,
  ]) {
    assert.deepEqual(getErrorFields({ coverImageUrl }), ["coverImageUrl"], coverImageUrl);
  }
});

test("a post can only be scheduled for the future", () => {
  assert.deepEqual(getErrorFields({ publication: "schedule" }), ["scheduledFor"]);
  assert.deepEqual(getErrorFields({ publication: "schedule", scheduledFor: "2026-12-29T12:00" }), ["scheduledFor"]);
  assert.deepEqual(getErrorFields({ publication: "schedule", scheduledFor: "2026-12-29T12:01" }), []);
  assert.deepEqual(getErrorFields({ scheduledFor: "2020-01-01T00:00" }), []);
});

test("sends clean texts, and null for the optional ones that are empty", () => {
  assert.deepEqual(
    toNewsPostValues({ ...FORM_VALUES, body: "\nTexto\n", summary: "  ", title: " Título " }, null, CURRENT_DATE),
    { body: "Texto", coverImageUrl: null, publishedAt: null, summary: null, title: "Título" },
  );
});

test("each option of publication has its date", () => {
  const scheduledPost = { ...DRAFT, publishedAt: FUTURE };
  const getPublishedAt = (publication: NewsFormValues["publication"]) =>
    toNewsPostValues({ ...FORM_VALUES, publication, scheduledFor: "2026-12-30T10:00" }, scheduledPost, CURRENT_DATE)
      .publishedAt;

  assert.equal(getPublishedAt("draft"), null);
  assert.equal(getPublishedAt("keep"), FUTURE);
  assert.equal(getPublishedAt("now"), "2026-12-29T15:00:00.000Z");
  assert.equal(getPublishedAt("schedule"), "2026-12-30T13:00:00.000Z");
});

test("only what changed is sent, so a post that is kept keeps its exact date", () => {
  const newsPost = { ...DRAFT, publishedAt: PAST };
  const formValues = toNewsFormValues(newsPost, CURRENT_TIMESTAMP);
  const getChanges = (changedValues: Partial<NewsFormValues>) =>
    getChangedNewsValues(newsPost, toNewsPostValues({ ...formValues, ...changedValues }, newsPost, CURRENT_DATE));

  assert.deepEqual(getChanges({}), {});
  assert.deepEqual(getChanges({ title: "Outro" }), { title: "Outro" });
  assert.deepEqual(getChanges({ publication: "draft", summary: "Resumo" }), { publishedAt: null, summary: "Resumo" });
});

test("the preview of a draft has the date of today", () => {
  const values = toNewsPostValues(FORM_VALUES, null, CURRENT_DATE);

  assert.equal(toPreviewNewsPost(values, CURRENT_DATE).publishedAt, CURRENT_DATE.toISOString());
  assert.equal(toPreviewNewsPost({ ...values, publishedAt: FUTURE }, CURRENT_DATE).publishedAt, FUTURE);
});

test("the button that saves says what happens", () => {
  assert.equal(getSaveTexts("now", CURRENT_DATE.toISOString()).buttonLabel, "Publicar agora");
  assert.equal(getSaveTexts("draft", null).successText, "Rascunho salvo.");
  assert.equal(
    getSaveTexts("schedule", FUTURE).successText,
    "Notícia agendada para 30/12/2026, 22:30 (Brasília).",
  );
});
