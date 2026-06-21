"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";

import { fetchBacktest, runBacktest, type BacktestResult, type BacktestSummary, type MarketInfo, type StrategyInfo } from "@/lib/api";

type BacktestRunnerProps = {
  markets: MarketInfo[];
  strategies: StrategyInfo[];
  recentBacktests: BacktestSummary[];
};

export function BacktestRunner({ markets, strategies, recentBacktests }: BacktestRunnerProps) {
  const [strategyId, setStrategyId] = useState(strategies[0]?.id ? String(strategies[0].id) : "");
  const [marketId, setMarketId] = useState(markets[0]?.id ? String(markets[0].id) : "");
  const [startTime, setStartTime] = useState("2026-06-01T00:00");
  const [endTime, setEndTime] = useState("2026-06-19T00:00");
  const [initialCapital, setInitialCapital] = useState("10000");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [selectedHistory, setSelectedHistory] = useState<BacktestSummary | null>(null);
  const [historyDetail, setHistoryDetail] = useState<BacktestResult | null>(null);
  const [curveHoverRatio, setCurveHoverRatio] = useState<number | null>(null);

  const activeDetail = result ?? historyDetail;
  const selectedStrategy = useMemo(() => strategies.find((item) => item.id === Number(strategyId)) ?? null, [strategies, strategyId]);
  const selectedMarket = useMemo(() => markets.find((item) => item.id === Number(marketId)) ?? null, [markets, marketId]);
  const activeConfig = activeDetail?.config_json ?? null;
  const abcRule = activeConfig && typeof activeConfig === "object" ? (activeConfig as Record<string, any>) : null;

  useEffect(() => {
    let active = true;
    if (!selectedHistory) {
      setHistoryDetail(null);
      return () => {
        active = false;
      };
    }

    if (result?.id === selectedHistory.id) {
      setHistoryDetail(result);
      return () => {
        active = false;
      };
    }

    fetchBacktest(selectedHistory.id).then((detail) => {
      if (active) {
        setHistoryDetail(detail);
      }
    });

    return () => {
      active = false;
    };
  }, [result, selectedHistory]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setError("");

    try {
      if (!strategyId || !marketId) {
        throw new Error("请先选择策略和市场");
      }

      const data = await runBacktest({
        strategy_id: Number(strategyId),
        market_id: Number(marketId),
        start_time: new Date(startTime).toISOString(),
        end_time: new Date(endTime).toISOString(),
        initial_capital: Number(initialCapital),
      });

      setResult(data);
      setSelectedHistory(null);
      setCurveHoverRatio(null);
    } catch (submitError) {
      setResult(null);
      setError(submitError instanceof Error ? submitError.message : "回测运行失败");
    } finally {
      setIsSubmitting(false);
    }
  }

  function loadHistory(item: BacktestSummary) {
    setSelectedHistory(item);
    setStrategyId(String(item.strategy_id));
    setMarketId(String(item.market_id));
    setStartTime(toLocalInputValue(item.start_time));
    setEndTime(toLocalInputValue(item.end_time));
    setResult(null);
    setError("");
    setCurveHoverRatio(null);
  }

  return (
    <section className="mm-panel">
      <div className="mm-section-head">
        <div>
          <div className="mm-section-title">运行回测</div>
          <div className="mm-section-subtitle">选择策略、市场和历史区间，直接运行或回看已有回测结果。</div>
        </div>
      </div>

      <form className="mm-backtest-form" onSubmit={handleSubmit}>
        <label className="mm-backtest-field">
          <span>策略</span>
          <select value={strategyId} onChange={(event) => setStrategyId(event.target.value)}>
            {strategies.length === 0 ? <option value="">暂无策略</option> : null}
            {strategies.map((strategy) => (
              <option key={strategy.id} value={strategy.id}>
                {strategy.name}
              </option>
            ))}
          </select>
        </label>

        <label className="mm-backtest-field">
          <span>市场</span>
          <select value={marketId} onChange={(event) => setMarketId(event.target.value)}>
            {markets.length === 0 ? <option value="">暂无市场</option> : null}
            {markets.map((market) => (
              <option key={market.id} value={market.id}>
                {market.symbol} / {market.timeframe}
              </option>
            ))}
          </select>
        </label>

        <label className="mm-backtest-field">
          <span>开始时间</span>
          <input type="datetime-local" value={startTime} onChange={(event) => setStartTime(event.target.value)} />
        </label>

        <label className="mm-backtest-field">
          <span>结束时间</span>
          <input type="datetime-local" value={endTime} onChange={(event) => setEndTime(event.target.value)} />
        </label>

        <label className="mm-backtest-field">
          <span>初始资金</span>
          <input
            type="number"
            min="1"
            step="100"
            value={initialCapital}
            onChange={(event) => setInitialCapital(event.target.value)}
          />
        </label>

        <button type="submit" className="mm-primary-btn" disabled={isSubmitting}>
          {isSubmitting ? "运行中..." : "开始回测"}
        </button>
      </form>

      {error ? <div className="mm-kline-error" style={{ marginTop: 12 }}>{error}</div> : null}

      {activeDetail ? (
        <div style={{ marginTop: 18 }}>
          <div className="mm-section-title">回测结果</div>
          <div className="mm-grid-2" style={{ marginTop: 12 }}>
            <div className="mm-stat">
              <span>策略 / 市场</span>
              <strong>
                {activeDetail.strategy_name} · {activeDetail.market_symbol} {activeDetail.timeframe}
              </strong>
              <em>
                {selectedStrategy?.name ?? activeDetail.strategy_name} / {selectedMarket?.symbol ?? activeDetail.market_symbol}
              </em>
            </div>
            <div className="mm-stat">
              <span>区间</span>
              <strong>
                {formatDateTime(activeDetail.start_time.toString())} / {formatDateTime(activeDetail.end_time.toString())}
              </strong>
              <em>回测时间范围</em>
            </div>
            <div className="mm-stat">
              <span>净收益</span>
              <strong>{formatMetric(activeDetail.metrics.net_return_pct)}%</strong>
              <em>终值 {formatCurrency(activeDetail.metrics.ending_equity)} USDT</em>
            </div>
            <div className="mm-stat">
              <span>胜率 / 回撤</span>
              <strong>
                {formatMetric(activeDetail.metrics.win_rate_pct)}% / {formatMetric(activeDetail.metrics.max_drawdown_pct)}%
              </strong>
              <em>PF {formatMetric(activeDetail.metrics.profit_factor)}</em>
            </div>
          </div>

          <div className="mm-curve-compare-grid" style={{ marginTop: 16 }}>
            <EquityCurvePanel
              detail={activeDetail}
              hoverRatio={curveHoverRatio}
              onHoverRatio={setCurveHoverRatio}
              onHoverLeave={() => setCurveHoverRatio(null)}
            />
            <DrawdownCurvePanel
              detail={activeDetail}
              hoverRatio={curveHoverRatio}
              onHoverRatio={setCurveHoverRatio}
              onHoverLeave={() => setCurveHoverRatio(null)}
            />
          </div>

          {abcRule?.signal_type === "abc_pullback_long" ? (
            <div className="mm-grid-2" style={{ marginTop: 16 }}>
              <div className="mm-stat">
                <span>ABC 规则</span>
                <strong>回撤 1/3 + 放量 + 上影线</strong>
                <em>A / B / C 与判断条件都已记录到结果里</em>
              </div>
              <div className="mm-stat">
                <span>参数</span>
                <strong>
                  L{String(abcRule.lookback_bars ?? "--")} / V{String(abcRule.volume_window ?? "--")} / x{String(abcRule.volume_multiplier ?? "--")}
                </strong>
                <em>
                  回撤 {String(abcRule.retracement_min_ratio ?? "--")} - {String(abcRule.retracement_max_ratio ?? "--")}, 确认 {String(abcRule.entry_reclaim_ratio ?? "--")}
                </em>
              </div>
              {abcRule.rule_definition ? (
                <div className="mm-report-card" style={{ gridColumn: "1 / -1" }}>
                  <h3>规则定义</h3>
                  <pre style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", margin: 0 }}>
                    {JSON.stringify(abcRule.rule_definition, null, 2)}
                  </pre>
                </div>
              ) : null}
            </div>
          ) : null}

          {abcRule?.conditions ? (
            <div className="mm-report-card" style={{ marginTop: 16 }}>
              <h3>最近一次条件树</h3>
              <pre style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", margin: 0 }}>
                {JSON.stringify(abcRule.conditions, null, 2)}
              </pre>
            </div>
          ) : null}

          {abcRule?.score_breakdown ? (
            <div className="mm-report-card" style={{ marginTop: 16 }}>
              <h3>评分拆解</h3>
              <pre style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", margin: 0 }}>
                {JSON.stringify(abcRule.score_breakdown, null, 2)}
              </pre>
            </div>
          ) : null}

          <div className="mm-report-list" style={{ marginTop: 14 }}>
            {activeDetail.trades.length > 0 ? (
              activeDetail.trades.slice(0, 8).map((trade, index) => {
                const setup = trade.setup && typeof trade.setup === "object" ? (trade.setup as Record<string, unknown>) : null;
                return (
                  <article key={`${trade.entry_time}-${index}`} className="mm-report-card">
                    {setup ? (
                      <div className="mm-history-tags" style={{ marginBottom: 8 }}>
                        {setup.score != null ? <span className="mm-badge is-orange">评分 {String(setup.score)}</span> : null}
                        {setup.failure_reason ? <span className="mm-badge">失败点 {String(setup.failure_reason)}</span> : null}
                        {Array.isArray(setup.failure_reasons) && setup.failure_reasons.length > 0 ? (
                          <span className="mm-badge">未通过 {String(setup.failure_reasons.length)} 项</span>
                        ) : null}
                      </div>
                    ) : null}
                    <h3>
                      {trade.side === "short" ? "空头" : "多头"} · {trade.reason}
                    </h3>
                    <p>
                      开仓 {formatCurrency(trade.entry_price)} / 平仓 {formatCurrency(trade.exit_price)} / 收益 {formatMetric(trade.return_pct)}%
                    </p>
                    <p style={{ marginTop: 8 }}>
                      {formatDateTime(trade.entry_time.toString())} → {formatDateTime(trade.exit_time.toString())}
                    </p>
                    {setup ? (
                      <pre style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", marginTop: 10, marginBottom: 0 }}>
                        {JSON.stringify(trade.setup, null, 2)}
                      </pre>
                    ) : null}
                  </article>
                );
              })
            ) : (
              <div className="mm-empty-copy">当前回测没有成交记录。</div>
            )}
          </div>
        </div>
      ) : null}

      {recentBacktests.length > 0 ? (
        <div style={{ marginTop: 18 }}>
          <div className="mm-panel-title">历史回测</div>
          <div className="mm-section-subtitle">点击即可加载历史结果，作为新的回测起点或参考。</div>
          <div className="mm-report-list" style={{ marginTop: 12 }}>
            {recentBacktests.slice(0, 5).map((item) => (
              <button
                key={item.id}
                type="button"
                className={`mm-report-card mm-history-item ${selectedHistory?.id === item.id ? "is-active" : ""}`}
                onClick={() => loadHistory(item)}
              >
                <h3>
                  {item.strategy_name} · {item.market_symbol} {item.timeframe}
                </h3>
                <p>
                  收益 {formatMetric(item.metrics.net_return_pct)}% · 回撤 {formatMetric(item.metrics.max_drawdown_pct)}%
                </p>
                <div className="mm-history-tags">
                  <span className={`mm-badge ${badgeTone(item.metrics.net_return_pct)}`}>收益 {formatMetric(item.metrics.net_return_pct)}%</span>
                  <span className="mm-badge is-orange">回撤 {formatMetric(item.metrics.max_drawdown_pct)}%</span>
                </div>
                <p className="mm-history-meta">
                  {formatDateTime(item.start_time.toString())} → {formatDateTime(item.end_time.toString())}
                </p>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}

function EquityCurvePanel({
  detail,
  hoverRatio,
  onHoverRatio,
  onHoverLeave,
}: {
  detail: BacktestResult;
  hoverRatio: number | null;
  onHoverRatio: (ratio: number | null) => void;
  onHoverLeave: () => void;
}) {
  const points = detail.equity_curve;
  const chart = buildCurve(points.map((item) => item.equity), 260);
  const latest = points[points.length - 1];
  const hoverIndex =
    chart && hoverRatio !== null ? Math.min(points.length - 1, Math.max(0, Math.round(hoverRatio * (points.length - 1)))) : null;
  const hoverPoint = hoverIndex !== null ? points[hoverIndex] : null;
  const hoverLabel = hoverIndex !== null ? `点位 ${hoverIndex + 1}/${points.length}` : "悬停查看点位";

  return (
    <article className="mm-curve-compare-panel is-current">
      <div className="mm-curve-compare-head">
        <div>
          <div className="mm-curve-compare-title">权益曲线</div>
          <div className="mm-curve-compare-meta">{detail.strategy_name} · {detail.market_symbol} {detail.timeframe}</div>
        </div>
        <div className="mm-curve-compare-chip">{formatMetric(detail.metrics.net_return_pct)}%</div>
      </div>
      {chart ? (
        <>
          <div className="mm-curve-hover-meta">
            <span>{hoverLabel}</span>
            <span>{hoverPoint ? `${formatDateTime(hoverPoint.time)} · ${formatCurrency(hoverPoint.equity)}` : `Latest ${latest?.equity.toFixed(2) ?? "0.00"}`}</span>
          </div>
          <svg
            viewBox="0 0 980 260"
            className="mm-curve-svg"
            role="img"
            aria-label="Equity curve"
            onMouseMove={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              const ratio = (event.clientX - rect.left) / Math.max(rect.width, 1);
              onHoverRatio(Math.min(Math.max(ratio, 0), 1));
            }}
            onMouseLeave={onHoverLeave}
          >
            <defs>
              <linearGradient id="equityArea" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#54d7ff" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#54d7ff" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <line x1="24" x2="956" y1="236" y2="236" className="mm-grid-line" />
            <line x1="24" x2="24" y1="20" y2="236" className="mm-grid-line" />
            <path d={chart.path} className="mm-equity-line" />
            <path d={chart.area} fill="url(#equityArea)" />
            <circle cx={chart.last.x} cy={chart.last.y} r="4.5" className="mm-equity-dot" />
            {hoverIndex !== null ? <line x1={chart.last.x} x2={chart.last.x} y1="20" y2="236" className="mm-curve-marker" /> : null}
            <text x="24" y="16" className="mm-equity-label">
              {chart.max.toFixed(0)}
            </text>
            <text x="24" y="256" className="mm-equity-label">
              {chart.min.toFixed(0)}
            </text>
            <text x="956" y="16" textAnchor="end" className="mm-equity-label">
              Latest {latest?.equity.toFixed(2) ?? "0.00"}
            </text>
          </svg>
          <div className="mm-curve-meta">
            <div>
              <span>起点</span>
              <strong>{points[0]?.equity.toFixed(2) ?? "0.00"}</strong>
            </div>
            <div>
              <span>终点</span>
              <strong>{latest?.equity.toFixed(2) ?? "0.00"}</strong>
            </div>
            <div>
              <span>区间点数</span>
              <strong>{points.length}</strong>
            </div>
          </div>
        </>
      ) : (
        <div className="mm-empty-copy" style={{ marginTop: 12 }}>权益曲线数据不足。</div>
      )}
    </article>
  );
}

function DrawdownCurvePanel({
  detail,
  hoverRatio,
  onHoverRatio,
  onHoverLeave,
}: {
  detail: BacktestResult;
  hoverRatio: number | null;
  onHoverRatio: (ratio: number | null) => void;
  onHoverLeave: () => void;
}) {
  const points = detail.equity_curve;
  const chart = buildDrawdownCurve(points.map((item) => item.equity), 220);
  const latest = chart?.last.value ?? 0;
  const hoverIndex =
    chart && hoverRatio !== null ? Math.min(points.length - 1, Math.max(0, Math.round(hoverRatio * (points.length - 1)))) : null;
  const hoverPoint = hoverIndex !== null ? points[hoverIndex] : null;
  const hoverLabel = hoverIndex !== null ? `点位 ${hoverIndex + 1}/${points.length}` : "悬停查看点位";

  return (
    <article className="mm-curve-compare-panel is-baseline">
      <div className="mm-curve-compare-head">
        <div>
          <div className="mm-curve-compare-title">回撤曲线</div>
          <div className="mm-curve-compare-meta">观察峰值回落，快速定位风险暴露。</div>
        </div>
        <div className="mm-curve-compare-chip">{formatMetric(detail.metrics.max_drawdown_pct)}%</div>
      </div>
      {chart ? (
        <>
          <div className="mm-curve-hover-meta">
            <span>{hoverLabel}</span>
            <span>{hoverPoint ? `${formatDateTime(hoverPoint.time)} · ${formatCurrency(hoverPoint.equity)}` : `Latest ${latest.toFixed(2)}%`}</span>
          </div>
          <svg
            viewBox="0 0 980 220"
            className="mm-curve-svg"
            role="img"
            aria-label="Drawdown curve"
            onMouseMove={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              const ratio = (event.clientX - rect.left) / Math.max(rect.width, 1);
              onHoverRatio(Math.min(Math.max(ratio, 0), 1));
            }}
            onMouseLeave={onHoverLeave}
          >
            <line x1="24" x2="956" y1="200" y2="200" className="mm-grid-line" />
            <line x1="24" x2="24" y1="20" y2="200" className="mm-grid-line" />
            <path d={chart.path} className="mm-drawdown-line" />
            <circle cx={chart.last.x} cy={chart.last.y} r="4.5" className="mm-drawdown-dot" />
            {hoverIndex !== null ? <line x1={chart.last.x} x2={chart.last.x} y1="20" y2="200" className="mm-curve-marker" /> : null}
            <text x="24" y="16" className="mm-equity-label">
              0.00
            </text>
            <text x="24" y="216" className="mm-equity-label">
              {chart.max.toFixed(2)}%
            </text>
            <text x="956" y="16" textAnchor="end" className="mm-equity-label">
              Latest {latest.toFixed(2)}%
            </text>
          </svg>
          <div className="mm-curve-meta">
            <div>
              <span>最大回撤</span>
              <strong>{chart.max.toFixed(2)}%</strong>
            </div>
            <div>
              <span>当前回撤</span>
              <strong>{latest.toFixed(2)}%</strong>
            </div>
            <div>
              <span>区间点数</span>
              <strong>{points.length}</strong>
            </div>
          </div>
        </>
      ) : (
        <div className="mm-empty-copy" style={{ marginTop: 12 }}>回撤曲线数据不足。</div>
      )}
    </article>
  );
}

function toLocalInputValue(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const offsetMs = date.getTimezoneOffset() * 60_000;
  const local = new Date(date.getTime() - offsetMs);
  return local.toISOString().slice(0, 16);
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

function formatCurrency(value: number | undefined): string {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "0.00";
  }
  return value.toFixed(2);
}

function badgeTone(value: number): string {
  if (value >= 10) return "is-green";
  if (value >= 0) return "is-blue";
  if (value <= -10) return "is-red";
  return "is-orange";
}

function buildCurve(values: number[], height: number): { path: string; area: string; min: number; max: number; last: { x: number; y: number } } | null {
  if (values.length < 2) {
    return null;
  }

  const width = 980;
  const paddingX = 24;
  const paddingY = 20;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(max - min, 1e-6);
  const stepX = (width - paddingX * 2) / Math.max(values.length - 1, 1);

  const coords = values.map((value, index) => {
    const x = paddingX + index * stepX;
    const y = height - paddingY - ((value - min) / range) * (height - paddingY * 2);
    return { x, y, value };
  });

  const path = coords.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");
  const area = `${path} L ${coords[coords.length - 1].x} ${height - paddingY} L ${coords[0].x} ${height - paddingY} Z`;
  const last = coords[coords.length - 1];
  return { path, area, min, max, last };
}

function buildDrawdownCurve(values: number[], height: number): { path: string; max: number; last: { x: number; y: number; value: number } } | null {
  if (values.length < 2) {
    return null;
  }

  const width = 980;
  const paddingX = 24;
  const paddingY = 20;
  let peak = values[0];
  const drawdowns = values.map((value) => {
    peak = Math.max(peak, value);
    return peak <= 0 ? 0 : ((peak - value) / peak) * 100;
  });
  const max = Math.max(...drawdowns, 1);
  const range = Math.max(max, 1e-6);
  const stepX = (width - paddingX * 2) / Math.max(drawdowns.length - 1, 1);

  const coords = drawdowns.map((value, index) => {
    const x = paddingX + index * stepX;
    const y = height - paddingY - (value / range) * (height - paddingY * 2);
    return { x, y, value };
  });

  const path = coords.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");
  return { path, max, last: coords[coords.length - 1] };
}
