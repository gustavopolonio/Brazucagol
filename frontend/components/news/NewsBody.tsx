import { Newspaper } from "lucide-react";
import Link from "next/link";
import type { ComponentProps } from "react";
import Markdown from "react-markdown";

import { NewsBodyErrorBoundary } from "@/components/news/NewsBodyErrorBoundary";
import { canRenderMarkdown, createNewsMarkdownOptions } from "@/components/news/news-markdown";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { cn } from "@/lib/cn";

const newsMarkdownOptions = createNewsMarkdownOptions(Link);
const components = { ...newsMarkdownOptions.components, img: NewsBodyImage };

/** The markdown text of a post, or the text as it was written when it cannot be rendered. */
export function NewsBody({ body }: Readonly<{ body: string }>) {
  const plainText = <p className="whitespace-pre-wrap">{body}</p>;

  return (
    <div
      className={cn(
        "mt-6 space-y-6 leading-8 wrap-anywhere text-[var(--homepage-panel-text)]",
        "[&_:is(h3,h4,h5,h6)]:leading-tight [&_:is(h3,h4,h5,h6)]:font-bold",
        "[&_:is(h3,h4,h5,h6)]:text-[var(--homepage-panel-text-strong)]",
        "[&_h3]:text-2xl [&_h4]:text-xl [&_h5]:text-lg",
        "[&_a]:font-bold [&_a]:text-[var(--homepage-highlight-label)] [&_a]:underline",
        "[&_:is(ol,ul)]:space-y-2 [&_:is(ol,ul)]:pl-6 [&_ol]:list-decimal [&_ul]:list-disc",
        "[&_blockquote]:space-y-4 [&_blockquote]:border-l-4 [&_blockquote]:pl-4 [&_blockquote]:italic",
        "[&_blockquote]:border-[var(--homepage-panel-text-strong)]/20",
        "[&_code]:rounded [&_code]:bg-[var(--homepage-panel-text-strong)]/10 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-sm",
        "[&_pre]:whitespace-pre-wrap [&_hr]:border-[var(--homepage-panel-text-strong)]/20",
      )}
    >
      {canRenderMarkdown(body) ? (
        <NewsBodyErrorBoundary fallback={plainText}>
          <Markdown {...newsMarkdownOptions} components={components}>
            {body}
          </Markdown>
        </NewsBodyErrorBoundary>
      ) : (
        plainText
      )}
    </div>
  );
}

/** Its description when the address was refused, or when the image does not load. */
function NewsBodyImage({ alt = "", src }: ComponentProps<"img">) {
  if (typeof src !== "string" || !src) {
    return alt;
  }

  // A `span`, because markdown puts the images inside a paragraph.
  return (
    <span className="flex h-56 w-full items-center justify-center md:h-80">
      <RemoteImage
        alt={alt}
        fallback={
          <span className="flex flex-col items-center gap-2 text-center text-sm text-[var(--homepage-panel-text-muted)]">
            <Newspaper className="h-10 w-10" />
            {alt}
          </span>
        }
        imageUrl={src}
        key={src}
      />
    </span>
  );
}
