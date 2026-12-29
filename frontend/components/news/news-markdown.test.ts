import assert from "node:assert/strict";
import { test } from "node:test";

import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";

import { canRenderMarkdown, createNewsMarkdownOptions } from "./news-markdown.ts";

/** In the place of the link of Next.js. */
function InAppLink({ children, href }: Readonly<{ children?: ReactNode; href: string }>) {
  return createElement("a", { "data-in-app": true, href }, children);
}

function renderBody(body: string): string {
  return renderToStaticMarkup(createElement(Markdown, createNewsMarkdownOptions(InAppLink), body)).replaceAll("\n", "");
}

test("paragraphs and line breaks", () => {
  assert.equal(renderBody("Linha 1\nLinha 2\r\nLinha 3\n\nOutro"), "<p>Linha 1<br/>Linha 2<br/>Linha 3</p><p>Outro</p>");
});

test("the headings stay below the title of the post", () => {
  assert.equal(
    renderBody("# 1\n## 2\n### 3\n#### 4\n##### 5\n###### 6"),
    "<h3>1</h3><h4>2</h4><h5>3</h5><h6>4</h6><h6>5</h6><h6>6</h6>",
  );
});

test("bold, italics and inline code", () => {
  assert.equal(
    renderBody("**negrito** *itálico* `<b>código</b>`"),
    "<p><strong>negrito</strong> <em>itálico</em> <code>&lt;b&gt;código&lt;/b&gt;</code></p>",
  );
});

test("lists and blockquote", () => {
  assert.equal(renderBody("- um\n- dois"), "<ul><li>um</li><li>dois</li></ul>");
  assert.equal(renderBody("3. três\n4. quatro"), "<ol start=\"3\"><li>três</li><li>quatro</li></ol>");
  assert.equal(renderBody("> citação"), "<blockquote><p>citação</p></blockquote>");
});

test("http(s) links open in another tab, without access to this one", () => {
  for (const address of ["https://example.test/a?b=1", "http://example.test/a"]) {
    assert.equal(
      renderBody(`[texto](${address} "título")`),
      `<p><a href="${address}" rel="noopener noreferrer" target="_blank">texto</a></p>`,
    );
  }
});

test("a link to a screen of the game opens in the same tab", () => {
  for (const address of [
    "/",
    "/mercado",
    "/mercado/",
    "/trocar-time",
    "/noticias/11111111-1111-4111-8111-111111111111#gazeta",
    "/mercado?a=1#b",
    "/mercado?nome=Jo%C3%A3o",
  ]) {
    assert.equal(renderBody(`[texto](${address} "título")`), `<p><a data-in-app="true" href="${address}">texto</a></p>`);
  }

  // The spaces around the address are not part of it.
  assert.equal(renderBody("[texto](\t/mercado )"), "<p><a data-in-app=\"true\" href=\"/mercado\">texto</a></p>");
});

test("an address without the marks of a link is only text", () => {
  for (const address of ["https://example.test/a", "www.example.test", "/mercado"]) {
    assert.equal(renderBody(`Veja ${address}`), `<p>Veja ${address}</p>`);
  }

  assert.equal(renderBody("[texto](/ /example.test)"), "<p>[texto](/ /example.test)</p>");
});

test("a link to any other address is only its text", () => {
  for (const address of [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "javascript&#58;alert(1)",
    "java&#10;script:alert(1)",
    "&#1;javascript:alert(1)",
    "<  javascript:alert(1)>",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:alert(1)",
    "file:///etc/passwd",
    "mailto:admin@example.test",
    "#gazeta",
    "?a=1",
    "mercado",
    "./mercado",
    "../mercado",
    // Addresses that look like the ones of the game.
    "//example.test",
    "///example.test",
    "&#47;/example.test",
    "&#x2F;&sol;example.test",
    "/\\\\example.test",
    "/&#92;example.test",
    "\\\\\\\\example.test",
    "/%5Cexample.test",
    "/%2Fexample.test",
    "/%2F%2Fexample.test",
    "%2F%2Fexample.test",
    "%2Fmercado",
    "/mercado//example.test",
    "/.//example.test",
    "/../mercado",
    "/%2e%2e//example.test",
    "</ /example.test>",
    "</mercado >",
    "/&#9;/example.test",
    "/&#10;/example.test",
    "/&#13;/example.test",
    "/&Tab;/example.test",
    "/&NewLine;/example.test",
    "&#9;/mercado",
    "&#1;/mercado",
    "/&#0;/example.test",
    "/%09/example.test",
    "/%0A/example.test",
    "/&#8203;/example.test",
    "/mercado&#10;",
    "/&#xFF0F;example.test",
    "/@example.test",
    "/javascript:alert(1)",
    "/mercado?next=//example.test",
  ]) {
    assert.equal(renderBody(`[texto](${address})`), "<p>texto</p>", address);
    assert.equal(renderBody(`[texto][1]\n\n[1]: ${address}`), "<p>texto</p>", address);
  }

  assert.equal(renderBody("<javascript:alert(1)>"), "<p>javascript:alert(1)</p>");
});

