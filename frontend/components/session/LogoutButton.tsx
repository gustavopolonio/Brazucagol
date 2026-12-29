"use client";

import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { logOut } from "@/lib/log-out";
import { SERVER_URL } from "@/lib/server-url";

export function LogoutButton({ label }: Readonly<{ label: string }>) {
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  async function handleLogout() {
    setHasFailed(false);
    setIsLoggingOut(true);
    setHasFailed(!(await logOut()));
    setIsLoggingOut(false);
  }

  return (
    <span className="inline-flex items-center gap-2">
      {hasFailed ? (
        <span className="text-[12px] font-bold" role="alert">
          Não foi possível sair.
        </span>
      ) : null}
      <Button
        className="text-[13px] font-black tracking-[0.06em]"
        disabled={isLoggingOut}
        // There is no session to end with mock data.
        onClick={SERVER_URL ? handleLogout : undefined}
        radius="sm"
        size="compact"
        variant="destructive"
      >
        {label}
      </Button>
    </span>
  );
}
