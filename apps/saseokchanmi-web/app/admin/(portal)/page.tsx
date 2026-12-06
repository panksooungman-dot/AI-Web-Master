import { requireAdminPage } from "@/lib/contract/server/page-auth";
import { AdminToday } from "@/components/admin/AdminToday";
import { ContractList } from "@/components/admin/ContractList";

export default async function AdminHomePage() {
  await requireAdminPage();
  return (
    <>
      <AdminToday />
      <ContractList />
    </>
  );
}
