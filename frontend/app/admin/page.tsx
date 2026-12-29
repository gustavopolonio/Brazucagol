import { AdminPage } from "@/components/admin/AdminPage";
import { AdminGuard } from "@/components/session/AdminGuard";

export default function AdministracaoPage() {
  return (
    <AdminGuard>
      <AdminPage />
    </AdminGuard>
  );
}
