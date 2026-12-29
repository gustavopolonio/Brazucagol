"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { CreatePlayerScreen } from "@/components/create-player/CreatePlayerScreen";
import { SessionGuard } from "@/components/session/SessionGuard";
import { SERVER_URL } from "@/lib/server-url";

/** With a server, `SessionGuard` shows the screen to who needs it, and only a user with a player gets here. */
function HomeRedirect() {
  const router = useRouter();

  useEffect(() => router.replace("/"), [router]);

  return null;
}

/** The address of the screen. With mock data nobody is asked to create a player, so it only opens from here. */
export function CreatePlayerPage() {
  return <SessionGuard>{SERVER_URL ? <HomeRedirect /> : <CreatePlayerScreen />}</SessionGuard>;
}
