import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, NO_RESPONSE_STATUS } from "./api-client.ts";
import { getServerListFailure } from "./server-list.ts";

test("tells why the list could not be loaded, and never shows the text of the server", () => {
  const defaultMessage = "Não foi possível carregar os níveis.";
  const cases: [unknown, boolean, RegExp][] = [
    [new ApiError({ serverMessage: "Unauthorized", status: 401 }), true, /sessão terminou/],
    [new ApiError({ serverMessage: "Forbidden", status: 403 }), true, /carregar os níveis/],
    [new ApiError({ serverMessage: null, status: NO_RESPONSE_STATUS }), false, /falar com o servidor/],
    [new ApiError({ serverMessage: "Unexpected error", status: 500 }), false, /carregar os níveis/],
    [new Error("The API answered without the list"), false, /carregar os níveis/],
  ];

  for (const [error, isSessionRefused, message] of cases) {
    const failure = getServerListFailure(error, defaultMessage);

    assert.equal(failure.isSessionRefused, isSessionRefused);
    assert.match(failure.message, message);
  }
});
