"use client";

import { useEffect, useMemo, useState } from "react";

import { RealtimeKlineChart } from "@/components/realtime-kline-chart";
import {
  fetchPaperState,
  submitPaperAction,
  type MarketInfo,
  type PaperPosition,
  type PaperState,
  type StrategyInfo,
} from "@/lib/api";

type PaperWorkbenchProps = {
  markets: MarketInfo[];
  strategies: StrategyInfo[];
  initialState: PaperState | null;
};

type TradeSide = "open_long" | "open_short";
type CloseReason = "close_position" | "take_profit" | "stop_loss";

const INITIAL_BALANCE = 10_000;

export function PaperWorkbench({ markets, strategies, initialState }: PaperWorkbenchProps) {
  const [paperState, setPaperState] = useState<PaperState | null>(initialState);
  const [selectedMarketId, setSelectedMarketId] = useState<number>(initialState?.live_market_id ?? markets[0]?.id ?? 0);
  const [selectedStrategyId, setSelectedStrategyId] = useState<number>(
    strategies.find((item) => item.is_active)?.id ?? strategies[0]?.id ?? initialState?.open_positions[0]?.strategy_id ?? 0,
  );
  const [side, setSide] = useState<TradeSide>("open_long");
  const [notional, setNotional] = useState("1000");
  const [leverage, setLeverage] = useState("3");
  const [takeProfitPct, setTakeProfitPct] = useState("1.5");
  const [stopLossPct, setStopLossPct] = useState("1.0");
  const [userReason, setUserReason] = useState("paper simulation");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [chartVersion, setChartVersion] = useState(0);

  const selectedMarket = useMemo(
    () => markets.find((item) => item.id === selectedMarketId) ?? markets[0] ?? null,
    [markets, selectedMarketId],
  );
  const selectedStrategy = useMemo(
    () => strategies.find((item) => item.id === selectedStrategyId) ?? strategies.find((item) => item.is_active) ?? strategies[0] ?? null,
    [strategies, selectedStrategyId],
  );

  useEffect(() => {
    if (initialState) {
      setPaperState(initialState);
      setSelectedMarketId(initialState.live_market_id);
    }
  }, [initialState]);

  useEffect(() => {
    if (selectedMarketId === 0 && markets[0]) {
      setSelectedMarketId(markets[0].id);
    }
  }, [markets, selectedMarketId]);

  useEffect(() => {
    if (!selectedStrategy && strategies.length > 0) {
      setSelectedStrategyId(strategies.find((item) => item.is_active)?.id ?? strategies[0].id);
    }
  }, [selectedStrategy, strategies]);

  useEffect(() => {
    if (selectedMarketId !== 0) {
      void refreshState(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMarketId]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      void refreshState(true);
    }, 4000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMarketId]);

  const openPositions = (paperState?.open_positions ?? []).filter((item) => item.market_id === selectedMarketId);
  const chartPositions = (paperState?.open_positions ?? []).filter((item) => item.market_symbol === selectedMarket?.symbol);
  const recentOrders = (paperState?.recent_orders ?? []).filter((item) => item.market_id === selectedMarketId);
  const recentTrades = (paperState?.recent_trades ?? []).filter((item) => item.market_id === selectedMarketId);
  const account = paperState?.account ?? null;
  const currentPrice = paperState?.live_price ?? 0;
  const liveOrders = recentOrders.slice(0, 8);
  const chartMarkers = paperState?.markers.filter((marker) => marker.market_id === selectedMarketId) ?? [];

  const unrealizedPnl = openPositions.reduce((sum, position) => sum + calcPnl(position, currentPrice), 0);
  const realizedPnl = paperState?.realized_pnl ?? 0;
  const equity = account?.equity ?? INITIAL_BALANCE + realizedPnl + unrealizedPnl;
  const available = account?.available_balance ?? INITIAL_BALANCE;
  const winRate = paperState?.win_rate_pct ?? 0;
  const maxDrawdown = paperState?.max_drawdown_pct ?? 0;
  const marketReport = paperState?.market_report ?? null;
  const marginUsed = Math.max(equity - available, 0);

  async function refreshState(silent = false) {
    if (selectedMarketId === 0) return;
    if (!silent) {
      setIsRefreshing(true);
    }
    try {
      const next = await fetchPaperState(selectedMarketId);
      if (next) {
        setPaperState(next);
        if (!silent) {
          setChartVersion((current) => current + 1);
        }
        setError("");
      }
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "刷新失败");
    } finally {
      if (!silent) {
        setIsRefreshing(false);
      }
    }
  }

  function validateOpenTrade() {
    if (!selectedMarket) {
      return "请选择一个可交易市场";
    }
    if (!selectedStrategy) {
      return "请选择一个策略";
    }
    const parsedNotional = parsePositiveNumber(notional);
    if (parsedNotional == null) {
      return "开仓名义价值必须大于 0";
    }
    const parsedLeverage = parsePositiveNumber(leverage);
    if (parsedLeverage == null || parsedLeverage < 1) {
      return "杠杆必须大于等于 1";
    }
    if (parsedLeverage > 100) {
      return "杠杆过高，建议不超过 100";
    }
    const tp = parseOptionalPct(takeProfitPct);
    const sl = parseOptionalPct(stopLossPct);
    if (tp != null && tp <= 0) {
      return "止盈比例必须大于 0";
    }
    if (sl != null && sl <= 0) {
      return "止损比例必须大于 0";
    }
    return null;
  }

  async function submitOpenTrade(tradeSide: TradeSide) {
    const validationError = validateOpenTrade();
    if (validationError) {
      setError(validationError);
      return;
    }

    if (!selectedMarket || !selectedStrategy) {
      setError("请选择市场和策略");
      return;
    }

    setIsSubmitting(true);
    setError("");
    setStatus("");
    try {
      const next = await submitPaperAction({
        action: tradeSide,
        market_id: selectedMarket.id,
        strategy_id: selectedStrategy.id,
        notional_usdt: parsePositiveNumber(notional) ?? 1000,
        leverage: parsePositiveNumber(leverage) ?? 1,
        take_profit_pct: parseOptionalPct(takeProfitPct),
        stop_loss_pct: parseOptionalPct(stopLossPct),
        user_reason: userReason.trim() || "paper simulation",
      });
      setPaperState(next);
      setStatus(tradeSide === "open_long" ? "多头已提交" : "空头已提交");
      setChartVersion((current) => current + 1);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "模拟开仓失败");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function submitCloseTrade(position: PaperPosition, reason: CloseReason) {
    if (!selectedMarket) {
      setError("请选择一个可交易市场");
      return;
    }

    setIsSubmitting(true);
    setError("");
    setStatus("");
    try {
      const next = await submitPaperAction({
        action: reason,
        market_id: selectedMarket.id,
        position_id: position.id,
        user_reason: userReason.trim() || "paper simulation",
      });
      setPaperState(next);
      setStatus(reason === "close_position" ? "平仓已提交" : reason === "take_profit" ? "止盈已提交" : "止损已提交");
      setChartVersion((current) => current + 1);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "模拟平仓失败");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="mm-paper-layout">
      <div className="mm-paper-main">
        <section className="mm-panel">
          <div className="mm-section-head">
            <div>
              <div className="mm-section-title">模拟交易中心</div>
              <div className="mm-section-subtitle">纸面账户会跟随真实 Binance 行情，但所有下单、平仓和止盈止损都只影响模拟资产。</div>
            </div>
            <div className="mm-badge is-orange">当前价格 {currentPrice ? currentPrice.toFixed(2) : "--"}</div>
          </div>

          <div className="mm-paper-warning">
            <strong>仅模拟</strong>
            <span>订单只会进入本地纸面账户，不会触发真实交易。</span>
          </div>

          <div className="mm-grid-2" style={{ marginTop: 14 }}>
            <div className="mm-stat">
              <span>账户净值</span>
              <strong>{formatCurrency(equity)} USDT</strong>
              <em>初始资金 {formatCurrency(INITIAL_BALANCE)} USDT</em>
            </div>
            <div className="mm-stat">
              <span>可用余额</span>
              <strong>{formatCurrency(available)} USDT</strong>
              <em>已用保证金 {formatCurrency(marginUsed)} USDT</em>
            </div>
            <div className="mm-stat">
              <span>未实现盈亏</span>
              <strong className={unrealizedPnl >= 0 ? "mm-positive" : "mm-negative"}>{formatSignedCurrency(unrealizedPnl)} USDT</strong>
              <em>持仓浮动盈亏</em>
            </div>
            <div className="mm-stat">
              <span>胜率 / 回撤</span>
              <strong>
                {winRate.toFixed(2)}% / {maxDrawdown.toFixed(2)}%
              </strong>
              <em>最近模拟结果</em>
            </div>
          </div>

          <div className="mm-chart-shell" style={{ marginTop: 16 }}>
            <RealtimeKlineChart
              key={`${selectedMarket?.symbol ?? "BTCUSDT"}-${selectedMarket?.timeframe ?? "15m"}-${chartVersion}`}
              initialSymbol={(selectedMarket?.symbol as "BTCUSDT" | "ETHUSDT" | "SOLUSDT") ?? "BTCUSDT"}
              initialInterval={(selectedMarket?.timeframe as "1m" | "15m" | "1h" | "4h" | "1d") ?? "15m"}
              tradeMarkers={chartMarkers as any}
              openPositions={chartPositions}
            />
          </div>

          <div className="mm-paper-form" style={{ marginTop: 16 }}>
            <label className="mm-backtest-field">
              <span>市场</span>
              <select value={selectedMarketId} onChange={(event) => setSelectedMarketId(Number(event.target.value))}>
                {markets.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.symbol} / {item.timeframe}
                  </option>
                ))}
              </select>
            </label>

            <label className="mm-backtest-field">
              <span>策略</span>
              <select value={selectedStrategyId} onChange={(event) => setSelectedStrategyId(Number(event.target.value))}>
                {strategies.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="mm-backtest-field">
              <span>方向</span>
              <div className="mm-strategy-actions-inline">
                <button
                  type="button"
                  className={`mm-template-button ${side === "open_long" ? "is-active" : ""}`}
                  onClick={() => setSide("open_long")}
                >
                  开多
                </button>
                <button
                  type="button"
                  className={`mm-template-button ${side === "open_short" ? "is-active" : ""}`}
                  onClick={() => setSide("open_short")}
                >
                  开空
                </button>
              </div>
            </div>

            <label className="mm-backtest-field">
              <span>名义价值 USDT</span>
              <input value={notional} onChange={(event) => setNotional(event.target.value)} inputMode="decimal" />
            </label>

            <label className="mm-backtest-field">
              <span>杠杆</span>
              <input value={leverage} onChange={(event) => setLeverage(event.target.value)} inputMode="decimal" />
            </label>

            <label className="mm-backtest-field">
              <span>理由</span>
              <input value={userReason} onChange={(event) => setUserReason(event.target.value)} />
            </label>

            <label className="mm-backtest-field">
              <span>止盈 %</span>
              <input value={takeProfitPct} onChange={(event) => setTakeProfitPct(event.target.value)} inputMode="decimal" />
            </label>

            <label className="mm-backtest-field">
              <span>止损 %</span>
              <input value={stopLossPct} onChange={(event) => setStopLossPct(event.target.value)} inputMode="decimal" />
            </label>
          </div>

          <div className="mm-strategy-actions" style={{ marginTop: 14 }}>
            <button
              type="button"
              className="mm-primary-btn"
              disabled={isSubmitting}
              onClick={() => submitOpenTrade(side)}
            >
              {isSubmitting ? "提交中..." : side === "open_long" ? "提交开多" : "提交开空"}
            </button>
            <button type="button" className="mm-secondary-btn" onClick={() => void refreshState(false)} disabled={isRefreshing}>
              {isRefreshing ? "刷新中..." : "手动刷新"}
            </button>
            {status ? <div className="mm-kline-success">{status}</div> : null}
            {error ? <div className="mm-kline-error">{error}</div> : null}
          </div>
        </section>

        <section className="mm-panel" style={{ marginTop: 18 }}>
          <div className="mm-section-head">
            <div>
              <div className="mm-section-title">当前持仓</div>
              <div className="mm-section-subtitle">可以直接平仓，也可以一键触发止盈止损。</div>
            </div>
            <div className="mm-badge is-blue">{openPositions.length} 个持仓</div>
          </div>

          <div className="mm-position-list" style={{ marginTop: 14 }}>
            {openPositions.length > 0 ? (
              openPositions.map((position) => {
                const pnl = calcPnl(position, currentPrice);
                const pnlPct = position.margin > 0 ? (pnl / position.margin) * 100 : 0;
                return (
                  <article key={position.id} className="mm-report-card">
                    <div className="mm-journal-entry-head">
                      <div>
                        <h3>
                          {position.market_symbol} / {position.side === "long" ? "多头" : "空头"}
                        </h3>
                        <p>
                          策略 {position.strategy_name ?? "Manual"} / 开仓 {formatCurrency(position.entry_price)} / 数量 {position.qty.toFixed(6)} / 杠杆 {position.leverage.toFixed(1)}x
                        </p>
                      </div>
                      <span className={`mm-badge ${pnl >= 0 ? "is-green" : "is-red"}`}>{formatSignedCurrency(pnl)} USDT</span>
                    </div>
                    <div className="mm-position-foot">
                      <span>
                        当前 {formatCurrency(currentPrice)} / 收益 {pnlPct.toFixed(2)}%
                        {position.take_profit_price ? ` / 止盈 ${formatCurrency(position.take_profit_price)}` : ""}
                        {position.stop_loss_price ? ` / 止损 ${formatCurrency(position.stop_loss_price)}` : ""}
                      </span>
                      <div className="mm-strategy-actions-inline">
                        <button type="button" className="mm-template-button" onClick={() => submitCloseTrade(position, "close_position")}>
                          平仓
                        </button>
                        <button type="button" className="mm-template-button" onClick={() => submitCloseTrade(position, "take_profit")}>
                          止盈
                        </button>
                        <button type="button" className="mm-template-button is-danger" onClick={() => submitCloseTrade(position, "stop_loss")}>
                          止损
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })
            ) : (
              <div className="mm-empty-copy">当前市场还没有持仓，先开一笔试试。</div>
            )}
          </div>
        </section>
      </div>

      <aside className="mm-paper-side">
        <section className="mm-panel">
          <div className="mm-section-head">
            <div>
              <div className="mm-section-title">市场结构</div>
              <div className="mm-section-subtitle">当前市场的结构摘要和 Agent 信号。</div>
            </div>
          </div>
          {marketReport ? (
            <div className="mm-report-card" style={{ marginTop: 14 }}>
              <h3>{marketReport.headline}</h3>
              <p>{marketReport.body}</p>
              {marketReport.signals ? (
                <div className="mm-agent-list" style={{ marginTop: 12 }}>
                  {marketReport.signals.map((signal) => (
                    <div key={signal.agent_type} className="mm-agent">
                      <div className="mm-journal-note-meta">
                        <span>{signal.agent_type}</span>
                        <span>{signal.pressure_level}</span>
                      </div>
                      <p>
                        评分 {signal.score.toFixed(2)} / {signal.summary}
                      </p>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="mm-empty-copy" style={{ marginTop: 14 }}>
              暂无市场结构报告。
            </div>
          )}
        </section>

        <section className="mm-panel" style={{ marginTop: 18 }}>
          <div className="mm-section-head">
            <div>
              <div className="mm-section-title">最新订单</div>
              <div className="mm-section-subtitle">最近的模拟提交、成交和保护单。</div>
            </div>
          </div>

          <div className="mm-position-list" style={{ marginTop: 14 }}>
            {liveOrders.length > 0 ? (
              liveOrders.map((order) => (
                <article key={order.id} className="mm-journal-note">
                  <div className="mm-journal-note-meta">
                    <span>{order.market_symbol}</span>
                    <span>{order.order_type}</span>
                  </div>
                  <p>
                    {order.side === "long" ? "买入" : "卖出"} {formatCurrency(order.price)} / 数量 {order.quantity.toFixed(6)} / 杠杆 {order.leverage.toFixed(1)}x
                    <br />
                    {order.strategy_name ?? "Manual"} / {order.status}
                  </p>
                </article>
              ))
            ) : (
              <div className="mm-empty-copy">暂无最新订单。</div>
            )}
          </div>
        </section>

        <section className="mm-panel" style={{ marginTop: 18 }}>
          <div className="mm-section-head">
            <div>
              <div className="mm-section-title">最新成交</div>
              <div className="mm-section-subtitle">最近已平掉的模拟交易。</div>
            </div>
          </div>

          <div className="mm-position-list" style={{ marginTop: 14 }}>
            {recentTrades.length > 0 ? (
              recentTrades.map((trade) => (
                <article key={trade.id} className="mm-report-card">
                  <h3>
                    {trade.market_symbol} / {trade.side === "long" ? "多头" : "空头"}
                  </h3>
                  <p>
                    开仓 {formatCurrency(trade.entry_price)} / 平仓 {formatCurrency(trade.exit_price ?? trade.entry_price)} / 数量 {trade.qty.toFixed(6)}
                  </p>
                  <p style={{ marginTop: 8 }}>
                    {formatSignedCurrency(trade.pnl ?? 0)} USDT / {trade.strategy_name ?? "Manual"}
                  </p>
                </article>
              ))
            ) : (
              <div className="mm-empty-copy">暂无最新成交。</div>
            )}
          </div>
        </section>
      </aside>
    </div>
  );
}

function calcPnl(position: PaperPosition, price: number): number {
  if (!Number.isFinite(price) || price <= 0) {
    return 0;
  }
  if (position.side === "short") {
    return position.qty * (position.entry_price - price);
  }
  return position.qty * (price - position.entry_price);
}

function parsePositiveNumber(value: string): number | null {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

function parseOptionalPct(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const parsed = Number.parseFloat(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

function formatCurrency(value: number): string {
  if (!Number.isFinite(value)) {
    return "--";
  }
  return value.toFixed(2);
}

function formatSignedCurrency(value: number): string {
  if (!Number.isFinite(value)) {
    return "--";
  }
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}`;
}
