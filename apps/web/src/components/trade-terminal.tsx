"use client";

import { useEffect, useMemo, useState } from "react";

import { RealtimeKlineChart, type TradeMarker } from "@/components/realtime-kline-chart";
import {
  buildWebSocketUrl,
  fetchBinanceTicker24h,
  fetchPaperState,
  submitPaperAction,
  type BinanceTicker24h,
  type MarketInfo,
  type PaperPosition,
  type PaperOrder,
  type PaperTrade,
  type PaperState,
  type StrategyInfo,
} from "@/lib/api";

type TradeTerminalProps = {
  markets: MarketInfo[];
  strategies: StrategyInfo[];
  initialState: PaperState | null;
};

type TradeMode = "spot" | "cross" | "isolated" | "grid";
type BottomTab = "positions" | "orders" | "trades" | "pending" | "bot";
type Side = "buy" | "sell";
type OrderKind = "market" | "limit";

type SideOrderForm = {
  orderKind: OrderKind;
  price: string;
  amount: string;
  quantity: string;
  slippage: boolean;
};

type SubmitState = {
  side: Side | null;
  phase: "idle" | "submitting" | "success" | "error";
  message: string;
};

const INITIAL_BALANCE = 10_000;
const INTERVALS: MarketInfo["timeframe"][] = ["1m", "15m", "1h", "4h", "1d"];
const MODES: Array<{ key: TradeMode; label: string; disabled?: boolean }> = [
  { key: "spot", label: "鐜拌揣" },
  { key: "cross", label: "鍏ㄤ粨", disabled: true },
  { key: "isolated", label: "閫愪粨", disabled: true },
  { key: "grid", label: "缃戞牸", disabled: true },
];

