"use client";

import { Plus } from "lucide-react";
import { useEffect, useState } from "react";

import { AdminSection } from "@/components/admin/AdminSection";
import { getNewsStatusText } from "@/components/admin/news/admin-news-view";
import { NewsEditor } from "@/components/admin/news/NewsEditor";
import { useAdminNews } from "@/components/admin/news/useAdminNews";
import { NewsCover } from "@/components/news/NewsCover";
import { ActionFeedbackBox } from "@/components/ui/ActionFeedbackBox";
import { Button } from "@/components/ui/Button";
import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import { ServerFailure } from "@/components/ui/ServerDataContent";
import { ServerListContent } from "@/components/ui/ServerListContent";
import type { AdminNewsPost } from "@/lib/admin-news-api";
import { getImageUrl } from "@/lib/image-url";

const CLOCK_INTERVAL_MILLISECONDS = 30_000;

/** So that a scheduled post becomes a published one on the screen too. It can be some seconds late. */
function useClockTimestamp(): number {
  const [currentTimestamp, setCurrentTimestamp] = useState(() => Date.now());

  useEffect(() => {
    const intervalId = setInterval(() => setCurrentTimestamp(Date.now()), CLOCK_INTERVAL_MILLISECONDS);

    return () => clearInterval(intervalId);
  }, []);

  return currentTimestamp;
}

/** The post that is open, or a new one. */
type OpenEditor = { newsPost: AdminNewsPost | null };

export function AdminNews() {
  const {
    deleteNews,
    feedback,
    hasMore,
    isBusy,
    isLoadingMore,
    isOutdated,
    list,
    loadedTimestamp,
    refresh,
    reload,
    saveNews,
    showMore,
  } = useAdminNews();
  const [openEditor, setOpenEditor] = useState<OpenEditor | null>(null);
  const [newsPostToDelete, setNewsPostToDelete] = useState<AdminNewsPost | null>(null);
  const currentTimestamp = Math.max(useClockTimestamp(), loadedTimestamp);

  function handleConfirmDeletion() {
    if (newsPostToDelete) {
      deleteNews(newsPostToDelete);
    }

    setNewsPostToDelete(null);
  }

  return (
    <AdminSection
      headerAction={
        openEditor ? null : (
          <Button
            className="gap-2 rounded-full px-5 py-2.5 text-sm font-black"
            disabled={isBusy}
            onClick={() => setOpenEditor({ newsPost: null })}
            variant="primary"
          >
            <Plus className="h-4 w-4" strokeWidth={3} />
            Nova notícia
          </Button>
        )
      }
      title="Notícias"
    >
      <div className="space-y-4">
        {feedback ? <ActionFeedbackBox feedback={feedback} /> : null}

        {openEditor ? (
          <NewsEditor
            isSaving={isBusy}
            newsPost={openEditor.newsPost}
            onClose={() => setOpenEditor(null)}
            onSave={(request, successText) =>
              saveNews({ onSaved: () => setOpenEditor(null), request, successText })
            }
          />
        ) : (
          <>
            <ServerListContent emptyMessage="Nenhuma notícia criada ainda." list={list} onReload={reload}>
              {(newsPosts) => (
                <ul className="space-y-3">
                  {newsPosts.map((newsPost) => (
                    <AdminNewsItem
                      currentTimestamp={currentTimestamp}
                      isBusy={isBusy}
                      key={newsPost.id}
                      newsPost={newsPost}
                      onDelete={() => setNewsPostToDelete(newsPost)}
                      onEdit={() => setOpenEditor({ newsPost })}
                    />
                  ))}
                </ul>
              )}
            </ServerListContent>

            {isOutdated ? (
              <ServerFailure message="Não foi possível atualizar as notícias." onReload={refresh} />
            ) : hasMore ? (
              <div className="flex justify-center">
                <Button
                  className="rounded-full px-6 py-3 text-sm font-black"
                  disabled={isBusy || isLoadingMore}
                  onClick={showMore}
                  variant="secondary"
                >
                  {isLoadingMore ? "Carregando..." : "Ver notícias mais antigas"}
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>

      <ConfirmationModal
        confirmLabel="Apagar notícia"
        message={`Apagar a notícia "${newsPostToDelete?.title}"? Se já foi publicada, ela some para todos os jogadores. Não dá para desfazer por aqui.`}
        onCancel={() => setNewsPostToDelete(null)}
        onConfirm={handleConfirmDeletion}
        open={newsPostToDelete !== null}
      />
    </AdminSection>
  );
}

function AdminNewsItem({
  currentTimestamp,
  isBusy,
  newsPost: { coverImageUrl, publishedAt, summary, title },
  onDelete,
  onEdit,
}: Readonly<{
  currentTimestamp: number;
  isBusy: boolean;
  newsPost: AdminNewsPost;
  onDelete: () => void;
  onEdit: () => void;
}>) {
  return (
    <li className="flex flex-col gap-3 rounded-[18px] border border-[var(--homepage-panel-divider)] bg-white p-3 sm:flex-row sm:items-center">
      <NewsCover className="h-32 w-full shrink-0 sm:h-20 sm:w-28" imageUrl={getImageUrl(coverImageUrl)} />

      <div className="min-w-0 flex-1">
        <p className="text-xs font-black uppercase tracking-[0.08em] text-[var(--homepage-highlight-label)]">
          {getNewsStatusText(publishedAt, currentTimestamp)}
        </p>
        <h3 className="mt-1 font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">{title}</h3>
        {summary ? (
          <p className="mt-1 text-sm font-semibold wrap-anywhere text-[var(--homepage-panel-text-muted)]">{summary}</p>
        ) : null}
      </div>

      <div className="flex shrink-0 gap-2">
        <Button
          aria-label={`Editar a notícia ${title}`}
          className="rounded-full px-4 py-2 text-sm font-black"
          disabled={isBusy}
          onClick={onEdit}
          variant="secondary"
        >
          Editar
        </Button>
        <Button
          aria-label={`Apagar a notícia ${title}`}
          className="rounded-full px-4 py-2 text-sm font-black"
          disabled={isBusy}
          onClick={onDelete}
          variant="destructive"
        >
          Apagar
        </Button>
      </div>
    </li>
  );
}
