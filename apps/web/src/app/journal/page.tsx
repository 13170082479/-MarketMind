import { AppShell } from "@/components/app-shell";
import { JournalWorkbench } from "@/components/journal-workbench";
import { fetchBacktest, fetchBacktests, fetchDashboardSummary, fetchJournalEntries, fetchStrategies } from "@/lib/api";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

export default async function JournalPage() {
  const [summary, strategies, backtests] = await Promise.all([
    fetchDashboardSummary(),
    fetchStrategies(),
    fetchBacktests(20),
  ]);
  const notes = await fetchJournalEntries(50);

  const latestBacktest = backtests[0] ? await fetchBacktest(backtests[0].id) : null;

  return (
    <AppShell
      title="复盘中心"
      subtitle="把策略、回测、交易记录和手工观察串成一条可检索、可导出的复盘线索。"
    >
      <JournalWorkbench
        highlights={summary?.report ?? []}
        strategies={strategies}
        backtests={backtests}
        latestBacktest={latestBacktest}
        initialNotes={notes}
      />
    </AppShell>
  );
}
