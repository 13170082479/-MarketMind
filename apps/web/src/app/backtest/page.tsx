import { AppShell } from "@/components/app-shell";
import { BacktestRunner } from "@/components/backtest-runner";
import { fetchBacktests, fetchMarkets, fetchStrategies } from "@/lib/api";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

type BacktestSummaryItem = {
  id: number;
  strategy_id: number;
  market_id: number;
  strategy_name: string;
  market_symbol: string;
  timeframe: string;
  start_time: string;
  end_time: string;
  metrics: Record<string, number>;
};

export default async function BacktestPage() {
  const [backtests, markets, strategies] = await Promise.all([
    fetchBacktests(),
    fetchMarkets(),
    fetchStrategies(),
  ]);

  const summary = buildBacktestSummary(backtests);
  const latestBacktest = backtests[0] ?? null;
  const strongestBacktest = backtests.length > 0 ? [...backtests].sort((a, b) => b.metrics.net_return_pct - a.metrics.net_return_pct)[0] : null;
  const mostStableBacktest =
    backtests.length > 0 ? [...backtests].sort((a, b) => a.metrics.max_drawdown_pct - b.metrics.max_drawdown_pct)[0] : null;

  return (
    <AppShell title="回测中心" subtitle="验证结构策略能否在历史数据中稳定复现。">
      <section className="mm-grid" style={{ marginBottom: "18px" }}>
        <article className="mm-panel">
          <div className="mm-panel-title">当前阶段</div>
          <div className="mm-empty-copy" style={{ marginTop: "14px" }}>
            回测中心已经接通后端结果表。现在可以查看历史结果，也可以直接运行一次新的回测。
          </div>
          <div className="mm-grid-2" style={{ marginTop: "14px" }}>
            <div className="mm-stat">
              <span>回测记录</span>
              <strong>{summary.totalRuns}</strong>
              <em>最近结果总量</em>
            </div>
            <div className="mm-stat">
              <span>平均收益</span>
              <strong>{formatMetric(summary.averageReturn)}%</strong>
              <em>最近结果均值</em>
            </div>
            <div className="mm-stat">
              <span>平均胜率</span>
              <strong>{formatMetric(summary.averageWinRate)}%</strong>
              <em>最近结果均值</em>
            </div>
            <div className="mm-stat">
              <span>平均回撤</span>
              <strong>{formatMetric(summary.averageDrawdown)}%</strong>
              <em>最近结果均值</em>
            </div>
          </div>
        </article>

        <article className="mm-panel">
          <div className="mm-panel-title">接入顺序</div>
          <ol className="mm-settings-list" style={{ marginTop: "14px", paddingLeft: "18px" }}>
            <li style={{ marginBottom: "10px" }}>历史行情先从真实 Binance 数据进入。</li>
            <li style={{ marginBottom: "10px" }}>再把策略规则和交易事件串起来。</li>
            <li style={{ marginBottom: "10px" }}>最后补齐滑点、手续费和收益曲线。</li>
          </ol>
        </article>
      </section>

      <section className="mm-grid" style={{ marginBottom: "18px" }}>
        <article className="mm-panel">
          <div className="mm-panel-title">最近回测快照</div>
          <div className="mm-report-list" style={{ marginTop: "12px" }}>
            {latestBacktest ? <BacktestSnapshotCard title="最新回测" item={latestBacktest} /> : <div className="mm-empty-copy">暂无回测结果。</div>}
            {strongestBacktest ? <BacktestSnapshotCard title="最高收益" item={strongestBacktest} /> : null}
            {mostStableBacktest ? <BacktestSnapshotCard title="最低回撤" item={mostStableBacktest} /> : null}
          </div>
        </article>

        <article className="mm-panel">
          <div className="mm-panel-title">回测使用建议</div>
          <ol className="mm-settings-list" style={{ marginTop: "14px", paddingLeft: "18px" }}>
            <li style={{ marginBottom: "10px" }}>优先用真实 Binance 历史数据和同一套策略规则跑基线。</li>
            <li style={{ marginBottom: "10px" }}>先看收益曲线和回撤，再看胜率，避免被单一指标误导。</li>
            <li style={{ marginBottom: "10px" }}>同一策略用不同市场和周期重复验证，观察稳定性。</li>
          </ol>
        </article>
      </section>

      <section className="mm-grid" style={{ marginBottom: "18px" }}>
        <article className="mm-panel">
          <div className="mm-panel-title">可用市场</div>
          <div className="mm-empty-copy" style={{ marginTop: "14px" }}>
            {markets.length > 0
              ? markets.slice(0, 5).map((market) => `${market.symbol} · ${market.timeframe}`).join(" / ")
              : "当前没有可用于回测的市场记录。"}
          </div>
        </article>

        <article className="mm-panel">
          <div className="mm-panel-title">可用策略</div>
          <div className="mm-empty-copy" style={{ marginTop: "14px" }}>
            {strategies.length > 0
              ? strategies.slice(0, 5).map((strategy) => strategy.name).join(" / ")
              : "当前没有可用于回测的策略记录。"}
          </div>
        </article>
      </section>

      <BacktestRunner markets={markets} strategies={strategies} recentBacktests={backtests} />
    </AppShell>
  );
}

function buildBacktestSummary(backtests: BacktestSummaryItem[]) {
  if (backtests.length === 0) {
    return {
      totalRuns: 0,
      averageReturn: 0,
      averageWinRate: 0,
      averageDrawdown: 0,
    };
  }

  return {
    totalRuns: backtests.length,
    averageReturn: averageMetric(backtests, "net_return_pct"),
    averageWinRate: averageMetric(backtests, "win_rate_pct"),
    averageDrawdown: averageMetric(backtests, "max_drawdown_pct"),
  };
}

function averageMetric(items: BacktestSummaryItem[], key: string): number {
  if (items.length === 0) {
    return 0;
  }
  const total = items.reduce((sum, item) => sum + Number(item.metrics[key] ?? 0), 0);
  return total / items.length;
}

function BacktestSnapshotCard({
  title,
  item,
}: {
  title: string;
  item: BacktestSummaryItem;
}) {
  return (
    <article className="mm-report-card">
      <h3>{title}</h3>
      <p>
        {item.strategy_name} · {item.market_symbol} {item.timeframe}
      </p>
      <p style={{ marginTop: "10px" }}>
        收益 {formatMetric(item.metrics.net_return_pct)}% · 胜率 {formatMetric(item.metrics.win_rate_pct)}%
      </p>
      <p>
        回撤 {formatMetric(item.metrics.max_drawdown_pct)}% · PF {formatMetric(item.metrics.profit_factor)}
      </p>
      <p style={{ opacity: 0.8 }}>
        {formatDateTime(item.start_time)} → {formatDateTime(item.end_time)}
      </p>
    </article>
  );
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString("zh-CN", { hour12: false });
}

function formatMetric(value: number | undefined): string {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "0.00";
  }
  return value.toFixed(2);
}
