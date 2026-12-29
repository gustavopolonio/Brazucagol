"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { NewsCover } from "@/components/news/NewsCover";
import { NewsPanel } from "@/components/news/NewsPanel";
import { NEWS_PANEL_ID, type NewsArticle } from "@/components/news/news-view";
import { useNewsArticle } from "@/components/news/useNewsArticle";
import { ServerListContent } from "@/components/ui/ServerListContent";

export function NewsArticlePage({ newsId }: Readonly<{ newsId: string }>) {
  const { list, reload } = useNewsArticle(newsId);

  return (
    <NewsPanel>
      <div className="mt-6 border-t border-[var(--homepage-panel-text-strong)]/20 pt-6">
        <Link
          className="mb-6 inline-flex items-center gap-2 text-sm font-black text-[var(--homepage-highlight-label)] hover:underline"
          href={`/noticias#${NEWS_PANEL_ID}`}
          style={{ fontFamily: "var(--font-brazuca)" }}
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={3} />
          Todas as notícias
        </Link>

        <ServerListContent emptyMessage="Notícia não encontrada." list={list} onReload={reload}>
          {([newsArticle]) => <NewsArticleContent newsArticle={newsArticle} />}
        </ServerListContent>
      </div>
    </NewsPanel>
  );
}

export function NewsArticleContent({ newsArticle }: Readonly<{ newsArticle: NewsArticle }>) {
  const { body, coverImageUrl, publishedDateText, title } = newsArticle;

  return (
    <article>
      <p
        className="text-xs font-black uppercase tracking-[0.18em] text-[var(--homepage-panel-text-muted)]"
        style={{ fontFamily: "var(--font-brazuca)" }}
      >
        {publishedDateText}
      </p>

      <h2 className="mt-4 text-3xl leading-tight font-bold wrap-anywhere text-[var(--homepage-panel-text-strong)]">
        {title}
      </h2>

      <NewsCover className="mt-6 h-56 w-full md:h-80" imageUrl={coverImageUrl} />

      {/* Written by an admin: always text, never HTML. */}
      <p className="mt-6 leading-8 whitespace-pre-wrap wrap-anywhere text-[var(--homepage-panel-text)]">{body}</p>
    </article>
  );
}