export function TradeTerminal({ markets, strategies, initialState }: TradeTerminalProps) {
  const [paperState, setPaperState] = useState<PaperState | null>(initialState);
  const [selectedMarketId, setSelectedMarketId] = useState<number>(initialState?.live_market_id ?? markets[0]?.id ?? 0);
  const [selectedStrategyId, setSelectedStrategyId] = useState<number>(
    initialState?.open_positions[0]?.strategy_id ?? strategies[0]?.id ?? 0,
  );
  const [selectedMode, setSelectedMode] = useState<TradeMode>("spot");
  const [currentTab, setCurrentTab] = useState<BottomTab>("positions");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [ticker, setTicker] = useState<BinanceTicker24h | null>(null);
  const [tickerStatus, setTickerStatus] = useState<"connected" | "connecting" | "reconnecting" | "error">("connecting");
  const [tickerUpdatedAt, setTickerUpdatedAt] = useState("--");
  const [selectedSymbol, setSelectedSymbol] = useState<string>(initialState?.live_symbol ?? markets[0]?.symbol ?? "BTCUSDT");
  const [selectedInterval, setSelectedInterval] = useState<string>(
    initialState?.live_timeframe ?? markets[0]?.timeframe ?? "15m",
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [layerResetToken, setLayerResetToken] = useState(0);
  const [leverage, setLeverage] = useState("3");
  const [takeProfitPct, setTakeProfitPct] = useState("1.5");
  const [stopLossPct, setStopLossPct] = useState("1.0");
  const [userReason, setUserReason] = useState("paper trading test");
  const [submitState, setSubmitState] = useState<SubmitState>({ side: null, phase: "idle", message: "" });
  const [buyForm, setBuyForm] = useState<SideOrderForm>({
    orderKind: "market",
    price: "",
    amount: "1000",
    quantity: "",
    slippage: true,
  });
  const [sellForm, setSellForm] = useState<SideOrderForm>({
    orderKind: "market",
    price: "",
    amount: "1000",
    quantity: "",
    slippage: true,
  });

  const selectedMarket = useMemo(
    () => markets.find((item) => item.id === selectedMarketId) ?? markets[0] ?? null,
    [markets, selectedMarketId],
  );
  const selectedStrategy = useMemo(
    () => strategies.find((item) => item.id === selectedStrategyId) ?? strategies[0] ?? null,
    [selectedStrategyId, strategies],
  );

  useEffect(() => {
    if (initialState) {
      setPaperState(initialState);
      setSelectedMarketId(initialState.live_market_id);
      setSelectedSymbol(initialState.live_symbol);
      setSelectedInterval(initialState.live_timeframe);
    }
  }, [initialState]);

  useEffect(() => {
    if (selectedMarketId === 0 && markets[0]) {
      setSelectedMarketId(markets[0].id);
    }
  }, [markets, selectedMarketId]);

  useEffect(() => {
    if (!selectedMarket) return;
    setSelectedSymbol(selectedMarket.symbol);
    setSelectedInterval(selectedMarket.timeframe);
    setBuyForm((current) => syncFormPrice(current, getReferencePrice()));
    setSellForm((current) => syncFormPrice(current, getReferencePrice()));
    void refreshState(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMarketId]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      void refreshState(true);
    }, 4000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMarketId]);

  useEffect(() => {
    if (!selectedSymbol) return;
    let disposed = false;
    let socket: WebSocket | null = null;
    let retry = 0;
    let reconnectTimer: number | null = null;

    const connect = () => {
      setTickerStatus(retry > 0 ? "reconnecting" : "connecting");
      socket = new WebSocket(buildWebSocketUrl(`/ws/binance/ticker/${selectedSymbol}`));

      socket.onopen = () => {
        if (disposed) return;
        retry = 0;
        setTickerStatus("connected");
      };

      socket.onmessage = (event) => {
        if (disposed) return;
        try {
          const payload = JSON.parse(event.data) as Record<string, unknown>;
          const next: BinanceTicker24h = {
            symbol: String(payload.s ?? selectedSymbol),
            lastPrice: toNumber(payload.c ?? payload.lastPrice ?? payload.p ?? 0),
            priceChangePercent: toNumber(payload.P ?? payload.priceChangePercent ?? 0),
            highPrice: toNumber(payload.h ?? payload.highPrice ?? 0),
            lowPrice: toNumber(payload.l ?? payload.lowPrice ?? 0),
            volume: toNumber(payload.v ?? payload.volume ?? 0),
            quoteVolume: toNumber(payload.q ?? payload.quoteVolume ?? 0),
          };
          setTicker(next);
          setTickerUpdatedAt(new Date().toLocaleTimeString("zh-CN", { hour12: false }));
          setTickerStatus("connected");
          setBuyForm((current) => syncFormPrice(current, next.lastPrice));
          setSellForm((current) => syncFormPrice(current, next.lastPrice));
        } catch {
          setTickerStatus("error");
        }
      };

      socket.onerror = () => {
        if (!disposed) setTickerStatus("error");
      };

      socket.onclose = () => {
        if (disposed) return;
        retry += 1;
        setTickerStatus("reconnecting");
        reconnectTimer = window.setTimeout(connect, Math.min(12000, 1000 * 2 ** Math.max(retry - 1, 0)));
      };
    };

    void fetchBinanceTicker24h(selectedSymbol).then((data) => {
      if (!disposed && data) {
        setTicker(data);
        setTickerUpdatedAt(new Date().toLocaleTimeString("zh-CN", { hour12: false }));
      }
    });

    connect();

    return () => {
      disposed = true;
      socket?.close();
      if (reconnectTimer) {
        window.clearTimeout(reconnectTimer);
      }
    };
  }, [selectedSymbol]);

  const livePrice = ticker?.lastPrice ?? paperState?.live_price ?? 0;
  const account = paperState?.account ?? null;
  const availableBalance = account?.available_balance ?? INITIAL_BALANCE;
  const currentPositions = filterMarketItems(paperState?.open_positions ?? [], selectedMarketId);
  const chartPositions = filterSymbolItems(paperState?.open_positions ?? [], selectedSymbol);
  const currentOrders = filterMarketItems(paperState?.open_orders ?? [], selectedMarketId);
  const historyOrders = filterMarketItems(paperState?.recent_orders ?? [], selectedMarketId);
  const historyTrades = filterMarketItems(paperState?.recent_trades ?? [], selectedMarketId);
  const marketReport = paperState?.market_report ?? null;
  const unrealizedPnl = currentPositions.reduce((sum, position) => sum + calcPnl(position, livePrice), 0);
  const unrealizedPnlNotional = currentPositions.reduce((sum, position) => sum + Math.abs(position.entry_price * position.qty), 0);
  const unrealizedPnlRate = unrealizedPnlNotional > 0 ? (unrealizedPnl / unrealizedPnlNotional) * 100 : 0;
  const realizedPnl = paperState?.realized_pnl ?? 0;
  const equity = account?.equity ?? INITIAL_BALANCE + realizedPnl + unrealizedPnl;
  const winRate = paperState?.win_rate_pct ?? 0;
  const maxDrawdown = paperState?.max_drawdown_pct ?? 0;
  const tickerHigh = ticker?.highPrice ?? livePrice;
  const tickerLow = ticker?.lowPrice ?? livePrice;
  const tickerVolume = ticker?.volume ?? 0;
  const tickerChange = ticker?.priceChangePercent ?? 0;

  async function refreshState(silent = false) {
    if (selectedMarketId === 0) return;
    if (!silent) setIsRefreshing(true);
    try {
      if (!silent) {
        setLayerResetToken((current) => current + 1);
      }
      const next = await fetchPaperState(selectedMarketId);
      if (next) {
        setPaperState(next);
        setError("");
      }
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "refresh failed");
    } finally {
      if (!silent) setIsRefreshing(false);
    }
  }

  function getReferencePrice(): number {
    return livePrice > 0 ? livePrice : paperState?.live_price ?? 0;
  }

  function syncFormPrice(form: SideOrderForm, referencePrice: number): SideOrderForm {
    const nextPrice = form.orderKind === "market" ? referencePrice : toNumber(form.price);
    const safePrice = nextPrice > 0 ? nextPrice : referencePrice;
    const amount = Math.max(toNumber(form.amount), 0);
    const quantity = safePrice > 0 ? amount / safePrice : 0;
    return {
      ...form,
      price: form.orderKind === "market" ? safePrice.toFixed(2) : form.price || safePrice.toFixed(2),
      amount: amount > 0 ? amount.toFixed(2) : form.amount,
      quantity: quantity > 0 ? quantity.toFixed(6) : form.quantity,
    };
  }

  function validateOrderForm(form: SideOrderForm, referencePrice: number, balance: number, leverageValue: number) {
    const amount = Math.max(toNumber(form.amount), 0);
    if (amount <= 0) {
      return { ok: false, message: "Enter a positive notional amount.", price: 0, amount, quantity: 0 };
    }
    if (amount > balance) {
      return { ok: false, message: "Notional amount exceeds available balance.", price: 0, amount, quantity: 0 };
    }
    if (!Number.isFinite(leverageValue) || leverageValue < 1 || leverageValue > 50) {
      return { ok: false, message: "Leverage must be between 1x and 50x.", price: 0, amount, quantity: 0 };
    }

    const price = form.orderKind === "market" ? referencePrice : toNumber(form.price);
    if (price <= 0) {
      return {
        ok: false,
        message: form.orderKind === "market" ? "Market price is not ready yet." : "Enter a valid limit price.",
        price: 0,
        amount,
        quantity: 0,
      };
    }

    const quantity = amount / price;
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return { ok: false, message: "Unable to calculate order quantity.", price, amount, quantity: 0 };
    }

    return { ok: true, message: "", price, amount, quantity };
  }

  function updateSideForm(side: Side, patch: Partial<SideOrderForm>) {
    const referencePrice = getReferencePrice();
    const updater = (current: SideOrderForm): SideOrderForm => {
      const next = { ...current, ...patch };
      const priceValue = next.orderKind === "market" ? referencePrice : toNumber(next.price);
      const effectivePrice = priceValue > 0 ? priceValue : referencePrice;
      const amount = toNumber(next.amount);
      const quantity = effectivePrice > 0 ? amount / effectivePrice : 0;
      return {
        ...next,
        price: next.orderKind === "market" ? effectivePrice.toFixed(2) : next.price,
        amount: amount > 0 ? amount.toFixed(2) : next.amount,
        quantity: quantity > 0 ? quantity.toFixed(6) : next.quantity,
      };
    };

    if (side === "buy") {
      setBuyForm(updater);
    } else {
      setSellForm(updater);
    }
  }

  function setQuickAmount(side: Side, ratio: number) {
    const nextAmount = availableBalance * ratio;
    updateSideForm(side, { amount: nextAmount.toFixed(2) });
  }

  async function submitAction(side: Side) {
    if (!selectedMarket) {
      setError("select a market first");
      return;
    }
    if (!selectedStrategy) {
      setError("select a strategy first");
      return;
    }

    const form = side === "buy" ? buyForm : sellForm;
    const orderType = form.orderKind;
    const leverageValue = Math.max(toNumber(leverage), 1);
    const validation = validateOrderForm(form, livePrice, availableBalance, leverageValue);
    if (!validation.ok) {
      setError(validation.message);
      setSubmitState({ side, phase: "error", message: validation.message });
      return;
    }

    setIsSubmitting(true);
    setError("");
    setSubmitState({
      side,
      phase: "submitting",
      message: side === "buy" ? "閹绘劒姘︽稊鏉垮礋娑?.." : "閹绘劒姘﹂崡鏍у礋娑?..",
    });

    try {
      const next = await submitPaperAction({
        action: side === "buy" ? "open_long" : "open_short",
        market_id: selectedMarket.id,
        strategy_id: selectedStrategy.id,
        order_type: orderType,
        limit_price: orderType === "limit" ? validation.price : undefined,
        notional_usdt: validation.amount,
        leverage: leverageValue,
        take_profit_pct: toNumber(takeProfitPct) || null,
        stop_loss_pct: toNumber(stopLossPct) || null,
        user_reason: userReason,
      });
      setPaperState(next);
      setError("");
      setSubmitState({
        side,
        phase: "success",
        message: `${side === "buy" ? "Buy" : "Sell"} order accepted at ${formatPrice(validation.price)} for ${formatPrice(validation.amount)} usdt (${validation.quantity.toFixed(6)} qty)`,
      });
      await refreshState(true);
    } catch (caughtError) {
      const message = caughtError instanceof Error ? caughtError.message : "order failed";
      setError(message);
      setSubmitState({ side, phase: "error", message });
    } finally {
      setIsSubmitting(false);
      window.setTimeout(() => {
        setSubmitState((current) => (current.side === side ? { side: null, phase: "idle", message: "" } : current));
      }, 1600);
    }
  }

  async function closePosition(position: PaperPosition, reason: "close_position" | "take_profit" | "stop_loss") {
    setIsSubmitting(true);
    setError("");
    try {
      const next = await submitPaperAction({
        action: reason,
        market_id: position.market_id,
        strategy_id: position.strategy_id ?? selectedStrategy?.id ?? undefined,
        position_id: position.id,
        user_reason: userReason,
      });
      setPaperState(next);
      await refreshState(true);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "refresh failed");
    } finally {
      setIsSubmitting(false);
    }
  }

  function pickMarket(symbol: string, timeframe?: string) {
    const nextMarket =
      markets.find((item) => item.symbol === symbol && (timeframe ? item.timeframe === timeframe : true)) ??
      markets.find((item) => item.symbol === symbol) ??
      markets[0];
    if (nextMarket) {
      setSelectedMarketId(nextMarket.id);
      setSelectedSymbol(nextMarket.symbol);
      setSelectedInterval(nextMarket.timeframe);
    }
  }

  function pickTimeframe(timeframe: string) {
    if (!selectedMarket) return;
    const nextMarket =
      markets.find((item) => item.symbol === selectedMarket.symbol && item.timeframe === timeframe) ?? selectedMarket;
    setSelectedMarketId(nextMarket.id);
    setSelectedSymbol(nextMarket.symbol);
    setSelectedInterval(nextMarket.timeframe);
  }

  const chartMarkers: TradeMarker[] = [
    ...chartPositions.map((position) => ({
      id: `position-${position.id}`,
      symbol: position.market_symbol,
      side: position.side === "short" ? ("SELL" as const) : ("BUY" as const),
      price: position.entry_price,
      quantity: position.qty,
      timestamp: position.opened_at ? Math.floor(new Date(position.opened_at).getTime() / 1000) : undefined,
      fee: 0,
      pnl: position.pnl ?? calcPnl(position, livePrice),
      reason: position.open_reason ?? position.close_reason ?? "manual sim",
      strategyName: position.strategy_name ?? selectedStrategy?.name ?? "Manual Sim",
      snapshotJson: position.snapshot_json,
      kind: position.side === "short" ? ("open_short" as const) : ("open_long" as const),
      label: position.side === "short" ? "SELL" : "BUY",
      market_id: position.market_id,
    })),
    ...(paperState?.markers ?? []).map((marker) => ({
      id: `marker-${marker.market_id}-${marker.time}-${marker.label}`,
      symbol: selectedSymbol,
      side: marker.side === "short" ? ("SELL" as const) : ("BUY" as const),
      price: marker.price,
      quantity: 0,
      timestamp: Math.floor(new Date(marker.time).getTime() / 1000),
      reason: marker.label,
      strategyName: selectedStrategy?.name ?? "Market Structure",
      kind: marker.kind,
      label: marker.label,
      market_id: marker.market_id,
    })),
  ];
  const marketSignals = marketReport?.signals ?? [];

  const feedbackClass =
    submitState.phase === "submitting"
      ? "is-loading"
      : submitState.phase === "success"
        ? "is-success"
        : submitState.phase === "error"
          ? "is-error"
          : "";

  return (
    <div className="mm-trade-terminal">
      <section className="mm-trade-marketbar">
        <div className="mm-trade-marketbar-main">
          <div className="mm-trade-symbol-row">
            <div>
              <div className="mm-trade-symbol">{selectedMarket?.symbol ?? "BTCUSDT"}</div>
              <div className="mm-trade-symbol-sub">
                Binance 数据已连接
                <span className="mm-trade-symbol-sub-dot" />
                Binance data connected
              </div>
            </div>
            <div className="mm-trade-price-block">
              <div className={`mm-trade-price ${tickerChange >= 0 ? "is-up" : "is-down"}`}>{formatPrice(livePrice)}</div>
              <div className={`mm-trade-change ${tickerChange >= 0 ? "is-up" : "is-down"}`}>
                {tickerChange >= 0 ? "+" : ""}
                {tickerChange.toFixed(2)}%
              </div>
            </div>
          </div>

          <div className="mm-trade-stat-strip">
            <div className="mm-trade-stat">
              <span>24h High</span>
              <strong>{formatPrice(tickerHigh)}</strong>
            </div>
            <div className="mm-trade-stat">
              <span>24h Low</span>
              <strong>{formatPrice(tickerLow)}</strong>
            </div>
            <div className="mm-trade-stat">
              <span>24h Volume</span>
              <strong>{formatCompact(tickerVolume)}</strong>
            </div>
            <div className="mm-trade-stat">
              <span>Last Update</span>
              <strong className="mm-connection">{tickerUpdatedAt}</strong>
            </div>
          </div>
        </div>

        <div className="mm-trade-marketbar-actions">
          <div className="mm-trade-market-switch">
            {markets
              .map((item) => item.symbol)
              .filter((symbol, index, self) => self.indexOf(symbol) === index)
              .map((symbol) => (
                <button
                  key={symbol}
                  type="button"
                  className={`mm-pill ${selectedSymbol === symbol ? "is-active" : ""}`}
                  onClick={() => pickMarket(symbol)}
                >
                  {symbol}
                </button>
              ))}
          </div>

          <div className="mm-trade-interval-switch">
            {INTERVALS.map((interval) => (
              <button
                key={interval}
                type="button"
                className={`mm-pill ${selectedInterval === interval ? "is-active" : ""}`}
                onClick={() => pickTimeframe(interval)}
              >
                {interval}
              </button>
            ))}
          </div>

          <button type="button" className="mm-pill mm-pill-ghost" onClick={() => void refreshState(false)} disabled={isRefreshing}>
            {isRefreshing ? "Refreshing..." : "Refresh"}
          </button>
          <button type="button" className="mm-pill mm-pill-ghost" onClick={() => setDrawerOpen((current) => !current)}>
            Market Structure
          </button>
        </div>
      </section>

      <section className="mm-trade-chart-area">
        <div className="mm-trade-chart-shell">
          <RealtimeKlineChart
            key={`${normalizeSymbol(selectedSymbol)}-${normalizeInterval(selectedInterval)}-${layerResetToken}`}
            initialSymbol={normalizeSymbol(selectedSymbol)}
            initialInterval={normalizeInterval(selectedInterval)}
            tradeMarkers={chartMarkers}
            openPositions={currentPositions}
            showControls={false}
          />
        </div>
        {drawerOpen ? (
          <aside className="mm-trade-drawer">
            <div className="mm-trade-drawer-head">
              <strong>市场结构洞察</strong>
              <button type="button" className="mm-pill mm-pill-ghost" onClick={() => setDrawerOpen(false)}>
                关闭
              </button>
            </div>
            <div className="mm-drawer-cards">
              {marketSignals.length > 0 ? (
                marketSignals.map((signal) => (
                  <article key={signal.agent_type} className="mm-drawer-card">
                    <span>{agentLabel(signal.agent_type)}</span>
                    <strong>{signal.pressure_level}</strong>
                    <p>{signal.summary}</p>
                  </article>
                ))
              ) : (
                <div className="mm-empty-state">当前暂无市场结构洞察。</div>
              )}
            </div>
            <div className="mm-drawer-report">{marketReport?.body ?? marketReport?.headline ?? "Waiting for report..."}</div>
          </aside>
        ) : null}
      </section>

      <section className="mm-trade-order-grid">
        <OrderSideCard
          side="buy"
          title="买入"
          form={buyForm}
          availableBalance={availableBalance}
          livePrice={livePrice}
          status={submitState}
          isSubmitting={isSubmitting}
          feedbackClass={feedbackClass}
          onChange={(patch) => updateSideForm("buy", patch)}
          onQuickAmount={(ratio) => setQuickAmount("buy", ratio)}
          onSubmit={() => void submitAction("buy")}
        />
        <OrderSideCard
          side="sell"
          title="卖出"
          form={sellForm}
          availableBalance={availableBalance}
          livePrice={livePrice}
          status={submitState}
          isSubmitting={isSubmitting}
          feedbackClass={feedbackClass}
          onChange={(patch) => updateSideForm("sell", patch)}
          onQuickAmount={(ratio) => setQuickAmount("sell", ratio)}
          onSubmit={() => void submitAction("sell")}
        />
      </section>

      <section className="mm-trade-summary-grid">
        <SummaryCard title="鐠愶附鍩涢弶鍐抄" value={`${formatPrice(equity)} usdt`} subtitle={`閸欘垳鏁?${formatPrice(availableBalance)} usdt`} />
        <SummaryCard title="濞搭喖濮╅惄鍫滅碍" value={`${formatSigned(unrealizedPnl)} usdt`} subtitle={`閺€鍓佹抄閻?${formatSignedFixed(unrealizedPnlRate)}%`} details={`瀹告彃鐤勯悳?${formatSigned(realizedPnl)} usdt`} valueClass={unrealizedPnl >= 0 ? "mm-positive" : "mm-negative"} />
      </section>

      <section className="mm-trade-bottom">
        <div className="mm-trade-tabs">          {([
            ["positions", "持仓"],
            ["orders", "委托"],
            ["trades", "成交"],
            ["pending", "待处理"],
            ["bot", "Robot"],
          ] as const).map(([key, label]) => (
            <button key={key} type="button" className={`mm-pill ${currentTab === key ? "is-active" : ""}`} onClick={() => setCurrentTab(key)}>
              {label}
            </button>
          ))}
        </div>

        <div className="mm-trade-panel">
          {currentTab === "positions" ? (
            <PositionTable positions={currentPositions} livePrice={livePrice} onAction={closePosition} />
          ) : currentTab === "orders" ? (
            <OrderTable orders={currentOrders} />
          ) : currentTab === "trades" ? (
            <TradeTable trades={historyTrades} />
          ) : currentTab === "pending" ? (
            <OrderTable orders={historyOrders} />
          ) : (
            <div className="mm-empty-state">閺堝搫娅掓禍娲桨閺夊灝绶熼幒銉ュ弳</div>
          )}
        </div>
      </section>

      <div className="mm-trade-footer">
        <span>{tickerStatus === "connected" ? "Binance data connected" : "Connecting to Binance..."}</span>
        <span>Symbol {selectedSymbol}</span>
        <span>Timeframe {selectedInterval}</span>
      </div>

      {(submitState.phase !== "idle" || error) ? (
        <div className={`mm-order-feedback ${feedbackClass}`}>
          <strong>{submitState.side === "buy" ? "买入反馈" : submitState.side === "sell" ? "卖出反馈" : "交易反馈"}</strong>
          <span>{submitState.message || error}</span>
        </div>
      ) : null}
    </div>
  );
}

