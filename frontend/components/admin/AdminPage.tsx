"use client";

import Link from "next/link";

import { AdminLayout } from "@/components/admin/AdminLayout";
import { ChatModeration } from "@/components/admin/chat/ChatModeration";
import { AdminNews } from "@/components/admin/news/AdminNews";
import { AdminSeasons } from "@/components/admin/seasons/AdminSeasons";

export function AdminPage() {
  return (
    <AdminLayout>
      <nav aria-label="Outras telas da administração">
        <Link
          className="text-sm font-black text-[var(--homepage-highlight-label)] underline"
          href="/admin/pagamentos"
        >
          Pagamentos em análise
        </Link>
      </nav>
      {/* One next to the other instead of tabs, so that a post that is being written is never lost. */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        <div className="grid min-w-0 gap-5">
          <AdminNews />
          <AdminSeasons />
        </div>
        <ChatModeration />
      </div>
    </AdminLayout>
  );
}
