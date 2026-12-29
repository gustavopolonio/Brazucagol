"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { AdminField } from "@/components/admin/AdminField";
import {
  getChangedNewsValues,
  getNewsFormErrors,
  getPublicationOptions,
  getSaveTexts,
  MAX_NEWS_BODY_LENGTH,
  MAX_NEWS_COVER_URL_LENGTH,
  MAX_NEWS_SUMMARY_LENGTH,
  MAX_NEWS_TITLE_LENGTH,
  toBrasiliaDateTimeInput,
  toNewsFormValues,
  toNewsPostValues,
  toPreviewNewsPost,
  type NewsFormErrors,
  type NewsFormValues,
} from "@/components/admin/news/admin-news-view";
import type { SaveNewsRequest } from "@/components/admin/news/useAdminNews";
import { toNewsArticle } from "@/components/news/news-view";
import { NewsArticleContent } from "@/components/news/NewsArticlePage";
import { Button } from "@/components/ui/Button";
import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import { InfoBox } from "@/components/ui/InfoBox";
import { Input } from "@/components/ui/Input";
import { RadioPill } from "@/components/ui/RadioPill";
import type { AdminNewsPost } from "@/lib/admin-news-api";

type NewsEditorProps = {
  isSaving: boolean;
  /** `null` for a new post. */
  newsPost: AdminNewsPost | null;
  onClose: () => void;
  onSave: (request: SaveNewsRequest, successText: string) => void;
};

/** Writes a post in two steps: the form, and then the preview, which is the only place that saves. */
export function NewsEditor({ isSaving, newsPost, onClose, onSave }: Readonly<NewsEditorProps>) {
  const [openedTimestamp] = useState(() => Date.now());
  const [initialValues] = useState(() => toNewsFormValues(newsPost, openedTimestamp));
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<NewsFormErrors>({});
  /** When the preview was opened, or `null` in the form. */
  const [previewDate, setPreviewDate] = useState<Date | null>(null);
  const [isDiscarding, setIsDiscarding] = useState(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const isPreviewing = previewDate !== null;

  // With braces: some browsers return a promise from `scrollIntoView`, which is not a cleanup function.
  useEffect(() => {
    editorRef.current?.scrollIntoView({ block: "start" });
  }, [isPreviewing]);

  function changeValues(changedValues: Partial<NewsFormValues>) {
    setValues((currentValues) => ({ ...currentValues, ...changedValues }));
    setErrors((currentErrors) =>
      Object.fromEntries(Object.entries(currentErrors).filter(([field]) => !(field in changedValues))),
    );
  }

  /** Returns whether there are none. */
  function checkValues(): boolean {
    const currentErrors = getNewsFormErrors(values, Date.now());
    setErrors(currentErrors);

    return Object.keys(currentErrors).length === 0;
  }

  function handlePreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (checkValues()) {
      setPreviewDate(new Date());
    }
  }

  function handleSave() {
    // Again, because the date of a scheduled post may have passed since the preview was opened.
    if (!checkValues()) {
      setPreviewDate(null);
      return;
    }

    const newsPostValues = toNewsPostValues(values, newsPost, new Date());

    onSave(
      newsPost
        ? { newsId: newsPost.id, values: getChangedNewsValues(newsPost, newsPostValues) }
        : { newsId: null, values: newsPostValues },
      getSaveTexts(values.publication, newsPostValues.publishedAt).successText,
    );
  }

  function handleCancel() {
    if (JSON.stringify(values) === JSON.stringify(initialValues)) {
      onClose();
    } else {
      setIsDiscarding(true);
    }
  }

  return (
    <div className="scroll-mt-4" ref={editorRef}>
      {previewDate ? (
        <NewsPreview
          isSaving={isSaving}
          newsPost={newsPost}
          onBack={() => setPreviewDate(null)}
          onSave={handleSave}
          previewDate={previewDate}
          values={values}
        />
      ) : (
        <form className="space-y-4" noValidate onSubmit={handlePreview}>
          <h3 className="font-black text-[var(--homepage-panel-text-strong)]">
            {newsPost ? "Editar notícia" : "Nova notícia"}
          </h3>

          <AdminField error={errors.title} label="Título">
            {(inputProps) => (
              <Input
                {...inputProps}
                maxLength={MAX_NEWS_TITLE_LENGTH}
                onChange={(event) => changeValues({ title: event.target.value })}
                type="text"
                value={values.title}
              />
            )}
          </AdminField>

          <AdminField error={errors.summary} hint="Opcional. Aparece na lista de notícias." label="Resumo">
            {(inputProps) => (
              <Input
                {...inputProps}
                maxLength={MAX_NEWS_SUMMARY_LENGTH}
                onChange={(event) => changeValues({ summary: event.target.value })}
                type="text"
                value={values.summary}
              />
            )}
          </AdminField>

          <AdminField
            error={errors.coverImageUrl}
            hint="Opcional. Endereço de uma imagem que já está na internet."
            label="Imagem de capa"
          >
            {(inputProps) => (
              <Input
                {...inputProps}
                inputMode="url"
                maxLength={MAX_NEWS_COVER_URL_LENGTH}
                onChange={(event) => changeValues({ coverImageUrl: event.target.value })}
                placeholder="https://"
                type="text"
                value={values.coverImageUrl}
              />
            )}
          </AdminField>

          <AdminField error={errors.body} hint="Em markdown." label="Texto">
            {(inputProps) => (
              <textarea
                {...inputProps}
                maxLength={MAX_NEWS_BODY_LENGTH}
                onChange={(event) => changeValues({ body: event.target.value })}
                rows={14}
                value={values.body}
              />
            )}
          </AdminField>

          <fieldset>
            <legend className="mb-1.5 text-sm font-black text-[var(--homepage-panel-text-strong)]">Publicação</legend>
            <div className="flex flex-wrap gap-2 text-sm text-[var(--homepage-panel-text)]">
              {getPublicationOptions(newsPost, openedTimestamp).map(({ label, value }) => (
                <RadioPill
                  checked={values.publication === value}
                  className="focus-within:ring-2 focus-within:ring-[var(--ring)]"
                  key={value}
                  name="publication"
                  // With the date too, only to remove its error.
                  onChange={() => changeValues({ publication: value, scheduledFor: values.scheduledFor })}
                >
                  {label}
                </RadioPill>
              ))}
            </div>
          </fieldset>

          {values.publication === "schedule" ? (
            <AdminField error={errors.scheduledFor} hint="No horário de Brasília." label="Publicar em">
              {(inputProps) => (
                <Input
                  {...inputProps}
                  min={toBrasiliaDateTimeInput(new Date(openedTimestamp))}
                  onChange={(event) => changeValues({ scheduledFor: event.target.value })}
                  type="datetime-local"
                  value={values.scheduledFor}
                />
              )}
            </AdminField>
          ) : null}

          <div className="flex flex-wrap justify-end gap-3">
            <Button
              className="rounded-full px-5 py-3 text-sm font-black"
              disabled={isSaving}
              onClick={handleCancel}
              variant="secondary"
            >
              Cancelar
            </Button>
            <Button
              className="rounded-full px-5 py-3 text-sm font-black"
              disabled={isSaving}
              type="submit"
              variant="primary"
            >
              Ver prévia
            </Button>
          </div>
        </form>
      )}

      <ConfirmationModal
        cancelLabel="Continuar editando"
        confirmLabel="Descartar"
        message="Descartar o que você escreveu? Nada foi salvo."
        onCancel={() => setIsDiscarding(false)}
        onConfirm={onClose}
        open={isDiscarding}
      />
    </div>
  );
}

