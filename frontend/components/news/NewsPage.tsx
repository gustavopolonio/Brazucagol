"use client";

import Link from "next/link";

import { NewsCover } from "@/components/news/NewsCover";
import { NewsPanel } from "@/components/news/NewsPanel";
import type { NewsListItem } from "@/components/news/news-view";
import { useNews } from "@/components/news/useNews";
import { Button } from "@/components/ui/Button";
import { ServerFailure } from "@/components/ui/ServerDataContent";
import { ServerListContent } from "@/components/ui/ServerListContent";

export function NewsPage() {
  const { hasMore, isLoadingMore, isOutdated, list, refresh, reload, showMore } = useNews();

  return (
    <NewsPanel>
      <div className="mt-6 border-t border-[var(--homepage-panel-text-strong)]/20 pt-2">
        <ServerListContent emptyMessage="Nenhuma notícia publicada ainda." list={list} onReload={reload}>
          {(newsItems) => newsItems.map((newsItem) => <NewsListArticle key={newsItem.id} newsItem={newsItem} />)}
        </ServerListContent>

        {isOutdated ? (
          <div className="pt-4">
            <ServerFailure message="Não foi possível atualizar as notícias." onReload={refresh} />
          </div>
        ) : hasMore ? (
          <div className="flex justify-center pt-4">
            <Button
              className="rounded-full px-6 py-3 text-sm font-black"
              disabled={isLoadingMore}
              onClick={showMore}
              variant="secondary"
            >
              {isLoadingMore ? "Carregando..." : "Ver notícias mais antigas"}
            </Button>
          </div>
        ) : null}
      </div>
    </NewsPanel>
  );
}

function NewsListArticle({ newsItem }: Readonly<{ newsItem: NewsListItem }>) {
  const { category, coverImageUrl, href, publishedDateText, text, title } = newsItem;

  return (
    <article className="border-b border-[var(--homepage-panel-text-strong)]/16 py-6 last:border-b-0 last:pb-2">
      <div
        className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
        style={{ fontFamily: "var(--font-brazuca)" }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-black uppercase tracking-[0.18em] text-[var(--homepage-highlight-label)]">
            {category}
          </span>
        </div>

        <p className="text-xs font-black uppercase tracking-[0.18em] text-[var(--homepage-panel-text-muted)]">
          {publishedDateText}
        </p>
      </div>

      <div className="mt-4 flex flex-col gap-4 sm:flex-row">
        <NewsCover className="h-44 w-full shrink-0 sm:h-28 sm:w-44" imageUrl={coverImageUrl} />

        <div className="min-w-0 flex-1">
          <h2 className="text-2xl leading-tight font-bold wrap-anywhere text-[var(--homepage-panel-text-strong)]">
            {href ? (
              <Link className="hover:underline" href={href}>
                {title}
              </Link>
            ) : (
              title
            )}
          </h2>

          {text ? (
            <p className="mt-3 max-w-none leading-8 wrap-anywhere text-[var(--homepage-panel-text)]">{text}</p>
          ) : null}
        </div>
      </div>
    </article>
  );
}
