import assert from "node:assert/strict";
import { test } from "node:test";

import {
  getLoginReturnUrls,
  getReturnFailureText,
  getStartFailureText,
  readGoogleLoginUrl,
  removeLoginFailure,
} from "./google-login.ts";

test("the login comes back to the screen that the user wanted", () => {
  assert.deepEqual(getLoginReturnUrls("http://app.test/noticias?pagina=2#painel"), {
    callbackURL: "http://app.test/noticias?pagina=2#painel",
    errorCallbackURL: "http://app.test/noticias?pagina=2",
  });
});

test("the failure of the previous login does not stay in the address", () => {
  const failedUrl = "http://app.test/perfil?error=access_denied&aba=1&error_description=The+user+denied";

  assert.equal(removeLoginFailure(failedUrl), "http://app.test/perfil?aba=1");
  assert.deepEqual(getLoginReturnUrls(failedUrl), {
    callbackURL: "http://app.test/perfil?aba=1",
    errorCallbackURL: "http://app.test/perfil?aba=1",
  });
});

test("explains the failures in Portuguese and never shows the text of the server", () => {
  assert.equal(getReturnFailureText("http://app.test/perfil"), null);
  assert.match(getReturnFailureText("http://app.test/?error=access_denied") ?? "", /cancelada/);
  assert.match(getReturnFailureText("http://app.test/?error=account_not_linked") ?? "", /Já existe uma conta/);
  assert.match(getReturnFailureText("http://app.test/?error=email_not_found") ?? "", /não informou um e-mail/);

  for (const errorCode of ["unable_to_create_user", "constructor", "<b>x</b>", ""]) {
    assert.equal(
      getReturnFailureText(`http://app.test/?error=${encodeURIComponent(errorCode)}`),
      "Não foi possível entrar agora. Tente novamente.",
    );
  }
});

test("tells no response and too many attempts from the other refusals", () => {
  assert.match(getStartFailureText(null), /falar com o servidor/);
  assert.match(getStartFailureText(429), /Muitas tentativas/);
  assert.equal(getStartFailureText(403), getStartFailureText(500));
});

test("only opens an http(s) address", () => {
  const googleUrl = "https://accounts.google.com/o/oauth2/auth?state=1";

  assert.equal(readGoogleLoginUrl({ redirect: false, url: googleUrl }), googleUrl);

  for (const responseBody of [null, "<html>", {}, { url: null }, { url: "/perfil" }, { url: "javascript:alert(1)" }]) {
    assert.equal(readGoogleLoginUrl(responseBody), null);
  }
});
