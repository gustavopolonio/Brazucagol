"use client";

import Link from "next/link";

import { AdminLayout } from "@/components/admin/AdminLayout";
import { PaymentReviews } from "@/components/admin/payments/PaymentReviews";

export function AdminPaymentsPage() {
  return (
    <AdminLayout>
      <Link className="text-sm font-black text-[var(--homepage-highlight-label)] underline" href="/admin">
        Voltar para a administração
      </Link>
      <PaymentReviews />
    </AdminLayout>
  );
}
