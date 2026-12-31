import { AdminPaymentsPage } from "@/components/admin/payments/AdminPaymentsPage";
import { AdminGuard } from "@/components/session/AdminGuard";

export default function PagamentosPage() {
  return (
    <AdminGuard>
      <AdminPaymentsPage />
    </AdminGuard>
  );
}
