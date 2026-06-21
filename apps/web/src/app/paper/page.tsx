import { AppShell } from "@/components/app-shell";
import { PaperWorkbench } from "@/components/paper-workbench";
import { fetchMarkets, fetchPaperState, fetchStrategies } from "@/lib/api";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

export default async function PaperPage() {
  const [markets, strategies] = await Promise.all([fetchMarkets(), fetchStrategies()]);
  const initialState = markets[0] ? await fetchPaperState(markets[0].id) : null;

  return (
    <AppShell
      currentMarket={initialState?.live_symbol ?? markets[0]?.symbol ?? "BTCUSDT"}
      timeframe={initialState?.live_timeframe ?? markets[0]?.timeframe ?? "15m"}
      title="模拟交易中心"
      subtitle="纸面账户、开平仓、止盈止损和交易日志都在这里，价格仍然跟随真实 Binance 数据。"
    >
      <section className="mm-panel" style={{ marginBottom: "18px" }}>
        <div className="mm-section-head">
          <div>
            <div className="mm-section-title">模拟交易说明</div>
            <div className="mm-section-subtitle">
              所有订单都在本地纸面账户中执行，不会触发真实交易，但价格会跟随 Binance 行情变化。
            </div>
          </div>
        </div>
        <div className="mm-grid-2" style={{ marginTop: "14px" }}>
          <div className="mm-stat">
            <span>当前市场</span>
            <strong>{initialState?.live_symbol ?? markets[0]?.symbol ?? "--"}</strong>
            <em>{initialState?.live_timeframe ?? markets[0]?.timeframe ?? "--"}</em>
          </div>
          <div className="mm-stat">
            <span>账户净值</span>
            <strong>{formatCurrency(initialState?.account.equity ?? 10_000)}</strong>
            <em>USDT</em>
          </div>
          <div className="mm-stat">
            <span>未实现盈亏</span>
            <strong>{formatSigned(initialState?.unrealized_pnl ?? 0)}</strong>
            <em>USDT</em>
          </div>
          <div className="mm-stat">
            <span>已实现盈亏</span>
            <strong>{formatSigned(initialState?.realized_pnl ?? 0)}</strong>
            <em>USDT</em>
          </div>
        </div>
      </section>

      <PaperWorkbench markets={markets} strategies={strategies} initialState={initialState} />
    </AppShell>
  );
}

function formatCurrency(value: number): string {
  if (!Number.isFinite(value)) return "--";
  return value.toFixed(2);
}

function formatSigned(value: number): string {
  if (!Number.isFinite(value)) return "--";
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}`;
}
