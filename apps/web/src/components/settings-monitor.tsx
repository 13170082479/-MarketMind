"use client";

import { useEffect, useMemo, useState } from "react";

import type { DashboardSummary, HealthInfo, MarketInfo, StrategyInfo } from "@/lib/api";
import { fetchDashboardSummary, fetchHealth, fetchMarkets, fetchStrategies } from "@/lib/api";

type SettingsMonitorProps = {
  initialHealth: HealthInfo | null;
  initialSummary: DashboardSummary | null;
  initialMarkets: MarketInfo[];
  initialStrategies: StrategyInfo[];
};

export function SettingsMonitor({
  initialHealth,
  initialSummary,
  initialMarkets,
  initialStrategies,
}: SettingsMonitorProps) {
  const [health, setHealth] = useState(initialHealth);
  const [summary, setSummary] = useState(initialSummary);
  const [markets, setMarkets] = useState(initialMarkets);
  const [strategies, setStrategies] = useState(initialStrategies);
  const [lastChecked, setLastChecked] = useState<string>("--");
  const [isRefreshing, setIsRefreshing] = useState(false);

  async function refresh() {
    setIsRefreshing(true);
    try {
      const [nextHealth, nextSummary, nextMarkets, nextStrategies] = await Promise.all([
        fetchHealth(),
        fetchDashboardSummary(),
        fetchMarkets(),
        fetchStrategies(),
      ]);
      setHealth(nextHealth);
      setSummary(nextSummary);
      setMarkets(nextMarkets);
      setStrategies(nextStrategies);
      setLastChecked(formatClock(new Date()));
    } finally {
      setIsRefreshing(false);
    }
  }

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  const checks = useMemo(
    () => [
      {
        label: "API 健康",
        status: health?.status === "ok" ? "ok" : "warn",
        detail: health ? `${health.service} · ${health.status}` : "未获取到健康检查结果",
      },
      {
        label: "行情市场",
        status: markets.length > 0 ? "ok" : "warn",
        detail: markets.length > 0 ? `${markets.length} 个可用市场` : "当前没有可用市场",
      },
      {
        label: "策略服务",
        status: strategies.length > 0 ? "ok" : "warn",
        detail: strategies.length > 0 ? `${strategies.length} 条策略` : "策略列表为空",
      },
      {
        label: "摘要接口",
        status: summary ? "ok" : "warn",
        detail: summary ? "dashboard summary 已连通" : "摘要接口暂不可用",
      },
    ],
    [health, markets.length, strategies.length, summary],
  );

  return (
    <div className="mm-settings-workbench">
      <section className="mm-panel">
        <div className="mm-section-head">
          <div>
            <div className="mm-section-title">运行状态</div>
            <div className="mm-section-subtitle">自动检查后端、行情源和策略接口是否可用。</div>
          </div>
          <button type="button" className="mm-secondary-btn" onClick={() => void refresh()} disabled={isRefreshing}>
            {isRefreshing ? "刷新中..." : "立即刷新"}
          </button>
        </div>

        <div className="mm-grid-2" style={{ marginTop: 14 }}>
          {checks.map((item) => (
            <article key={item.label} className={`mm-status-card is-${item.status}`}>
              <div className="mm-status-card-top">
                <span>{item.label}</span>
                <span className={`mm-status-pill is-${item.status}`}>{item.status === "ok" ? "正常" : "待检查"}</span>
              </div>
              <strong>{item.detail}</strong>
            </article>
          ))}
        </div>
      </section>

      <section className="mm-bottom-grid" style={{ marginTop: 18 }}>
        <article className="mm-panel">
          <div className="mm-section-head">
            <div>
              <div className="mm-section-title">启动清单</div>
              <div className="mm-section-subtitle">按这个顺序启动，最不容易卡住数据链路。</div>
            </div>
          </div>

          <ol className="mm-settings-list" style={{ marginTop: 14, paddingLeft: 18 }}>
            <li style={{ marginBottom: 10 }}>
              <strong>数据库与缓存</strong>
              <div className="mm-empty-copy">先确认 PostgreSQL 和 Redis 可连通。</div>
            </li>
            <li style={{ marginBottom: 10 }}>
              <strong>行情链路</strong>
              <div className="mm-empty-copy">检查 Binance REST / WebSocket 是否可拉取。</div>
            </li>
            <li style={{ marginBottom: 10 }}>
              <strong>策略与回测</strong>
              <div className="mm-empty-copy">确认策略 CRUD 和回测接口都能访问。</div>
            </li>
            <li style={{ marginBottom: 10 }}>
              <strong>前端预览</strong>
              <div className="mm-empty-copy">刷新页面后再看控制台是否有网络报错。</div>
            </li>
          </ol>
        </article>

        <article className="mm-panel">
          <div className="mm-section-head">
            <div>
              <div className="mm-section-title">环境信息</div>
              <div className="mm-section-subtitle">用于联调时快速确认当前运行环境。</div>
            </div>
          </div>

          <div className="mm-grid-2" style={{ marginTop: 14 }}>
            <div className="mm-stat">
              <span>后端地址</span>
              <strong>127.0.0.1:8000</strong>
              <em>本地 API</em>
            </div>
            <div className="mm-stat">
              <span>前端地址</span>
              <strong>127.0.0.1:3000</strong>
              <em>Next.js 预览</em>
            </div>
            <div className="mm-stat">
              <span>最后检查</span>
              <strong>{lastChecked}</strong>
              <em>自动轮询 15 秒</em>
            </div>
            <div className="mm-stat">
              <span>策略数量</span>
              <strong>{strategies.length}</strong>
              <em>当前可用</em>
            </div>
          </div>
        </article>
      </section>

      <section className="mm-panel" style={{ marginTop: 18 }}>
        <div className="mm-section-head">
          <div>
            <div className="mm-section-title">命令参考</div>
            <div className="mm-section-subtitle">保留最常用的本地启动和修复命令。</div>
          </div>
        </div>

        <div className="mm-grid-2" style={{ marginTop: 14 }}>
          <div className="mm-report-card">
            <h3>开发启动</h3>
            <p>前端：`apps/web/scripts/run-web-dev.cmd`</p>
            <p>后端：`uvicorn marketmind_api.main:app --host 127.0.0.1 --port 8000 --app-dir src`</p>
          </div>
          <div className="mm-report-card">
            <h3>常见检查</h3>
            <p>先看 `/api/health`，再看 `/api/strategies` 和 `/api/backtests`。</p>
            <p>如果图表异常，优先检查 `/api/binance/klines`。</p>
          </div>
        </div>
      </section>
    </div>
  );
}

function formatClock(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day} ${hour}:${minute}`;
}