test("an address cannot add attributes to a link", () => {
  assert.equal(
    renderBody("[texto](https://example.test/\"onmouseover=\"alert(1))"),
    "<p><a href=\"https://example.test/%22onmouseover=%22alert(1)\" rel=\"noopener noreferrer\" target=\"_blank\">texto</a></p>",
  );
  assert.equal(
    renderBody("[texto](/mercado?a=\"onmouseover=\"<script>)"),
    "<p><a data-in-app=\"true\" href=\"/mercado?a=%22onmouseover=%22%3Cscript%3E\">texto</a></p>",
  );
});

test("only http(s) images have an address", () => {
  // React also adds a `<link rel="preload">` before it.
  assert.ok(
    renderBody("![Escudo](https://images.test/crest.png)").endsWith(
      "<p><img src=\"https://images.test/crest.png\" alt=\"Escudo\"/></p>",
    ),
  );

  for (const address of ["javascript:alert(1)", "data:image/svg+xml,<svg/onload=alert(1)>", "/crest.png", "//images.test/crest.png"]) {
    assert.equal(renderBody(`![Escudo](${address})`), "<p><img alt=\"Escudo\"/></p>", address);
  }
});

test("HTML is shown as text", () => {
  assert.equal(renderBody("<script>alert(1)</script>"), "&lt;script&gt;alert(1)&lt;/script&gt;");
  assert.equal(renderBody("a <img src=x onerror=alert(1)> b"), "<p>a &lt;img src=x onerror=alert(1)&gt; b</p>");
  assert.equal(
    renderBody("<a href=\"javascript:alert(1)\">**x**</a>"),
    "<p>&lt;a href=&quot;javascript:alert(1)&quot;&gt;<strong>x</strong>&lt;/a&gt;</p>",
  );

  for (const html of [
    "<iframe src=\"https://example.test\"></iframe>",
    "<svg/onload=alert(1)>",
    "<style>*{display:none}</style>",
    "<!-- comentário -->",
    "&lt;script&gt;alert(1)&lt;/script&gt;",
    "<b onclick=alert(1)>texto</b>",
    "- <details open ontoggle=alert(1)>",
  ]) {
    assert.doesNotMatch(renderBody(html), /<(?!\/?(?:p|ul|li)>)/, html);
  }
});

test("a body with too much nesting is not markdown", () => {
  for (const body of [
    `${">".repeat(1566)} x`,
    "1. ".repeat(782),
    "> - ".repeat(523),
    `${"- ".repeat(1000)}x`,
    "- ".repeat(9999),
    `${"* ".repeat(21)}x`,
    `${"+\t".repeat(21)}x`,
    `${"1) ".repeat(14)}x`,
    `${" > ".repeat(14)}x`,
    `${"\t".repeat(41)}- x`,
    `Texto normal\n\n${">".repeat(41)} x\n\nTexto normal`,
    `Texto normal\r${">".repeat(41)} x`,
  ]) {
    assert.equal(canRenderMarkdown(body), false, body.slice(0, 40));
  }
});

test("a body with too many marks is not markdown", () => {
  for (const body of [
    `${"*".repeat(9990)}a${"*".repeat(9990)}`,
    "**a ".repeat(2500) + " a**".repeat(2500),
    "*a ".repeat(3000) + "b* ".repeat(3000),
    "_a ".repeat(3000) + "b* ".repeat(3000),
    "![".repeat(2500) + "a" + "](b)".repeat(2500),
    "[".repeat(3000) + "]".repeat(3000),
    "\\``".repeat(5000),
    "aa=<!--".repeat(2500),
    "a\n=\n".repeat(5000),
    "a\r".repeat(5000),
    `${"- ".repeat(20)}x\n`.repeat(400),
    `${"1. ".repeat(10)}x\n`.repeat(400),
  ]) {
    assert.equal(canRenderMarkdown(body), false, body.slice(0, 40));
  }
});

test("a long post is markdown", () => {
  const section = [
    "## Rodada 1",
    "Texto com **negrito**, *itálico*, `código` e [um link](/mercado).".repeat(5),
    "- Um\n  - Dois\n    - Três\n\n      > Citação",
    "1. **Clube** - 10 gols\n2. **Clube** - 9 gols",
    "--------------------------------------------------",
    "![Escudo](https://images.test/crest.png)",
  ].join("\r\n\r\n");

  assert.equal(canRenderMarkdown(""), true);
  assert.equal(canRenderMarkdown(`${section}\n\n`.repeat(12)), true);
  assert.equal(canRenderMarkdown("palavra ".repeat(2500)), true);
});

test("the heaviest bodies that are markdown can be rendered", () => {
  for (const body of [
    `${">".repeat(40)}x`,
    `${"- ".repeat(20)}x\n`.repeat(47),
    `${"*".repeat(500)}a${"*".repeat(500)}`,
    "![".repeat(500) + "a" + "](https://images.test/crest.png)".repeat(500),
    "a\n=\n".repeat(500),
  ]) {
    assert.equal(canRenderMarkdown(body), true, body.slice(0, 40));
    assert.notEqual(renderBody(body), "");
  }
});
