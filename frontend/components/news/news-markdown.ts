import { createElement, type ComponentProps } from "react";
import type { Options } from "react-markdown";
import remarkBreaks from "remark-breaks";

import { getImageUrl } from "../../lib/image-url.ts";

/** Only the text when the address was refused. */
function NewsLink({ children, href }: ComponentProps<"a">) {
  return href ? createElement("a", { href, rel: "noopener noreferrer", target: "_blank" }, children) : children;
}

/**
 * How the body of a post becomes elements. `react-markdown` shows the HTML of the body as text: never add
 * `rehype-raw` here, because it would turn that text into real elements.
 */
export const NEWS_MARKDOWN_OPTIONS = {
  components: {
    a: NewsLink,
    // The title of the post is an `h2`.
    h1: "h3",
    h2: "h4",
    h3: "h5",
    h4: "h6",
    h5: "h6",
  },
  remarkPlugins: [remarkBreaks],
  /** Links and images have the same rule: only absolute http(s) addresses. */
  urlTransform: getImageUrl,
} satisfies Options;
