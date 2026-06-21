import { AppShell } from "@/components/app-shell";
import { TradeTerminal } from "@/components/trade-terminal";
import { fetchMarkets, fetchPaperState, fetchStrategies } from "@/lib/api";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

export default async function TradePage() {
  const [markets, strategies] = await Promise.all([fetchMarkets(), fetchStrategies()]);
  const initialState = markets[0] ? await fetchPaperState(markets[0].id) : null;
  const currentMarket = initialState ? `${initialState.live_symbol}` : `${markets[0]?.symbol ?? "BTCUSDT"}`;
  const timeframe = initialState?.live_timeframe ?? markets[0]?.timeframe ?? "15m";

  return (
    <AppShell
      currentMarket={currentMarket}
      timeframe={timeframe}
      title="交易终端"
      subtitle="更偏向高频操作与执行的模拟交易台，适合快速看盘、下单和管理持仓。"
    >
      <div className="mm-page-build-tag">模拟交易，不涉及真实资金</div>
      <TradeTerminal markets={markets} strategies={strategies} initialState={initialState} />
    </AppShell>
  );
}
