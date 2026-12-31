"use client";

import Link from "next/link";

import { AdminLayout } from "@/components/admin/AdminLayout";
import { ShareClaims } from "@/components/admin/share-claims/ShareClaims";

export function AdminShareClaimsPage() {
  return (
    <AdminLayout>
      <Link className="text-sm font-black text-[var(--homepage-highlight-label)] underline" href="/admin">
        Voltar para a administração
      </Link>
      <ShareClaims />
    </AdminLayout>
  );
}
