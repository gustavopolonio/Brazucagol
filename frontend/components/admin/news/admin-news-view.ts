import type { AdminNewsPost, NewsPostValues } from "@/lib/admin-news-api";
import type { NewsPost } from "@/lib/news-api";

import {
  brasiliaTimeLabel,
  createBrasiliaDate,
  formatBrasiliaDateTime,
  getBrasiliaDateParts,
} from "../../../lib/brasiliaTime.ts";

/** The same limits as `backend/src/routes/adminNews.ts`. */
export const MAX_NEWS_TITLE_LENGTH = 150;
export const MAX_NEWS_SUMMARY_LENGTH = 300;
export const MAX_NEWS_BODY_LENGTH = 20_000;
export const MAX_NEWS_COVER_URL_LENGTH = 500;

const CONTROL_CHARACTER_PATTERN = /\p{Cc}/u;
/** Line breaks and tabs are part of a markdown text. */
const FORBIDDEN_BODY_CHARACTER_PATTERN = /[^\P{Cc}\n\r\t]/u;
/** The server refuses an IP address, `localhost` and a name without a dot. */
const DOMAIN_PATTERN = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;
const DATE_TIME_INPUT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/;

export type NewsStatus = "draft" | "published" | "scheduled";

/** `keep` is only for a post that already has a date. */
export type NewsPublication = "draft" | "keep" | "now" | "schedule";

export type NewsFormValues = {
  body: string;
  coverImageUrl: string;
  publication: NewsPublication;
  /** Value of a `datetime-local` input, in Brasília time. */
  scheduledFor: string;
  summary: string;
  title: string;
};

export type NewsFormErrors = Partial<Record<keyof NewsFormValues, string>>;

export function getNewsStatus(publishedAt: string | null, currentTimestamp: number): NewsStatus {
  if (publishedAt === null) {
    return "draft";
  }

  return Date.parse(publishedAt) > currentTimestamp ? "scheduled" : "published";
}

function formatDateTime(date: string): string {
  return `${formatBrasiliaDateTime(new Date(date))} ${brasiliaTimeLabel}`;
}

export function getNewsStatusText(publishedAt: string | null, currentTimestamp: number): string {
  if (publishedAt === null) {
    return "Rascunho";
  }

  return getNewsStatus(publishedAt, currentTimestamp) === "scheduled"
    ? `Agendada para ${formatDateTime(publishedAt)}`
    : `Publicada em ${formatDateTime(publishedAt)}`;
}

/** What can be done with the post, from what is most likely to what is least likely. */
export function getPublicationOptions(
  newsPost: AdminNewsPost | null,
  currentTimestamp: number,
): { label: string; value: NewsPublication }[] {
  const publishedAt = newsPost?.publishedAt ?? null;

  switch (getNewsStatus(publishedAt, currentTimestamp)) {
  case "draft":
    return [
      { label: "Rascunho", value: "draft" },
      { label: "Publicar agora", value: "now" },
      { label: "Agendar", value: "schedule" },
    ];

  case "scheduled":
    return [
      { label: "Manter agendada", value: "keep" },
      { label: "Mudar a data", value: "schedule" },
      { label: "Publicar agora", value: "now" },
      { label: "Voltar para rascunho", value: "draft" },
    ];

  case "published":
    return [
      { label: "Manter publicada", value: "keep" },
      { label: "Agendar de novo", value: "schedule" },
      { label: "Voltar para rascunho", value: "draft" },
    ];
  }
}

export function toNewsFormValues(newsPost: AdminNewsPost | null, currentTimestamp: number): NewsFormValues {
  const publishedAt = newsPost?.publishedAt ?? null;

  return {
    body: newsPost?.body ?? "",
    coverImageUrl: newsPost?.coverImageUrl ?? "",
    publication: publishedAt ? "keep" : "draft",
    scheduledFor:
      publishedAt && getNewsStatus(publishedAt, currentTimestamp) === "scheduled"
        ? toBrasiliaDateTimeInput(new Date(publishedAt))
        : "",
    summary: newsPost?.summary ?? "",
    title: newsPost?.title ?? "",
  };
}

/** The date of a `datetime-local` input in Brasília time, or `null` when it is not filled in. */
export function parseBrasiliaDateTimeInput(value: string): Date | null {
  const dateParts = DATE_TIME_INPUT_PATTERN.exec(value)?.slice(1).map(Number);

  if (!dateParts) {
    return null;
  }

  const [year, month, day, hour, minute] = dateParts;

  return createBrasiliaDate({ day, hour, minute, month, year });
}

/** The value of a `datetime-local` input for the date, in Brasília time. */
export function toBrasiliaDateTimeInput(date: Date): string {
  const { day, hour, minute, month, year } = getBrasiliaDateParts(date);
  const [monthText, dayText, hourText, minuteText] = [month, day, hour, minute].map((datePart) =>
    String(datePart).padStart(2, "0"),
  );

  return `${year}-${monthText}-${dayText}T${hourText}:${minuteText}`;
}

