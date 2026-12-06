import { requireAdminPage } from "@/lib/contract/server/page-auth";
import { AdminToday } from "@/components/admin/AdminToday";

export const metadata = { title: "홈" };

export default async function AdminHomePage() {
  await requireAdminPage();
  return <AdminToday />;
}
