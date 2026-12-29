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

/** Invisible characters at the start of the body. The parser ignores the first one of them, U+FEFF. */
const INVISIBLE_START_PATTERN = /^[\u200B-\u200D\u2060\uFEFF]+/;

/** The spaces and the marks of quotes and lists before the text of a line. Each level of nesting needs one of them. */
const LINE_START_PATTERN = /^(?:[ \t>]|[*+-](?=[ \t])|\d{1,9}[.)](?=[ \t]))+/gm;
const MAX_LINE_START_COLUMNS = 40;

/** Each one can start a quote or a list, which cost more than their text. */
const CONTAINER_MARK_PATTERN = /[>*+-]|\d[.)]/g;
const MAX_CONTAINER_MARKS = 2000;

/** The lines that turn the text above them into a heading. */
const UNDERLINE_PATTERN = /^[ \t>]*(?:=+|-+)[ \t]*$/gm;
const MAX_UNDERLINES = 500;

/** The parser compares each one with the ones before it, even when they are all closed. */
const EMPHASIS_PATTERN = /[*_]+/g;
const MAX_EMPHASIS = 4500;

/** What the parser takes as the letter of a word: anything but spaces, punctuation and symbols. */
const WORD = String.raw`[^\s\p{P}\p{S}]`;
/** Any text without a mark that could change what the text around it means. */
const PLAIN = "[^*_`[<\\\\]";

/**
 * The marks that are cheap at any amount, because they have no effect or are closed, and what replaces them: a dot or a
 * letter, the same that the parser sees there. A mark that does not fit here is a loose one.
 */
const CHEAP_MARKS: [pattern: RegExp, replacement: string][] = [
  // "\*"
  [/\\[\\*_[\]]/g, "."],
  // "5 * 3"
  [/(?<!\S)[*_]+(?!\S)/g, "."],
  // "joao_silva"
  [new RegExp(`(?<=${WORD})_+(?=${WORD})`, "gu"), "x"],
  // "<3"
  [/<(?![a-z/!?])/gi, "."],
  // "<https://example.com>"
  [/<https?:[^\s*_`[<\\>]*>/g, "."],
  // "`code`"
  [/(?<![`\\])(`+)[^*_`[<\\\n]+\1(?!`)/g, "."],
  // "[VIP]", "[text](/mercado)" and "![text](https://example.com/a.png "title")"
  [/!?\[[^*_`[<\\\]\n]*\](?:\([^*_`[<\\()\s]*(?: "[^*_`[<\\()"\n]*")?\)|(?!\())/g, "."],
  // "_text_"
  [new RegExp(`(?<!${WORD}|[_\\\\])(_{1,3})(?![\\s_])${PLAIN}*(?<!\\s)\\1(?!${WORD}|_)`, "gu"), "."],
  // "**text**", also between words, such as "**Bahia**2x1**Vasco**"
  [
    new RegExp(
      `(?<![*\\\\])(?:(?<=${WORD})(\\*{1,3})(?=${WORD})|(?<!${WORD})(\\*{1,3})(?![\\s*]))${PLAIN}*` +
        `(?:(?<=${WORD})\\1\\2|(?<!${WORD}|\\s)\\1\\2(?!${WORD}))(?!\\*)`,
      "gu",
    ),
    ".",
  ],
];
/** Bold inside italics inside a link, for example. */
const MAX_CHEAP_NESTING = 3;

/** The asterisk of "João*" or of "5*3", for example. The parser looks for its start in all the text before it. */
const LOOSE_END_PATTERN = new RegExp(`(?<=[^\\s*_])[*_]{1,3}(?!\\S)|(?<=${WORD})[*_]{1,3}(?=[^\\s*_])`, "gu");
const MAX_LOOSE_ENDS = 1000;

/** What was opened and not closed, or has many levels. The parser reads the rest of the text again for each one. */
const LOOSE_START_PATTERN = /[*_`[<]/g;
const MAX_LOOSE_STARTS = 60;

function countMatches(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

/**
 * Whether the body is safe to give to `react-markdown`. Some hundreds of levels of nesting overflow the stack, and
 * thousands of marks that are not closed stop the page for many seconds: these bodies are shown as plain text. The
 * common marks are cheap, so a post with only results, standings or scorers is markdown up to the 20,000 characters of
 * the API. The limits keep the worst body near half a second, instead of some milliseconds.
 */
export function canRenderMarkdown(body: string): boolean {
  // The parser reads an emoji of two code units as two letters.
  const text = body.replace(INVISIBLE_START_PATTERN, "").replace(/[\u{10000}-\u{10FFFF}]/gu, "x");
  const lineStarts = text.match(LINE_START_PATTERN) ?? [];

  if (
    lineStarts.some((lineStart) => lineStart.replaceAll("\t", "    ").length > MAX_LINE_START_COLUMNS) ||
    countMatches(lineStarts.join("\n"), CONTAINER_MARK_PATTERN) > MAX_CONTAINER_MARKS ||
    countMatches(text, UNDERLINE_PATTERN) > MAX_UNDERLINES ||
    countMatches(text, EMPHASIS_PATTERN) > MAX_EMPHASIS
  ) {
    return false;
  }

  let costlyText = text;

  for (let level = 0; level < MAX_CHEAP_NESTING; level += 1) {
    for (const [pattern, replacement] of CHEAP_MARKS) {
      costlyText = costlyText.replace(pattern, replacement);
    }
  }

  return (
    countMatches(costlyText, LOOSE_END_PATTERN) <= MAX_LOOSE_ENDS &&
    countMatches(costlyText.replace(LOOSE_END_PATTERN, ""), LOOSE_START_PATTERN) <= MAX_LOOSE_STARTS
  );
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