function getCoverImageUrlError(coverImageUrl: string): string | undefined {
  if (!coverImageUrl) {
    return undefined;
  }

  const url = URL.canParse(coverImageUrl) ? new URL(coverImageUrl) : null;

  if (url?.protocol !== "https:" || !DOMAIN_PATTERN.test(url.hostname)) {
    return "Use um endereço completo, que comece com https://.";
  }

  return url.href.length > MAX_NEWS_COVER_URL_LENGTH
    ? `Use um endereço de até ${MAX_NEWS_COVER_URL_LENGTH} caracteres.`
    : undefined;
}

/** What the server would refuse, so that the admin knows which field to correct. */
export function getNewsFormErrors(values: NewsFormValues, currentTimestamp: number): NewsFormErrors {
  const title = values.title.trim();
  const body = values.body.trim();
  const errors: NewsFormErrors = {};

  if (!title) {
    errors.title = "Escreva o título.";
  } else if (CONTROL_CHARACTER_PATTERN.test(title)) {
    errors.title = "O título tem um caractere que não é aceito, como uma tabulação.";
  }

  if (CONTROL_CHARACTER_PATTERN.test(values.summary.trim())) {
    errors.summary = "O resumo tem um caractere que não é aceito, como uma tabulação.";
  }

  if (!body) {
    errors.body = "Escreva o texto da notícia.";
  } else if (FORBIDDEN_BODY_CHARACTER_PATTERN.test(body)) {
    errors.body = "O texto tem um caractere de controle que não é aceito.";
  }

  const coverImageUrlError = getCoverImageUrlError(values.coverImageUrl.trim());

  if (coverImageUrlError) {
    errors.coverImageUrl = coverImageUrlError;
  }

  if (values.publication === "schedule") {
    const scheduledDate = parseBrasiliaDateTimeInput(values.scheduledFor);

    if (!scheduledDate || scheduledDate.getTime() <= currentTimestamp) {
      errors.scheduledFor = "Escolha uma data e um horário no futuro.";
    }
  }

  return errors;
}

function getPublishedAt(
  { publication, scheduledFor }: NewsFormValues,
  newsPost: AdminNewsPost | null,
  currentDate: Date,
): string | null {
  switch (publication) {
  case "draft":
    return null;

  case "keep":
    return newsPost?.publishedAt ?? null;

  case "now":
    return currentDate.toISOString();

  case "schedule":
    return parseBrasiliaDateTimeInput(scheduledFor)?.toISOString() ?? null;
  }
}

/** Only for a form without errors. */
export function toNewsPostValues(
  values: NewsFormValues,
  newsPost: AdminNewsPost | null,
  currentDate: Date,
): NewsPostValues {
  return {
    body: values.body.trim(),
    coverImageUrl: values.coverImageUrl.trim() || null,
    publishedAt: getPublishedAt(values, newsPost, currentDate),
    summary: values.summary.trim() || null,
    title: values.title.trim(),
  };
}

/** Only what changed, so that what another admin changed in the other fields is kept. Empty when nothing did. */
export function getChangedNewsValues(newsPost: AdminNewsPost, values: NewsPostValues): Partial<NewsPostValues> {
  return Object.fromEntries(
    Object.entries(values).filter(([field, value]) => newsPost[field as keyof NewsPostValues] !== value),
  );
}

/** The post as the players will see it. A draft shows the date of today. */
export function toPreviewNewsPost(values: NewsPostValues, currentDate: Date): NewsPost {
  return { ...values, id: "preview", publishedAt: values.publishedAt ?? currentDate.toISOString() };
}

/** What happens to the post when it is saved, and the label of the button that saves it. */
export function getSaveTexts(
  publication: NewsPublication,
  publishedAt: string | null,
): { buttonLabel: string; description: string; successText: string } {
  switch (publication) {
  case "draft":
    return {
      buttonLabel: "Salvar rascunho",
      description: "A notícia fica guardada como rascunho: os jogadores não a veem.",
      successText: "Rascunho salvo.",
    };

  case "keep":
    return {
      buttonLabel: "Salvar alterações",
      description: "A data da publicação continua a mesma.",
      successText: "Alterações salvas.",
    };

  case "now":
    return {
      buttonLabel: "Publicar agora",
      description: "A notícia aparece para todos os jogadores assim que for salva.",
      successText: "Notícia publicada.",
    };

  case "schedule": {
    const dateText = publishedAt ? formatDateTime(publishedAt) : "";

    return {
      buttonLabel: "Agendar publicação",
      description: `A notícia será publicada em ${dateText}. Até lá, os jogadores não a veem.`,
      successText: `Notícia agendada para ${dateText}.`,
    };
  }
  }
}