type OrderSideCardProps = {
  side: Side;
  title: string;
  form: SideOrderForm;
  availableBalance: number;
  livePrice: number;
  status: SubmitState;
  isSubmitting: boolean;
  feedbackClass: string;
  onChange: (patch: Partial<SideOrderForm>) => void;
  onQuickAmount: (ratio: number) => void;
  onSubmit: () => void;
};

function OrderSideCard({
  side,
  form,
  availableBalance,
  livePrice,
  status,
  isSubmitting,
  feedbackClass,
  onChange,
  onQuickAmount,
  onSubmit,
}: OrderSideCardProps) {
  const sideClass = side === "buy" ? "is-buy" : "is-sell";
  const cardTitle = side === "buy" ? "买入 / 开多" : "卖出 / 开空";
  const actionLabel = isSubmitting && status.side === side ? "提交中..." : cardTitle;

  return (
    <article className={`mm-order-card ${sideClass}`}>
      <header className="mm-order-card-head">
        <div>
          <h3>{cardTitle}</h3>
          <p>模拟交易，不涉及真实资金</p>
        </div>
        <span className={`mm-order-badge ${feedbackClass}`}>
          {status.side === side ? status.message || status.phase : side === "buy" ? "Buy" : "Sell"}
        </span>
      </header>

      <div className="mm-order-form">
        <div className="mm-order-kind-row">
          <button type="button" className={`mm-pill ${form.orderKind === "market" ? "is-active" : ""}`} onClick={() => onChange({ orderKind: "market" })}>
            市价
          </button>
          <button type="button" className={`mm-pill ${form.orderKind === "limit" ? "is-active" : ""}`} onClick={() => onChange({ orderKind: "limit" })}>
            限价
          </button>
        </div>

        <label className="mm-field">
          <span>委托价</span>
          <input
            value={form.orderKind === "market" ? formatPrice(livePrice) : form.price}
            onChange={(event) => onChange({ price: event.target.value })}
            readOnly={form.orderKind === "market"}
            inputMode="decimal"
          />
        </label>

        <label className="mm-field">
          <span>金额 / 数量</span>
          <input
            value={form.amount}
            onChange={(event) => onChange({ amount: event.target.value })}
            inputMode="decimal"
            placeholder="usdt"
          />
        </label>

        <div className="mm-order-meta">
          <span>可用余额</span>
          <strong>{formatPrice(availableBalance)} usdt</strong>
        </div>

        <div className="mm-order-split">
          {[0.25, 0.5, 0.75, 1].map((ratio) => (
            <button key={ratio} type="button" className="mm-pill mm-pill-ghost" onClick={() => onQuickAmount(ratio)}>
              {Math.round(ratio * 100)}%
            </button>
          ))}
        </div>

        <label className="mm-check">
          <input
            type="checkbox"
            checked={form.slippage}
            onChange={(event) => onChange({ slippage: event.target.checked })}
          />
          <span>滑点保护</span>
        </label>

        <button
          type="button"
          className={`mm-action-btn ${sideClass} ${isSubmitting && status.side === side ? "is-loading" : ""} ${status.side === side ? feedbackClass : ""}`}
          onClick={onSubmit}
          disabled={isSubmitting}
        >
          {actionLabel}
        </button>

        <div className="mm-order-feedback-inline">
          <span>成交额 {formatPrice(toNumber(form.amount))} usdt</span>
          <span>参考价 {formatPrice(livePrice)}</span>
        </div>
      </div>
    </article>
  );
}

