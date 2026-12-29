"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { LoginPanel } from "@/components/session/LoginPanel";
import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { SessionGuard } from "@/components/session/SessionGuard";

function HomeRedirect() {
  const router = useRouter();

  useEffect(() => router.replace("/"), [router]);

  return null;
}

/** `/entrar`. The other screens ask for the login too, in their own address, to come back to them. */
export function LoginPage() {
  const { status } = usePlayerSession();

  if (status === "mock") {
    // There is no login with mock data.
    return <LoginPanel />;
  }

  return (
    <SessionGuard>
      <HomeRedirect />
    </SessionGuard>
  );
}
