"use client";

import { useEffect, useRef, useState } from "react";

import { LoginPanel } from "@/components/session/LoginPanel";
import { signIn } from "@/lib/auth-client";
import {
  getReturnFailureText,
  getStartFailureText,
  readGoogleLoginUrl,
  removeLoginFailure,
} from "@/lib/google-login";

/** Only rendered in the browser, after the session was loaded. */
export function LoginPrompt() {
  const [failureText, setFailureText] = useState(() => getReturnFailureText(window.location.href));
  const [isOpeningGoogle, setIsOpeningGoogle] = useState(false);
  // The state changes only in the next render, too late for the second click of a double click.
  const isOpeningGoogleRef = useRef(false);

  function setOpeningGoogle(isOpening: boolean) {
    isOpeningGoogleRef.current = isOpening;
    setIsOpeningGoogle(isOpening);
  }

  // The failure is already on the screen: it must not come back when the page is loaded again.
  useEffect(() => {
    const currentUrl = window.location.href;

    if (getReturnFailureText(currentUrl)) {
      window.history.replaceState(null, "", removeLoginFailure(currentUrl));
    }
  }, []);

  // "Back" in the Google page can show this page as it was left, with the button still waiting.
  useEffect(() => {
    function handlePageShow({ persisted }: PageTransitionEvent) {
      if (persisted) {
        setOpeningGoogle(false);
      }
    }

    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, []);

  async function handleLogin() {
    if (isOpeningGoogleRef.current) {
      return;
    }

    setFailureText(null);
    setOpeningGoogle(true);

    // Google comes back to the screen that the user wanted. A login that fails comes back to `/entrar`.
    const { failureStatus, googleUrl } = await signIn
      .social({ callbackURL: removeLoginFailure(window.location.href), provider: "google" })
      .then(
        ({ data, error }) => ({ failureStatus: error?.status ?? 200, googleUrl: readGoogleLoginUrl(data) }),
        () => ({ failureStatus: null, googleUrl: null }),
      );

    if (googleUrl) {
      // The button stays disabled until the browser leaves this page.
      window.location.assign(googleUrl);
      return;
    }

    setFailureText(getStartFailureText(failureStatus));
    setOpeningGoogle(false);
  }

  return <LoginPanel failureText={failureText} isOpeningGoogle={isOpeningGoogle} onLogin={handleLogin} />;
}