function NewsPreview({
  isSaving,
  newsPost,
  onBack,
  onSave,
  previewDate,
  values,
}: Readonly<{
  isSaving: boolean;
  newsPost: AdminNewsPost | null;
  onBack: () => void;
  onSave: () => void;
  previewDate: Date;
  values: NewsFormValues;
}>) {
  const newsPostValues = toNewsPostValues(values, newsPost, previewDate);
  const { buttonLabel, description } = getSaveTexts(values.publication, newsPostValues.publishedAt);
  const hasChanges = !newsPost || Object.keys(getChangedNewsValues(newsPost, newsPostValues)).length > 0;

  return (
    <div className="space-y-4">
      <h3 className="font-black text-[var(--homepage-panel-text-strong)]">Prévia da notícia</h3>

      <div
        className="rounded-[18px] border border-[var(--homepage-panel-border)] bg-[linear-gradient(180deg,rgba(255,251,242,0.98)_0%,rgba(244,237,223,0.98)_100%)] p-4 md:p-6"
        style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
      >
        {/* The same component as the page of the post, so the preview is always what the players will see. */}
        <NewsArticleContent newsArticle={toNewsArticle(toPreviewNewsPost(newsPostValues, previewDate))} />
      </div>

      <InfoBox>{hasChanges ? description : "Nada mudou nesta notícia, então não há o que salvar."}</InfoBox>

      <div className="flex flex-wrap justify-end gap-3">
        <Button
          className="rounded-full px-5 py-3 text-sm font-black"
          disabled={isSaving}
          onClick={onBack}
          variant="secondary"
        >
          Voltar para a edição
        </Button>
        <Button
          className="rounded-full px-5 py-3 text-sm font-black"
          disabled={isSaving || !hasChanges}
          onClick={onSave}
          variant="primary"
        >
          {isSaving ? "Salvando..." : buttonLabel}
        </Button>
      </div>
    </div>
  );
}