function SummaryCard({ title, value, subtitle, details, valueClass }: { title: string; value: string; subtitle: string; details?: string; valueClass?: string }) {
  return (
    <article className="mm-summary-card">
      <span>{title}</span>
      <strong className={valueClass}>{value}</strong>
      <p>{subtitle}</p>
      {details ? <p>{details}</p> : null}
    </article>
  );
}

function PositionTable({
  positions,
  livePrice,
  onAction,
}: {
  positions: PaperPosition[];
  livePrice: number;
  onAction: (position: PaperPosition, reason: "close_position" | "take_profit" | "stop_loss") => Promise<void>;
}) {
  if (positions.length === 0) {
    return <div className="mm-empty-state">当前没有持仓。</div>;
  }

  return (
    <div className="mm-table">
      <div className="mm-table-head">
        <span>时间</span>
        <span>币种</span>
        <span>方向</span>
        <span>开仓价</span>
        <span>现价</span>
        <span>PnL</span>
        <span>收益率</span>
        <span>止盈 / 止损</span>
        <span>操作</span>
      </div>
      {positions.map((position) => {
        const pnl = calcPnl(position, livePrice);
        return (
          <div key={position.id} className="mm-table-row">
            <span>{formatDateTime(position.opened_at)}</span>
            <span>{position.market_symbol}</span>
            <span>{position.side === "short" ? "做空" : "做多"}</span>
            <span>{formatPrice(position.entry_price)}</span>
            <span>{formatPrice(livePrice)}</span>
            <span className={pnl >= 0 ? "mm-positive" : "mm-negative"}>{formatSigned(pnl)} usdt</span>
            <span className={pnl >= 0 ? "mm-positive" : "mm-negative"}>{formatSignedFixed(calcPositionReturnPct(position, livePrice))}%</span>
            <span>
              TP {formatOptionalPrice(position.take_profit_price)} / SL {formatOptionalPrice(position.stop_loss_price)}
            </span>
            <span className="mm-row-actions">
              <button type="button" className="mm-pill mm-pill-ghost" onClick={() => void onAction(position, "close_position")}>平仓</button>
              <button type="button" className="mm-pill mm-pill-ghost" onClick={() => void onAction(position, "take_profit")}>止盈</button>
              <button type="button" className="mm-pill mm-pill-ghost" onClick={() => void onAction(position, "stop_loss")}>止损</button>
            </span>
          </div>
        );
      })}
    </div>
  );
}

