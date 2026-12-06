import { requireAdminPage } from "@/lib/contract/server/page-auth";
import { ContractList } from "@/components/admin/ContractList";

export const metadata = { title: "직원 계약" };

export default async function ContractsPage() {
  await requireAdminPage();
  return <ContractList />;
}
