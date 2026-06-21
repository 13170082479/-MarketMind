import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { RealtimeKlineChart } from "@/components/realtime-kline-chart";
import { fetchDashboardSummary } from "@/lib/api";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

type HomeAgent = {
  name: string;
  score: number;
  pressure_level: string;
  fill: string;
};

export default async function HomePage() {
  const summary = await fetchDashboardSummary();
  const agents = (summary?.agents ?? []) as HomeAgent[];
  const reports = summary?.report ?? [];
  const scanItems = summary?.scan_items ?? [];

  return (
    <AppShell
      title={summary?.headline ?? "Market Overview"}
      subtitle={summary?.subtitle ?? "No summary data is available yet. The page will not fill gaps with demo content."}
    >
      <section className="mm-hero">
        <div className="mm-hero-card mm-hero-main">
          <p className="mm-kicker">MarketMind</p>
          <h2>Watch pressure first, then price movement.</h2>
          <p>
            Realtime charts read Binance data directly. If history or WebSocket is unavailable, the page shows a clear
            state instead of falling back to mock content.
          </p>
          <div className="mm-page-build-tag">Build 2026.06.19-3</div>
          <div className="mm-actions">
            <Link href="/trade" className="mm-primary-btn">
              Open Trading Terminal
            </Link>
            <Link href="/scan" className="mm-secondary-btn">
              View Market Scan
            </Link>
          </div>
        </div>

        <div className="mm-hero-card mm-stats-card">
          <div className="mm-panel-title">Agent Summary</div>
          {agents.length > 0 ? (
            <div className="mm-grid-2">
              {agents.map((agent) => (
                <div key={agent.name} className="mm-stat">
                  <span>{agent.name}</span>
                  <strong>{agent.score}</strong>
                  <em>{agent.pressure_level}</em>
                </div>
              ))}
            </div>
          ) : (
            <div className="mm-empty-copy">Waiting for backend agent summary data.</div>
          )}
        </div>
      </section>

      <section className="mm-grid">
        <div className="mm-panel mm-chart-panel">
          <div className="mm-section-head">
            <div>
              <div className="mm-panel-title">Realtime K-line</div>
              <div className="mm-section-subtitle">The chart consumes Binance history and live stream updates.</div>
            </div>
            <div className="mm-badge is-green">Live ? Binance</div>
          </div>

          <RealtimeKlineChart />
        </div>

        <div className="mm-panel">
          <div className="mm-panel-title">Agent Cards</div>
          {agents.length > 0 ? (
            <div className="mm-agent-list">
              {agents.map((agent) => (
                <div key={agent.name} className="mm-agent">
                  <div className="mm-agent-top">
                    <span>{agent.name}</span>
                    <strong>{agent.score} / 100</strong>
                  </div>
                  <div className="mm-meter">
                    <div className="mm-meter-fill" style={{ width: `${agent.score}%`, background: agent.fill }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mm-empty-copy">No agent summary is available yet.</div>
          )}
        </div>

        <div className="mm-panel">
          <div className="mm-panel-title">Structure Report</div>
          <div className="mm-report-list">
            {reports.length > 0 ? (
              reports.map((item) => (
                <article key={item} className="mm-report-card">
                  <h3>Structure Insight</h3>
                  <p>{item}</p>
                </article>
              ))
            ) : (
              <div className="mm-empty-copy">No structure report is available yet.</div>
            )}
          </div>
        </div>
      </section>

      {scanItems.length > 0 ? (
        <section className="mm-panel" style={{ marginTop: "18px" }}>
          <div className="mm-panel-title">Scan Results</div>
          <div className="mm-table">
            <div className="mm-table-head">
              <span>Symbol</span>
              <span>Structure</span>
              <span>Pressure</span>
              <span>Risk</span>
            </div>
            {scanItems.map((item) => (
              <div key={item.symbol} className="mm-table-row">
                <span>{item.symbol}</span>
                <span>{item.structure}</span>
                <span>{item.pressure_side}</span>
                <span>{item.risk_level}</span>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <section className="mm-panel" style={{ marginTop: "18px" }}>
          <div className="mm-panel-title">Scan Results</div>
          <div className="mm-empty-copy">No scan results yet. They will appear after real data is written to the backend.</div>
        </section>
      )}
    </AppShell>
  );
}
