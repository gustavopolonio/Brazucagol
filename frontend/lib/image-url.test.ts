import assert from "node:assert/strict";
import { test } from "node:test";

import { getImageUrl } from "./image-url.ts";

test("accepts only absolute http(s) addresses", () => {
  assert.equal(getImageUrl("https://images.test/crest.png"), "https://images.test/crest.png");
  assert.equal(getImageUrl("http://images.test/crest.png"), "http://images.test/crest.png");

  for (const value of [null, "", "level-1", "/crest.png", "//images.test/crest.png", "javascript:alert(1)", "data:image/png;base64,AA"]) {
    assert.equal(getImageUrl(value), undefined);
  }
});
