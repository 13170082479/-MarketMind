import { AppShell } from "@/components/app-shell";
import { SettingsMonitor } from "@/components/settings-monitor";
import { fetchDashboardSummary, fetchHealth, fetchMarkets, fetchStrategies } from "@/lib/api";

export default async function SettingsPage() {
  const [health, summary, markets, strategies] = await Promise.all([
    fetchHealth(),
    fetchDashboardSummary(),
    fetchMarkets(),
    fetchStrategies(),
  ]);

  return (
    <AppShell title="设置中心" subtitle="检查运行环境、数据源连通性和本地开发状态。">
      <SettingsMonitor initialHealth={health} initialSummary={summary} initialMarkets={markets} initialStrategies={strategies} />
    </AppShell>
  );
}
