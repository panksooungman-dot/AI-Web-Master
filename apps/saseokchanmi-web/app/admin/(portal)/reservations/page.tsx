import { ReservationsAdmin } from "@/components/admin/ReservationsAdmin";
import { requireAdminPage } from "@/lib/contract/server/page-auth";

export const metadata = { title: "예약" };

export default async function ReservationsPage() {
  await requireAdminPage();
  return <ReservationsAdmin />;
}
