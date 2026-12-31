import { AdminShareClaimsPage } from "@/components/admin/share-claims/AdminShareClaimsPage";
import { AdminGuard } from "@/components/session/AdminGuard";

export default function CompartilhamentosPage() {
  return (
    <AdminGuard>
      <AdminShareClaimsPage />
    </AdminGuard>
  );
}