function OrderTable({ orders }: { orders: PaperOrder[] }) {
  if (orders.length === 0) {
    return <div className="mm-empty-state">当前没有委托。</div>;
  }
  return (
    <div className="mm-table">
      <div className="mm-table-head">
        <span>时间</span>
        <span>币种</span>
        <span>类型</span>
        <span>方向</span>
        <span>价格</span>
        <span>数量</span>
        <span>状态</span>
      </div>
      {orders.map((order) => (
        <div key={order.id} className="mm-table-row">
          <span>{formatDateTime(order.created_at)}</span>
          <span>{order.market_symbol}</span>
          <span>{order.order_type}</span>
          <span>{order.side === "short" ? "做空" : "做多"}</span>
          <span>{formatPrice(order.price)}</span>
          <span>{order.quantity.toFixed(6)}</span>
          <span>{order.status}</span>
        </div>
      ))}
    </div>
  );
}

function TradeTable({ trades }: { trades: PaperTrade[] }) {
  if (trades.length === 0) {
    return <div className="mm-empty-state">当前没有成交。</div>;
  }
  return (
    <div className="mm-table">
      <div className="mm-table-head">
        <span>时间</span>
        <span>币种</span>
        <span>方向</span>
        <span>价格</span>
        <span>数量</span>
        <span>PnL</span>
        <span>原因</span>
      </div>
      {trades.map((trade) => (
        <div key={trade.id} className="mm-table-row">
          <span>{formatDateTime(trade.created_at)}</span>
          <span>{trade.market_symbol}</span>
          <span>{trade.side === "short" ? "做空" : "做多"}</span>
          <span>{formatPrice(trade.exit_price ?? trade.entry_price)}</span>
          <span>{trade.qty.toFixed(6)}</span>
          <span className={toNumber(trade.pnl) >= 0 ? "mm-positive" : "mm-negative"}>{formatSigned(toNumber(trade.pnl))} usdt</span>
          <span>{extractReason(trade.reason_json)}</span>
        </div>
      ))}
    </div>
  );
}

