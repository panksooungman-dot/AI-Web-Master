import { WeeklySchedule } from "@/components/admin/WeeklySchedule";
import { requireAdminPage } from "@/lib/contract/server/page-auth";

export const metadata = { title: "주간 근무표" };

export default async function WeeklySchedulePage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  return <WeeklySchedule initialWeek={sp.week} />;
}
