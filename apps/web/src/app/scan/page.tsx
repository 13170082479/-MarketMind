import { AppShell } from "@/components/app-shell";
import { fetchDashboardSummary, fetchMarkets } from "@/lib/api";

type ScanItem = {
  symbol: string;
  structure: string;
  pressure_side: string;
  risk_level: string;
};

export default async function ScanPage() {
  const [summary, markets] = await Promise.all([fetchDashboardSummary(), fetchMarkets()]);
  const rows = summary?.scan_items ?? [];
  const agents = summary?.agents ?? [];
  const reports = summary?.report ?? [];
  const activeMarkets = markets.filter((market) => market.is_active);

  return (
    <AppShell
      title="市场扫描"
      subtitle="按币种快速查看当前结构、承压方向和风险等级，全部来自真实 Binance 数据。"
    >
      <section className="mm-grid" style={{ marginBottom: "18px" }}>
        <div className="mm-panel">
          <div className="mm-panel-title">实时概览</div>
          <div className="mm-grid-2" style={{ marginTop: "14px" }}>
            <div className="mm-stat">
              <span>活跃市场</span>
              <strong>{activeMarkets.length}</strong>
              <em>BTC / ETH / SOL</em>
            </div>
            <div className="mm-stat">
              <span>结构信号</span>
              <strong>{rows.length}</strong>
              <em>来自后端摘要</em>
            </div>
          </div>
        </div>

        <div className="mm-panel">
          <div className="mm-panel-title">后端状态</div>
          <div className="mm-empty-copy" style={{ marginTop: "14px" }}>
            {summary ? "市场摘要已接入真实数据流。" : "当前尚未拿到市场摘要，等待后端数据写入。"}
          </div>
          <div className="mm-empty-copy" style={{ marginTop: "10px" }}>
            {reports.length > 0 ? reports[0] : "暂无结构提示可展示。"}
          </div>
        </div>
      </section>

      <section className="mm-panel">
        <div className="mm-section-head">
          <div>
            <div className="mm-section-title">扫描列表</div>
            <div className="mm-section-subtitle">只展示真实市场数据，不使用 mock / demo / fallback。</div>
          </div>
        </div>

        {rows.length > 0 ? (
          <div className="mm-table" style={{ marginTop: "14px" }}>
            <div className="mm-table-head mm-market-table">
              <div>币种</div>
              <div>市场结构</div>
              <div>承压方向</div>
              <div>风险等级</div>
            </div>
            {rows.map((row) => (
              <div key={row.symbol} className="mm-table-row mm-market-table">
                <div className="mm-table-cell mm-table-strong">{row.symbol}</div>
                <div className="mm-table-cell">
                  <span className="mm-badge is-blue">{row.structure}</span>
                </div>
                <div className="mm-table-cell">
                  <span className="mm-badge is-orange">{row.pressure_side}</span>
                </div>
                <div className="mm-table-cell">
                  <span className="mm-badge is-red">{row.risk_level}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mm-empty-copy" style={{ marginTop: "14px" }}>
            当前还没有扫描结果，先确认后端已完成初始化和行情写入。
          </div>
        )}
      </section>

      <section className="mm-bottom-grid" style={{ marginTop: "18px" }}>
        <article className="mm-panel">
          <div className="mm-panel-title">Agent 汇总</div>
          {agents.length > 0 ? (
            <div className="mm-agent-list" style={{ marginTop: "14px" }}>
              {agents.map((agent) => (
                <div key={agent.name} className="mm-agent">
                  <div className="mm-agent-top">
                    <span>{agent.name}</span>
                    <strong>{agent.score} / 100</strong>
                  </div>
                  <div className="mm-meter">
                    <div className="mm-meter-fill" style={{ width: `${agent.score}%` }} />
                  </div>
                  <div className="mm-empty-copy" style={{ marginTop: "8px" }}>
                    压力级别: {agent.pressure_level}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mm-empty-copy" style={{ marginTop: "14px" }}>
              等待后端生成 Agent 分析结果。
            </div>
          )}
        </article>

        <article className="mm-panel">
          <div className="mm-panel-title">结构提示</div>
          {reports.length > 0 ? (
            <div className="mm-report-list" style={{ marginTop: "14px" }}>
              {reports.slice(0, 3).map((line, index) => (
                <article key={`${index}-${line}`} className="mm-report-card">
                  <h3>提示 {index + 1}</h3>
                  <p>{line}</p>
                </article>
              ))}
            </div>
          ) : (
            <div className="mm-empty-copy" style={{ marginTop: "14px" }}>
              暂无结构提示，等待分析引擎输出。
            </div>
          )}
        </article>
      </section>
    </AppShell>
  );
}