function calcPnl(position: PaperPosition, price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  return position.side === "short" ? position.qty * (position.entry_price - price) : position.qty * (price - position.entry_price);
}

function filterMarketItems<T extends { market_id: number }>(items: T[], marketId: number): T[] {
  return items.filter((item) => item.market_id === marketId);
}

function filterSymbolItems<T extends { market_symbol: string }>(items: T[], symbol: string): T[] {
  return items.filter((item) => item.market_symbol === symbol);
}

function agentLabel(agentType: string): string {
  if (agentType.includes("trend")) return "Trend Follower";
  if (agentType.includes("contrarian")) return "Contrarian Trader";
  if (agentType.includes("forced")) return "Forced Trader";
  if (agentType.includes("standby")) return "Standby Capital";
  return agentType;
}

function formatPrice(value: number): string {
  if (!Number.isFinite(value)) return "--";
  if (Math.abs(value) >= 1000) return value.toFixed(2);
  if (Math.abs(value) >= 1) return value.toFixed(4);
  return value.toFixed(6);
}

function formatSigned(value: number): string {
  const sign = value >= 0 ? "+" : "";
  return `${sign}${formatPrice(value)}`;
}

function formatSignedFixed(value: number): string {
  if (!Number.isFinite(value)) return "--";
  const sign = value >= 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}`;
}

function calcPositionReturnPct(position: PaperPosition, price: number): number {
  const notional = Math.abs(position.entry_price * position.qty);
  if (!Number.isFinite(price) || price <= 0 || notional <= 0) return 0;
  const pnl = calcPnl(position, price);
  return (pnl / notional) * 100;
}
function formatCompact(value: number): string {
  if (!Number.isFinite(value)) return "--";
  if (Math.abs(value) >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (Math.abs(value) >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (Math.abs(value) >= 1e3) return `${(value / 1e3).toFixed(2)}K`;
  return value.toFixed(2);
}

function formatOptionalPrice(value: number | null): string {
  return value === null ? "--" : formatPrice(value);
}

function extractReason(reasonJson: Record<string, unknown> | null): string {
  if (!reasonJson) return "--";
  const reason = reasonJson.reason ?? reasonJson.note ?? reasonJson.message;
  return typeof reason === "string" && reason.length > 0 ? reason : JSON.stringify(reasonJson);
}

function formatDateTime(value: string | null): string {
  if (!value) return "--";
  const time = new Date(value);
  if (Number.isNaN(time.getTime())) return value;
  return time.toLocaleString("zh-CN", { hour12: false });
}

function toNumber(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function normalizeSymbol(symbol: string): "BTCUSDT" | "ETHUSDT" | "SOLUSDT" {
  if (symbol === "ETHUSDT" || symbol === "SOLUSDT") return symbol;
  return "BTCUSDT";
}

function normalizeInterval(interval: string): "1m" | "15m" | "1h" | "4h" | "1d" {
  if (interval === "1m" || interval === "15m" || interval === "1h" || interval === "4h" || interval === "1d") {
    return interval;
  }
  return "15m";
}







