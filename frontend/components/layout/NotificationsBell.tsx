"use client";

import { Bell } from "lucide-react";
import { useRouter } from "next/navigation";

import { useUnreadNotificationsCount } from "@/components/messages/useUnreadCounts";
import { Button } from "@/components/ui/Button";
import { UnreadBadge } from "@/components/ui/UnreadBadge";
import { SERVER_URL } from "@/lib/server-url";
import { useMessageSettingsStore } from "@/stores/messageSettingsStore";

/** Opens the notifications in the messages screen. The mock data has no notifications of its own. */
export function NotificationsBell() {
  const router = useRouter();
  const setPageCategory = useMessageSettingsStore((state) => state.setPageCategory);
  const unreadCount = useUnreadNotificationsCount();

  if (!SERVER_URL) {
    return null;
  }

  function handleClick() {
    setPageCategory("system");
    router.push("/mensagens", { scroll: false });
  }

  return (
    <Button
      aria-label={unreadCount > 0 ? `Avisos, ${unreadCount} não lidos` : "Avisos"}
      className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/40 bg-black/20 text-white hover:brightness-110"
      onClick={handleClick}
    >
      <Bell className="h-5 w-5" strokeWidth={2.5} />
      <UnreadBadge className="absolute -right-1.5 -top-1" count={unreadCount} />
    </Button>
  );
}
