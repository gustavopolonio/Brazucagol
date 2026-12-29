import { createElement, type ComponentProps, type ElementType } from "react";
import type { Options } from "react-markdown";
import remarkBreaks from "remark-breaks";

import { getImageUrl } from "../../lib/image-url.ts";

/**
 * A screen of the game, such as `/mercado?a=1#b`. The path has only letters, digits, `-`, `_` and single slashes:
 * without dots, backslashes, spaces or `%`, it cannot become the address of another site.
 */
const IN_APP_ADDRESS_PATTERN = /^\/(?:[\w-]+\/)*[\w-]*(?:\?[\w.~%&=+,:-]*)?(?:#[\w.~%&=+,:-]*)?$/;

/** The address of a link or of an image, or `undefined` when it is refused. */
function getNewsAddress(address: string, attributeName: string): string | undefined {
  return attributeName === "href" && IN_APP_ADDRESS_PATTERN.test(address) ? address : getImageUrl(address);
}

/**
 * How the body of a post becomes elements. `react-markdown` shows the HTML of the body as text: never add
 * `rehype-raw` here, because it would turn that text into real elements.
 *
 * `InAppLink` is the link of Next.js, which the tests cannot import.
 */
export function createNewsMarkdownOptions(InAppLink: ElementType<{ href: string }>) {
  /** Only the text when the address was refused. */
  function NewsLink({ children, href }: ComponentProps<"a">) {
    if (!href) {
      return children;
    }

    return href.startsWith("/")
      ? createElement(InAppLink, { href }, children)
      : createElement("a", { href, rel: "noopener noreferrer", target: "_blank" }, children);
  }

  return {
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
    urlTransform: getNewsAddress,
  } satisfies Options;
}
