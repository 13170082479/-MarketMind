import { AppShell } from "@/components/app-shell";
import { RealtimeKlineChart } from "@/components/realtime-kline-chart";
import { fetchDashboardSummary, fetchMarkets } from "@/lib/api";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

type SummaryScanItem = {
  symbol: string;
  timeframe: string;
  structure: string;
  pressure_side: string;
  risk_level: string;
  score: number;
  summary: string;
};

type SummaryAgent = {
  name: string;
  score: number;
  pressure_level: string;
  fill: string;
  summary: string;
};

export default async function AnalysisPage() {
  const [summary, markets] = await Promise.all([fetchDashboardSummary(), fetchMarkets()]);
  const summaryView = summary as
    | (typeof summary & { primary_symbol?: string | null; primary_timeframe?: string | null })
    | null;

  const scanItems = (summaryView?.scan_items ?? []) as SummaryScanItem[];
  const agents = (summaryView?.agents ?? []) as SummaryAgent[];
  const reportLines = summaryView?.report ?? [];

  const primarySymbol =
    summaryView?.primary_symbol ?? markets.find((item) => item.symbol.includes("BTC"))?.symbol ?? markets[0]?.symbol ?? "BTCUSDT";
  const primaryTimeframe =
    summaryView?.primary_timeframe ?? markets.find((item) => item.symbol.includes("BTC"))?.timeframe ?? markets[0]?.timeframe ?? "15m";
  const marketLabel = formatMarketLabel(primarySymbol);

  const symbolCount = new Set(scanItems.map((item) => item.symbol)).size || 3;
  const timeframeCount = new Set(scanItems.map((item) => item.timeframe)).size || 5;
  const strongestMarket = [...scanItems].sort((a, b) => b.score - a.score)[0];
  const agentRanking = [...agents].sort((a, b) => b.score - a.score).slice(0, 4);

  return (
    <AppShell
      currentMarket={marketLabel}
      timeframe={primaryTimeframe}
      title="市场结构分析平台"
      subtitle="基于真实 Binance 数据，查看 BTC / ETH / SOL 的结构、Agent 分析和结构报告。"
    >
      <div className="mm-analysis-page">
        <section className="mm-market-strip" aria-label="市场总览">
          <div className="mm-market-card">
            <div className="mm-market-symbol">
              <div className="mm-market-badge">Live</div>
              <div>
                <div className="mm-market-name">{marketLabel}</div>
                <div className="mm-market-note">真实 Binance 数据驱动，覆盖 1m / 15m / 1h / 4h / 1d。</div>
              </div>
            </div>

            <div style={{ textAlign: "right" }}>
              <div className="mm-market-price">{summaryView?.headline ?? "等待结构摘要"}</div>
              <div className="mm-market-change">{summaryView?.subtitle ?? "等待后端分析结果"}</div>
            </div>
          </div>
        </section>

        <section className="mm-analysis-snapshot">
          <article className="mm-snapshot-card">
            <div className="mm-snapshot-label">覆盖市场</div>
            <div className="mm-snapshot-value">{scanItems.length || 15}</div>
            <div className="mm-snapshot-note">BTC / ETH / SOL 的多周期结构扫描</div>
          </article>
          <article className="mm-snapshot-card">
            <div className="mm-snapshot-label">覆盖币种</div>
            <div className="mm-snapshot-value">{symbolCount}</div>
            <div className="mm-snapshot-note">主要覆盖 BTC / ETH / SOL</div>
          </article>
          <article className="mm-snapshot-card">
            <div className="mm-snapshot-label">覆盖周期</div>
            <div className="mm-snapshot-value">{timeframeCount}</div>
            <div className="mm-snapshot-note">1m / 15m / 1h / 4h / 1d</div>
          </article>
          <article className="mm-snapshot-card">
            <div className="mm-snapshot-label">最强结构</div>
            <div className="mm-snapshot-value">{strongestMarket ? strongestMarket.structure : "--"}</div>
            <div className="mm-snapshot-note">{strongestMarket ? `${strongestMarket.symbol} · ${strongestMarket.timeframe}` : "等待数据"}</div>
          </article>
        </section>

        <section className="mm-analysis-layout">
          <div className="mm-analysis-column mm-analysis-left">
            <article className="mm-chart-card mm-panel">
              <div className="mm-section-head">
                <div>
                  <div className="mm-section-title">市场结构图表</div>
                  <div className="mm-section-subtitle">K 线只是辅助，核心是结构和参与者压力。</div>
                </div>
              </div>

              <RealtimeKlineChart />

              <div className="mm-chart-meta-grid">
                <div className="mm-chart-meta-chip">
                  <div className="mm-chart-meta-label">数据源</div>
                  <div className="mm-chart-meta-value">Binance</div>
                </div>
                <div className="mm-chart-meta-chip">
                  <div className="mm-chart-meta-label">覆盖方式</div>
                  <div className="mm-chart-meta-value">REST + WebSocket</div>
                </div>
                <div className="mm-chart-meta-chip">
                  <div className="mm-chart-meta-label">主周期</div>
                  <div className="mm-chart-meta-value">{primaryTimeframe}</div>
                </div>
                <div className="mm-chart-meta-chip">
                  <div className="mm-chart-meta-label">主市场</div>
                  <div className="mm-chart-meta-value">{marketLabel}</div>
                </div>
              </div>
            </article>

            <article className="mm-table-card mm-panel" style={{ marginTop: "18px" }}>
              <div className="mm-section-head">
                <div>
                  <div className="mm-section-title">市场扫描</div>
                  <div className="mm-section-subtitle">按币种与周期展开的结构化结果。</div>
                </div>
              </div>

              {scanItems.length > 0 ? (
                <div className="mm-table-grid" style={{ marginTop: "14px" }}>
                  <div className="mm-table-head mm-market-table">
                    <div>币种</div>
                    <div>周期</div>
                    <div>结构</div>
                    <div>压力</div>
                    <div>风险</div>
                    <div className="is-right">分数</div>
                  </div>
                  {scanItems.map((item) => (
                    <div key={`${item.symbol}-${item.timeframe}`} className="mm-table-row mm-market-table">
                      <div className="mm-table-cell mm-table-strong">{formatMarketLabel(item.symbol)}</div>
                      <div className="mm-table-cell">{item.timeframe}</div>
                      <div className="mm-table-cell">
                        <span className="mm-badge is-blue">{item.structure}</span>
                      </div>
                      <div className="mm-table-cell">
                        <span className="mm-badge is-orange">{item.pressure_side}</span>
                      </div>
                      <div className="mm-table-cell">
                        <span className="mm-badge is-red">{item.risk_level}</span>
                      </div>
                      <div className="mm-table-cell is-right mm-table-strong">{item.score.toFixed(2)}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mm-empty-copy">暂无市场扫描结果，先完成 Binance 数据 bootstrap。</div>
              )}
            </article>
          </div>

          <div className="mm-analysis-column mm-analysis-middle">
            <div className="mm-section-head">
              <div>
                <div className="mm-section-title">Agent 卡片</div>
                <div className="mm-section-subtitle">四个基础 Agent 的真实评分和摘要。</div>
              </div>
            </div>

            <div className="mm-agent-rank-list">
              {agentRanking.length > 0 ? (
                agentRanking.map((agent, index) => (
                  <div key={agent.name} className="mm-agent-rank-row">
                    <span className="mm-agent-rank-index">#{index + 1}</span>
                    <div>
                      <div className="mm-agent-rank-name">{agent.name}</div>
                      <div className="mm-agent-rank-state">{agent.pressure_level}</div>
                    </div>
                    <strong>{agent.score.toFixed(2)}</strong>
                  </div>
                ))
              ) : (
                <div className="mm-empty-copy">暂无 Agent 分析结果。</div>
              )}
            </div>

            <div className="mm-agent-stack">
              {agents.length > 0 ? (
                agents.map((agent) => (
                  <article key={agent.name} className="mm-agent-card">
                    <div className="mm-agent-head">
                      <div>
                        <div className="mm-agent-name">{agent.name}</div>
                        <div className="mm-agent-state">{agent.pressure_level}</div>
                      </div>
                      <div className="mm-agent-score">{agent.score.toFixed(2)}/100</div>
                    </div>

                    <div className="mm-meter">
                      <div className="mm-meter-fill" style={{ width: `${Math.max(0, Math.min(100, agent.score))}%`, background: agent.fill }} />
                    </div>

                    <div className="mm-agent-foot">
                      <div className="mm-agent-note">{agent.summary}</div>
                      <div className="mm-agent-chip">{agent.fill}</div>
                    </div>
                  </article>
                ))
              ) : (
                <div className="mm-empty-copy">暂无可用的 Agent 结果。</div>
              )}
            </div>
          </div>

          <div className="mm-analysis-column mm-analysis-right">
            <article className="mm-insight-card">
              <div className="mm-section-head">
                <div>
                  <div className="mm-section-title">结构报告</div>
                  <div className="mm-section-subtitle">直接展示真实摘要，不再填充演示文案。</div>
                </div>
              </div>

              <div className="mm-insight-copy">
                {reportLines.length > 0 ? (
                  reportLines.map((line) => (
                    <p key={line} style={{ margin: "0 0 12px" }}>
                      {line}
                    </p>
                  ))
                ) : (
                  <p style={{ margin: 0 }}>等待 Binance 数据和后端摘要完成接入。</p>
                )}
              </div>
            </article>

            <article className="mm-panel" style={{ marginTop: "18px" }}>
              <div className="mm-section-head">
                <div>
                  <div className="mm-section-title">关键信息</div>
                  <div className="mm-section-subtitle">回答用户真正关心的四个问题。</div>
                </div>
              </div>

              <div className="mm-insight-grid" style={{ marginTop: "14px" }}>
                <div className="mm-question-card">
                  <div className="mm-question-label">谁在赚钱</div>
                  <div className="mm-question-value">{summaryView?.headline ?? "等待摘要"}</div>
                </div>
                <div className="mm-question-card">
                  <div className="mm-question-label">谁在承压</div>
                  <div className="mm-question-value">{strongestMarket?.pressure_side ?? "等待摘要"}</div>
                </div>
                <div className="mm-question-card">
                  <div className="mm-question-label">谁在被迫行动</div>
                  <div className="mm-question-value">{strongestMarket?.risk_level ?? "等待摘要"}</div>
                </div>
                <div className="mm-question-card">
                  <div className="mm-question-label">谁在观望</div>
                  <div className="mm-question-value">{agents.find((agent) => agent.name.includes("场外"))?.pressure_level ?? "等待摘要"}</div>
                </div>
              </div>
            </article>
          </div>
        </section>
      </div>
    </AppShell>
  );
}

function formatMarketLabel(symbol: string): string {
  const match = symbol.match(/^([A-Z]+?)(USDT|USDC|BTC|ETH|USD)$/);
  if (!match) {
    return symbol;
  }
  return `${match[1]} / ${match[2]}`;
}
