"use client";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { buildWebSocketUrl, deletePaperMarker, type PaperPosition } from "@/lib/api";

type BinanceSymbol = "BTCUSDT" | "ETHUSDT" | "SOLUSDT";
type BinanceInterval = "1m" | "15m" | "1h" | "4h" | "1d";

type CandlePoint = {
  time: number;
  label: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  isClosed: boolean;
};

type ConnectionStatus = "connecting" | "connected" | "reconnecting" | "error";
type HoverState = {
  index: number;
  candle: CandlePoint;
  x: number;
  y: number;
  price: number;
  tooltipX: number;
  tooltipY: number;
  tooltipAnchor: "left" | "right";
};

export type TradeMarker = {
  id?: string;
  symbol?: string;
  side: "BUY" | "SELL" | "long" | "short";
  price: number;
  quantity?: number;
  timestamp?: number;
  time?: string;
  fee?: number;
  pnl?: number;
  reason?: string;
  strategyName?: string;
  snapshotJson?: Record<string, unknown> | null;
  market_id?: number;
  kind?: "open_long" | "open_short" | "close" | "take_profit" | "stop_loss";
  label?: string;
  order_id?: number | null;
  trade_id?: number | null;
};

type MarkerLayout = TradeMarker & {
  x: number;
  y: number;
  labelY: number;
  stemY2: number;
  tooltipX: number;
  tooltipY: number;
  tooltipAnchor: "left" | "right";
  direction: "buy" | "sell";
};

type MarkerClusterLayout = {
  id: string;
  members: MarkerLayout[];
  x: number;
  y: number;
  labelY: number;
  stemY2: number;
  tooltipX: number;
  tooltipY: number;
  tooltipAnchor: "left" | "right";
  direction: "buy" | "sell";
  label: string;
};

type ChartLayerType =
  | "historical_marker"
  | "historical_trade_label"
  | "manual_line"
  | "analysis_label"
  | "temporary_helper_line"
  | "fibonacci_tool"
  | "range_tool"
  | "measurement_tool"
  | "indicator_layer"
  | "current_position_line"
  | "current_order_line"
  | "current_price_line"
  | "grid_background"
  | "crosshair";

type ChartLayerSource =
  | {
      kind: "trade_marker";
      market_id: number;
      order_id?: number | null;
      trade_id?: number | null;
      label?: string;
      price?: number;
    }
  | {
      kind: "trade_card";
      market_id: number;
      marker_key: string;
      label?: string;
      price?: number;
    }
  | {
      kind: "position_line";
      market_id: number;
      position_id: number;
      side: string;
      entry_price: number;
    }
  | {
      kind: "derived_tool";
      market_id?: number | null;
      tool: ChartLayerType;
      note?: string;
    }
  | {
      kind: "custom_tool";
      market_id?: number | null;
      tool: "manual_line" | "range_tool" | "measurement_tool" | "fibonacci_tool";
      start: { x: number; y: number; time: number; price: number };
      end: { x: number; y: number; time: number; price: number };
      note?: string;
    }
  | {
      kind: "system";
      name: "current_price_line" | "grid_background" | "crosshair";
      market_id?: number | null;
    };

type ChartLayerRegistryItem = {
  id: string;
  type: ChartLayerType;
  createdAt: string;
  source: ChartLayerSource;
  removable: boolean;
};

type ChartToolMode = "none" | "manual_line" | "range_tool" | "measurement_tool" | "fibonacci_tool";

type ChartPoint = {
  x: number;
  y: number;
  time: number;
  price: number;
  snapLabel?: string;
};

type DraftToolState = {
  mode: Exclude<ChartToolMode, "none">;
  start: ChartPoint;
  end: ChartPoint;
};

type ToolEditState = {
  id: string;
  endpoint: "start" | "end" | "move";
  anchor: ChartPoint;
  original: {
    start: ChartPoint;
    end: ChartPoint;
  };
};

const CLEARABLE_LAYER_TYPES: ChartLayerType[] = [
  "historical_marker",
  "historical_trade_label",
  "manual_line",
  "analysis_label",
  "temporary_helper_line",
  "fibonacci_tool",
  "range_tool",
  "measurement_tool",
  "indicator_layer",
];

type RealtimeKlineChartProps = {
  initialSymbol?: BinanceSymbol;
  initialInterval?: BinanceInterval;
  tradeMarkers?: TradeMarker[];
  openPositions?: PaperPosition[];
  showControls?: boolean;
  refreshTick?: number;
};

export type KlineChartPlotHandle = {
  clearChart: () => void;
};

const APP_BUILD_TAG = "2026.06.19-2";

const SUPPORTED_SYMBOLS: BinanceSymbol[] = ["BTCUSDT", "ETHUSDT", "SOLUSDT"];
const SUPPORTED_INTERVALS: BinanceInterval[] = ["1m", "15m", "1h", "4h", "1d"];

const EMPTY_CANDLES: CandlePoint[] = [];

export function RealtimeKlineChart(props: RealtimeKlineChartProps) {
  const chartPlotRef = useRef<KlineChartPlotHandle | null>(null);
  const {
    initialSymbol = "BTCUSDT",
    initialInterval = "15m",
    tradeMarkers = [],
    openPositions = [],
    showControls = true,

  } = props;
  const [symbol, setSymbol] = useState<BinanceSymbol>(initialSymbol);
  const [interval, setInterval] = useState<BinanceInterval>(initialInterval);
  const [candles, setCandles] = useState<CandlePoint[]>(EMPTY_CANDLES);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [lastUpdated, setLastUpdated] = useState<string>("--:--:--");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const scrollViewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewCount, setViewCount] = useState(180);
  const [isFollowingLatest, setIsFollowingLatest] = useState(true);
  const reconnectTimer = useRef<number | null>(null);
  const retryCount = useRef(0);
  const activeSocket = useRef<WebSocket | null>(null);
  const latestOpenTime = useRef<number | null>(null);
  const followTailRef = useRef(true);
  const dragStateRef = useRef<{ startX: number; startScrollLeft: number; pointerId: number } | null>(null);

  const latest = candles[candles.length - 1] ?? null;
  const visibleCandles = candles.slice(-180);
  const firstVisible = visibleCandles[0] ?? null;
  const changePct =
    firstVisible && latest ? ((latest.close - firstVisible.open) / Math.max(firstVisible.open, 1e-9)) * 100 : 0;
  const totalCandles = candles.length;
  const zoomWindow = Math.max(120, Math.min(viewCount, 320));
  const step = clamp(1280 / Math.max(zoomWindow, 1), 4, 18);
  const candleWidth = clamp(step * 0.58, 3, 10);
  const leftPadding = 44;
  const rightPadding = clamp(104 + Math.floor(zoomWindow / 4), 104, 180);
  const plotWidth = Math.max(1280, leftPadding + totalCandles * step + rightPadding);
  const maxScrollLeft = Math.max(0, plotWidth - viewportWidth);

  const statusLabel = useMemo(() => {
    if (status === "connected") return "Binance data connected";
    if (status === "reconnecting") return "Reconnecting to live data";
    if (status === "error") return "Live data connection error";
    return "Connecting to Binance";
  }, [status]);

  useEffect(() => {
    return () => {
      cleanupSocket();
      clearReconnect();
    };
  }, []);

  useEffect(() => {
    setSymbol(initialSymbol);
  }, [initialSymbol]);

  useEffect(() => {
    setInterval(initialInterval);
  }, [initialInterval]);

  useEffect(() => {
    const el = scrollViewportRef.current;
    if (!el) return;

    const syncSize = () => {
      setViewportWidth(el.clientWidth);
      setScrollLeft(el.scrollLeft);
    };

    syncSize();
    const observer = new ResizeObserver(syncSize);
    observer.observe(el);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = scrollViewportRef.current;
    if (!el) return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();

      if (viewportWidth <= 0) return;

      const rect = el.getBoundingClientRect();
      const cursorX = clamp(event.clientX - rect.left, 0, viewportWidth);
      const anchorLogical = (scrollLeft + cursorX - leftPadding) / Math.max(step, 1e-6);
      const nextViewCount = clamp(viewCount + (event.deltaY > 0 ? 16 : -16), 120, 320);
      const nextStep = clamp(1280 / Math.max(nextViewCount, 1), 4, 18);
      const nextPlotWidth = Math.max(1280, leftPadding + totalCandles * nextStep + rightPadding);
      const nextMaxScroll = Math.max(0, nextPlotWidth - viewportWidth);
      const nextScrollLeft = clamp(leftPadding + anchorLogical * nextStep - cursorX, 0, nextMaxScroll);

      followTailRef.current = nextMaxScroll - nextScrollLeft < 28;
      setIsFollowingLatest(followTailRef.current);
      setViewCount(nextViewCount);
      el.scrollLeft = nextScrollLeft;
      setScrollLeft(nextScrollLeft);
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", handleWheel);
    };
  }, [leftPadding, rightPadding, scrollLeft, step, totalCandles, viewCount, viewportWidth]);

  useEffect(() => {
    cleanupSocket();
    clearReconnect();
    retryCount.current = 0;
    latestOpenTime.current = null;
    setCandles([]);
    setStatus("connecting");
    setErrorMessage("");
    setLastUpdated("--:--:--");

    const abortController = new AbortController();
    let disposed = false;

    const bootstrap = async () => {
      try {
        const history = await loadHistoricalCandles(symbol, interval, abortController.signal);
        if (disposed) return;
        setCandles(history);
        if (history.length > 0) {
          latestOpenTime.current = history[history.length - 1]?.time ?? null;
          setLastUpdated(formatClock(history[history.length - 1]?.time ?? Date.now()));
        }
        connectStream();
      } catch (error) {
        if (disposed) return;
        const message = error instanceof Error ? error.message : "Failed to load historical candles";
        setStatus("error");
        setErrorMessage(message);
      }
    };

    const connectStream = () => {
      const streamUrl = buildWebSocketUrl(`/ws/binance/kline/${symbol}/${interval}`);
      const socket = new WebSocket(streamUrl);
      activeSocket.current = socket;

      socket.onopen = () => {
        if (disposed) return;
        clearReconnect();
        retryCount.current = 0;
        setStatus("connected");
        setErrorMessage("");
      };

      socket.onmessage = (event) => {
        if (disposed) return;
        try {
          const payload = JSON.parse(event.data) as { k?: Record<string, unknown> };
          const kline = payload.k;
          if (!kline) return;
          const candle = normalizeBinanceKline(kline);
          if (!candle) return;
          latestOpenTime.current = candle.time;
          setCandles((current) => upsertCandles(current, candle));
          setLastUpdated(formatClock(candle.time));
          setStatus("connected");
        } catch (error) {
          if (!disposed) {
            setStatus("error");
            setErrorMessage(error instanceof Error ? error.message : "Failed to parse live data");
          }
        }
      };

      socket.onerror = () => {
        if (disposed) return;
        setStatus("error");
        setErrorMessage("Binance WebSocket connection error");
      };

      socket.onclose = () => {
        if (disposed) return;
        scheduleReconnect(connectStream);
      };
    };

    void bootstrap();

    return () => {
      disposed = true;
      abortController.abort();
      cleanupSocket();
      clearReconnect();
    };
  }, [symbol, interval]);

  useEffect(() => {
    const el = scrollViewportRef.current;
    if (!el) return;

    if (followTailRef.current) {
      el.scrollLeft = maxScrollLeft;
      setScrollLeft(maxScrollLeft);
      setIsFollowingLatest(true);
    } else if (el.scrollLeft > maxScrollLeft) {
      el.scrollLeft = maxScrollLeft;
      setScrollLeft(maxScrollLeft);
    }
  }, [maxScrollLeft, candles.length, interval, symbol, viewCount]);

  function cleanupSocket() {
    activeSocket.current?.close();
    activeSocket.current = null;
  }

  function clearReconnect() {
    if (reconnectTimer.current != null) {
      window.clearTimeout(reconnectTimer.current);
      reconnectTimer.current = null;
    }
  }

  function scheduleReconnect(connect: () => void) {
    const attempt = retryCount.current + 1;
    retryCount.current = attempt;
    const delay = Math.min(16000, 1000 * 2 ** Math.max(attempt - 1, 0));
    setStatus("reconnecting");
    reconnectTimer.current = window.setTimeout(() => {
      connect();
    }, delay);
  }

  return (
    <div className="mm-kline-card mm-surface">
      <div className="mm-kline-toolbar">
        <div className="mm-kline-toolbar-info">
          <div className="mm-kline-label">Realtime K-line</div>
          <div className="mm-kline-meta">
            {symbol} 璺?{interval}
          </div>
          <div className="mm-kline-status">
            <span className={`mm-status-dot is-${status}`} />
            <span>{statusLabel}</span>
            <span className="mm-kline-status-time">鏈€鍚庢洿鏂帮細{lastUpdated}</span>
            <span className="mm-kline-build-tag">Build {APP_BUILD_TAG}</span>
          </div>
          {errorMessage ? <div className="mm-kline-error">{errorMessage}</div> : null}
        </div>

        <div className="mm-kline-toolbar-actions">
          {showControls ? (
            <>
              <div className="mm-kline-picker-group">
                <div className="mm-picker-label">Symbol</div>
                <div className="mm-market-picker" role="tablist" aria-label="Switch symbol">
                  {SUPPORTED_SYMBOLS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      className={`mm-market-pill ${item === symbol ? "is-active" : ""}`}
                      aria-pressed={item === symbol}
                      onClick={() => setSymbol(item)}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mm-kline-picker-group">
                <div className="mm-picker-label">Interval</div>
                <div className="mm-market-picker" role="tablist" aria-label="Switch interval">
                  {SUPPORTED_INTERVALS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      className={`mm-market-pill ${item === interval ? "is-active" : ""}`}
                      aria-pressed={item === interval}
                      onClick={() => setInterval(item)}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : null}
          <button
            type="button"
            className="mm-kline-toolbar-clear"
            onClick={() => {
              const confirmed = window.confirm("确定清理图表上的所有历史标记、分析标签和辅助线吗？当前K线和持仓订单不会删除。");
              if (!confirmed) {
                return;
              }
              chartPlotRef.current?.clearChart();
            }}
          >
            娓呯悊鍥捐〃
          </button>
        </div>
      </div>

      <div className="mm-kline-topline">
        <span>鏈€鏂?{latest ? latest.close.toFixed(2) : "--"}</span>
        <span className={changePct >= 0 ? "mm-positive" : "mm-negative"}>
          {latest ? `${changePct >= 0 ? "+" : ""}${changePct.toFixed(2)}%` : "--"}
        </span>
        <span>{candles.length > 0 ? `鍘嗗彶K绾?${candles.length}` : "绛夊緟 Binance 鍘嗗彶鏁版嵁"}</span>
        <div className="mm-kline-zoom-controls">
          <span className="mm-kline-zoom-label">缂╂斁 {viewCount}</span>
          <button type="button" className="mm-kline-zoom-btn" onClick={() => setViewCount((current) => clamp(current + 16, 120, 320))}>
            +
          </button>
          <button type="button" className="mm-kline-zoom-btn" onClick={() => setViewCount((current) => clamp(current - 16, 120, 320))}>
            +
          </button>
          <button type="button" className="mm-kline-zoom-btn is-secondary" onClick={() => setViewCount(180)}>
            +
          </button>
        </div>
      </div>

      <div className="mm-kline-stage">
        {candles.length === 0 && status !== "connected" ? (
          <div className="mm-empty-state">
            <div className="mm-empty-title">实时数据未连接</div>
            <div className="mm-empty-copy">此页面不使用模拟K线，请等待 Binance 历史数据和 WebSocket 重新连接。</div>
          </div>
        ) : (
          <>
            <div
              className="mm-kline-scroll"
              ref={scrollViewportRef}
              onScroll={(event) => {
                const el = event.currentTarget;
                setScrollLeft(el.scrollLeft);
                const following = el.scrollWidth - el.clientWidth - el.scrollLeft < 28;
                followTailRef.current = following;
                setIsFollowingLatest(following);
              }}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                const el = scrollViewportRef.current;
                if (!el) return;
                event.preventDefault();
                dragStateRef.current = {
                  startX: event.clientX,
                  startScrollLeft: el.scrollLeft,
                  pointerId: event.pointerId,
                };
                followTailRef.current = false;
                setIsFollowingLatest(false);
                el.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                const drag = dragStateRef.current;
                const el = scrollViewportRef.current;
                if (!drag || !el) return;
                event.preventDefault();
                const nextScrollLeft = clamp(drag.startScrollLeft - (event.clientX - drag.startX), 0, maxScrollLeft);
                el.scrollLeft = nextScrollLeft;
                setScrollLeft(nextScrollLeft);
              }}
              onPointerUp={(event) => {
                const drag = dragStateRef.current;
                const el = scrollViewportRef.current;
                if (drag && el) {
                  try {
                    el.releasePointerCapture(drag.pointerId);
                  } catch {
                    // ignore capture release errors
                  }
                }
                dragStateRef.current = null;
                const currentScrollLeft = el?.scrollLeft ?? 0;
                const following = maxScrollLeft - currentScrollLeft < 28;
                followTailRef.current = following;
                setIsFollowingLatest(following);
              }}
              onPointerCancel={() => {
                dragStateRef.current = null;
              }}
            >
              <KlineChartPlot
                ref={chartPlotRef}
                candles={candles}
                tradeMarkers={tradeMarkers}
                openPositions={openPositions}
                scrollLeft={scrollLeft}
                viewportWidth={viewportWidth}
                viewCount={viewCount}
              />
            </div>
            <KlinePriceAxis candles={candles} openPositions={openPositions} scrollLeft={scrollLeft} viewportWidth={viewportWidth} viewCount={viewCount} />
          </>
        )}
        {!isFollowingLatest && candles.length > 0 ? (
          <button
            type="button"
            className="mm-kline-follow-btn"
            onClick={() => {
              const el = scrollViewportRef.current;
              if (!el) return;
              const nextScrollLeft = maxScrollLeft;
              el.scrollLeft = nextScrollLeft;
              setScrollLeft(nextScrollLeft);
              followTailRef.current = true;
              setIsFollowingLatest(true);
            }}
          >
            回到最新          </button>
        ) : null}
      </div>
    </div>
  );
}

const KlineChartPlot = forwardRef<KlineChartPlotHandle, {
  candles: CandlePoint[];
  tradeMarkers: TradeMarker[];
  openPositions: PaperPosition[];
  scrollLeft: number;
  viewportWidth: number;
  viewCount: number;
}>(function KlineChartPlot({
  candles,
  tradeMarkers,
  openPositions,
  scrollLeft,
  viewportWidth,
  viewCount,
}, ref) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverState, setHoverState] = useState<HoverState | null>(null);
  const [hoverTradeMarker, setHoverTradeMarker] = useState<MarkerLayout | null>(null);
  const [selectedTradeMarkerId, setSelectedTradeMarkerId] = useState<string | null>(null);
  const [selectedPositionId, setSelectedPositionId] = useState<number | null>(null);
  const [selectedTradeClusterId, setSelectedTradeClusterId] = useState<string | null>(null);
  const [hiddenLayerKeys, setHiddenLayerKeys] = useState<string[]>([]);
  const [chartLayerRegistry, setChartLayerRegistry] = useState<ChartLayerRegistryItem[]>([]);
  const [toolMode, setToolMode] = useState<ChartToolMode>("none");
  const [draftTool, setDraftTool] = useState<DraftToolState | null>(null);
  const [selectedCustomToolId, setSelectedCustomToolId] = useState<string | null>(null);
  const [editingTool, setEditingTool] = useState<ToolEditState | null>(null);
  const [editingCursorPoint, setEditingCursorPoint] = useState<ChartPoint | null>(null);
  const toolIdRef = useRef(0);

  const axisWidth = 84;
  const height = 560;
  const chartTop = 34;
  const chartBottom = 88;
  const volumeBottom = 112;
  const chartHeight = height - chartTop - chartBottom;
  const volumeHeight = volumeBottom - 30;
  const tooltipWidth = 214;
  const tooltipHeight = 142;

  const latest = candles[candles.length - 1] ?? null;
  const totalCandles = candles.length;
  const zoomWindow = Math.max(120, Math.min(viewCount, 320));
  const step = clamp(1280 / Math.max(zoomWindow, 1), 4, 18);
  const candleWidth = clamp(step * 0.58, 3, 10);
  const leftPadding = 44;
  const rightPadding = clamp(104 + Math.floor(zoomWindow / 4), 104, 180);
  const plotWidth = Math.max(1280, leftPadding + totalCandles * step + rightPadding);
  const plotLeft = leftPadding;
  const plotRight = plotWidth - rightPadding;
  const plotBottom = height - volumeBottom;
  const visibleStart = Math.max(0, Math.floor((scrollLeft - leftPadding) / Math.max(step, 1e-6)) - 2);
  const visibleEnd = Math.min(candles.length - 1, Math.ceil((scrollLeft + viewportWidth - leftPadding) / Math.max(step, 1e-6)) + 2);
  const scaleCandles = candles.slice(Math.max(0, visibleStart), visibleEnd + 1);
  const scaleSource = scaleCandles.length > 0 ? scaleCandles : candles.slice(-180);
  const rangePrices = [
    ...scaleSource.flatMap((item) => [item.high, item.low]),
    latest?.close,
    ...openPositions.flatMap((position) => {
      const prices = [position.entry_price];
      if (position.take_profit_price != null) prices.push(position.take_profit_price);
      if (position.stop_loss_price != null) prices.push(position.stop_loss_price);
      return prices;
    }),
  ].filter((value): value is number => Number.isFinite(value as number));
  const rawHigh = rangePrices.length > 0 ? Math.max(...rangePrices) : latest?.close + 0;
  const rawLow = rangePrices.length > 0 ? Math.min(...rangePrices) : latest?.close + 0;
  const rawRange = Math.max(rawHigh - rawLow, 1e-6);
  const padding = Math.max(rawRange * 0.24, (latest?.close + 1) * 0.008, 1.5);
  const maxPrice = rawHigh + padding;
  const minPrice = rawLow - padding;
  const range = Math.max(maxPrice - minPrice, 1e-6);
  const priceToY = (price: number) => chartTop + ((maxPrice - price) / range) * chartHeight;
  const yToPrice = (y: number) => maxPrice - ((clamp(y, chartTop, chartTop + chartHeight) - chartTop) / chartHeight) * range;
  const priceTicks = Array.from({ length: 6 }).map((_, index) => minPrice + ((maxPrice - minPrice) / 5) * (5 - index));
  const timeTicks = buildTimeTicks(candles, plotWidth, candleWidth, Math.max(step - candleWidth, 1), leftPadding);
  const currentPriceY = latest ? priceToY(latest.close) : null;
  const emaFast = useMemo(() => buildEmaSeries(candles, 20), [candles]);
  const emaSlow = useMemo(() => buildEmaSeries(candles, 60), [candles]);
  const visibleWindow = useMemo(() => candles.slice(Math.max(0, visibleStart), visibleEnd + 1), [candles, visibleEnd, visibleStart]);
  const swingWindow = visibleWindow.length > 0 ? visibleWindow : candles.slice(-120);
  const swingHigh = swingWindow.length > 0 ? Math.max(...swingWindow.map((item) => item.high)) : null;
  const swingLow = swingWindow.length > 0 ? Math.min(...swingWindow.map((item) => item.low)) : null;
  const fibLevels = useMemo(() => {
    if (swingHigh == null || swingLow == null || swingHigh <= swingLow) {
      return [];
    }
    const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786];
    return levels.map((ratio) => {
      const price = swingHigh - (swingHigh - swingLow) * ratio;
      return {
        ratio,
        price,
        y: priceToY(price),
      };
    });
  }, [priceToY, swingHigh, swingLow]);
  const analysisLabel = useMemo(() => {
    const fast = emaFast.at(-1)?.value ?? null;
    const slow = emaSlow.at(-1)?.value ?? null;
    if (fast == null || slow == null || latest == null) {
      return {
        title: "甯傚満缁撴瀯",
        subtitle: "绛夊緟瓒冲 K 绾胯绠楃粨鏋勫眰",
        tone: "neutral" as const,
      };
    }
    if (fast > slow && latest.close >= fast) {
      return {
        title: "瓒嬪娍杩借釜",
        subtitle: "EMA 多头排列，价格位于快线上方",
        tone: "up" as const,
      };
    }
    if (fast < slow && latest.close <= fast) {
      return {
        title: "閫嗗娍瑙傚療",
        subtitle: "EMA 绌哄ご鎺掑垪锛屽弽寮规湭纭",
        tone: "down" as const,
      };
    }
    return {
      title: "闇囪崱鏁寸悊",
      subtitle: "蹇參绾挎帴杩戯紝绛夊緟鏇存槑纭殑鏂瑰悜",
      tone: "neutral" as const,
    };
  }, [emaFast, emaSlow, latest]);
  const measurementText = useMemo(() => {
    if (swingHigh == null || swingLow == null) {
      return "--";
    }
    const span = swingHigh - swingLow;
    return `${formatPrice(span)} / ${((span / Math.max(swingLow, 1e-9)) * 100).toFixed(2)}%`;
  }, [swingHigh, swingLow]);

  const positionLayouts = useMemo(
    () =>
      openPositions
        .map((position) => {
          if (!Number.isFinite(position.entry_price) || position.entry_price <= 0) return null;
          const takeProfitY =
            position.take_profit_price != null && Number.isFinite(position.take_profit_price)
              ? priceToY(Number(position.take_profit_price))
              : null;
          const stopLossY =
            position.stop_loss_price != null && Number.isFinite(position.stop_loss_price)
              ? priceToY(Number(position.stop_loss_price))
              : null;
          return {
            position,
            y: priceToY(position.entry_price),
            takeProfitY,
            stopLossY,
            pnl: latest ? calcPnl(position, latest.close) : 0,
            pct: latest ? calcPositionReturnPct(position, latest.close) : 0,
          };
        })
        .filter((item): item is {
          position: PaperPosition;
          y: number;
          takeProfitY: number | null;
          stopLossY: number | null;
          pnl: number;
          pct: number;
        } => item !== null),
    [latest, openPositions, priceToY],
  );
  const visiblePositionLayouts = useMemo(
    () => positionLayouts.filter((item) => !hiddenLayerKeys.includes(positionLayerKey(item.position.id))),
    [hiddenLayerKeys, positionLayouts],
  );
  const candleLayouts = useMemo(
    () =>
      candles.map((candle, index) => {
        const x = leftPadding + index * step;
        return { candle, index, x, centerX: x + candleWidth / 2 };
      }),
    [candleWidth, candles, leftPadding, step],
  );
  const markerLayouts = useMemo(
    () =>
      tradeMarkers
        .map((marker) => {
          if (candleLayouts.length === 0 || candles.length === 0) return null;
          const markerTime = getMarkerTimestamp(marker);
          if (!Number.isFinite(markerTime) || marker.price <= 0) return null;
          const x = timeToX(markerTime, candles, candleLayouts, plotLeft, plotRight);
          const y = priceToY(marker.price);
          if (x < plotLeft - 8 || x > plotRight + 8 || y < chartTop - 8 || y > plotBottom + 8) return null;
          const direction = normalizeMarkerDirection(marker.side);
          const tooltipAnchor = x > plotWidth * 0.72 ? "left" : "right";
          const tooltipX = tooltipAnchor === "right" ? clamp(x + 12, 12, plotWidth - 272) : clamp(x - 272, 12, plotWidth - 272);
          const tooltipY = clamp(direction === "buy" ? y - 158 : y + 14, chartTop + 6, plotBottom - 160);
          return {
            ...marker,
            x,
            y,
            tooltipAnchor,
            tooltipX,
            tooltipY,
            labelY: direction === "buy" ? clamp(y + 24, chartTop + 12, plotBottom - 12) : clamp(y - 34, chartTop + 12, plotBottom - 12),
            stemY2: direction === "buy" ? clamp(y + 14, chartTop + 8, plotBottom - 8) : clamp(y - 14, chartTop + 8, plotBottom - 8),
            direction,
            marker,
          };
        })
        .filter((item): item is TradeMarker & {
          x: number;
          y: number;
          tooltipAnchor: "left" | "right";
          tooltipX: number;
          tooltipY: number;
          labelY: number;
          stemY2: number;
          direction: "buy" | "sell";
          marker: TradeMarker;
        } => item !== null),
    [candles, candleLayouts, plotBottom, plotLeft, plotRight, plotWidth, priceToY, tradeMarkers],
  );
  const visibleMarkerLayouts = useMemo(
    () => markerLayouts.filter((item) => !hiddenLayerKeys.includes(tradeLayerKey(item))),
    [hiddenLayerKeys, markerLayouts],
  );
  const clusteredTradeMarkers = useMemo(() => groupMarkerLayouts(visibleMarkerLayouts), [visibleMarkerLayouts]);
  const selectedTradeMarker = useMemo(
    () => (selectedTradeMarkerId ? visibleMarkerLayouts.find((item) => markerKey(item) === selectedTradeMarkerId) ?? null : null),
    [selectedTradeMarkerId, visibleMarkerLayouts],
  );
  const selectedPositionLayout = useMemo(
    () => (selectedPositionId != null ? visiblePositionLayouts.find((item) => item.position.id === selectedPositionId) ?? null : null),
    [selectedPositionId, visiblePositionLayouts],
  );
  const selectedCustomTool = useMemo(
    () => chartLayerRegistry.find((item) => item.id === selectedCustomToolId && item.source.kind === "custom_tool") ?? null,
    [chartLayerRegistry, selectedCustomToolId],
  );
  const editingCustomTool = useMemo(
    () => (editingTool ? chartLayerRegistry.find((item) => item.id === editingTool.id && item.source.kind === "custom_tool") ?? null : null),
    [chartLayerRegistry, editingTool],
  );
  const editingToolPreview = useMemo(() => {
    if (!editingTool || !editingCustomTool || editingCustomTool.source.kind !== "custom_tool") {
      return null;
    }
    const point = editingCursorPoint ?? editingTool.anchor;
    const start = editingCustomTool.source.start;
    const end = editingCustomTool.source.end;
    const deltaPrice = end.price - start.price;
    const deltaPct = (deltaPrice / Math.max(start.price, 1e-9)) * 100;
    return {
      point,
      title: editingTool.endpoint === "move" ? "鏁翠綋绉诲姩" : `缂栬緫${editingTool.endpoint === "start" ? "璧风偣" : "缁堢偣"}`,
      deltaPrice,
      deltaPct,
      snapLabel: point?.snapLabel ?? null,
      startPrice: start.price,
      endPrice: end.price,
      spanBars: Math.abs(end.time - start.time),
    };
  }, [editingCursorPoint, editingCustomTool, editingTool]);
  const hoverPositionSummary = hoverState ? summarizeOpenPositions(openPositions, hoverState.price) : null;
  const customToolLayers = chartLayerRegistry.filter((item) => item.source.kind === "custom_tool");

  useImperativeHandle(ref, () => ({
    clearChart: () => {
      clearChartLayersByType(CLEARABLE_LAYER_TYPES);
    },
  }), [chartLayerRegistry]);

  useEffect(() => {
    setChartLayerRegistry((current) => {
      const next = [...current];
      const ensure = (item: ChartLayerRegistryItem) => {
        if (!next.some((entry) => entry.id === item.id)) {
          next.push(item);
        }
      };

      tradeMarkers.forEach((marker) => {
        ensure({
          id: tradeLayerKey(marker),
          type: "historical_marker",
          createdAt: marker.time ?? new Date(getMarkerTimestamp(marker) || Date.now()).toISOString(),
          source: {
            kind: "trade_marker",
            market_id: marker.market_id ?? 0,
            order_id: marker.order_id ?? null,
            trade_id: marker.trade_id ?? null,
            label: marker.label,
            price: marker.price,
          },
          removable: true,
        });
      });

      openPositions.forEach((position) => {
        ensure({
          id: positionLayerKey(position.id),
          type: "current_position_line",
          createdAt: position.opened_at ? new Date(position.opened_at).toISOString() : new Date().toISOString(),
          source: {
            kind: "position_line",
            market_id: position.market_id,
            position_id: position.id,
            side: position.side,
            entry_price: position.entry_price,
          },
          removable: false,
        });
      });

      ensure({
        id: "grid-background",
        type: "grid_background",
        createdAt: "system",
        source: { kind: "system", name: "grid_background" },
        removable: false,
      });
      ensure({
        id: "current-price-line",
        type: "current_price_line",
        createdAt: "system",
        source: { kind: "system", name: "current_price_line" },
        removable: false,
      });
      ensure({
        id: "crosshair",
        type: "crosshair",
        createdAt: "system",
        source: { kind: "system", name: "crosshair" },
        removable: false,
      });

      return next;
    });
  }, [openPositions, tradeMarkers]);

  useEffect(() => {
    if (selectedTradeMarker) {
      upsertLayer({
        id: tradeCardLayerKey(selectedTradeMarker),
        type: "historical_trade_label",
        createdAt: new Date(getMarkerTimestamp(selectedTradeMarker) || Date.now()).toISOString(),
        source: {
          kind: "trade_card",
          market_id: selectedTradeMarker.market_id ?? 0,
          marker_key: markerKey(selectedTradeMarker),
          label: selectedTradeMarker.label,
          price: selectedTradeMarker.price,
        },
        removable: true,
      });
      return;
    }

    setChartLayerRegistry((current) => current.filter((item) => item.type !== "historical_trade_label"));
  }, [selectedTradeMarker]);

  useEffect(() => {
    setChartLayerRegistry((current) => {
      const next = current.filter((item) => item.type !== "current_order_line");

      positionLayouts.forEach((item) => {
        if (item.position.take_profit_price != null) {
          next.push({
            id: positionTargetLayerKey(item.position.id, "take_profit"),
            type: "current_order_line",
            createdAt: item.position.opened_at ? new Date(item.position.opened_at).toISOString() : new Date().toISOString(),
            source: {
              kind: "position_line",
              market_id: item.position.market_id,
              position_id: item.position.id,
              side: item.position.side,
              entry_price: Number(item.position.take_profit_price),
            },
            removable: false,
          });
        }
        if (item.position.stop_loss_price != null) {
          next.push({
            id: positionTargetLayerKey(item.position.id, "stop_loss"),
            type: "current_order_line",
            createdAt: item.position.opened_at ? new Date(item.position.opened_at).toISOString() : new Date().toISOString(),
            source: {
              kind: "position_line",
              market_id: item.position.market_id,
              position_id: item.position.id,
              side: item.position.side,
              entry_price: Number(item.position.stop_loss_price),
            },
            removable: false,
          });
        }
      });

      return next;
    });
  }, [positionLayouts]);

  useEffect(() => {
    const derivedLayers: ChartLayerRegistryItem[] = [];

    if (emaFast.length > 0) {
      derivedLayers.push({
        id: "indicator:ema20",
        type: "indicator_layer",
        createdAt: new Date(candles[candles.length - 1]?.time ?? Date.now()).toISOString(),
        source: {
          kind: "derived_tool",
          tool: "indicator_layer",
        },
        removable: true,
      });
    }

    if (emaSlow.length > 0) {
      derivedLayers.push({
        id: "indicator:ema60",
        type: "indicator_layer",
        createdAt: new Date(candles[candles.length - 1]?.time ?? Date.now()).toISOString(),
        source: {
          kind: "derived_tool",
          tool: "indicator_layer",
        },
        removable: true,
      });
    }

    if (fibLevels.length > 0) {
      derivedLayers.push({
        id: "tool:fibonacci",
        type: "fibonacci_tool",
        createdAt: new Date(candles[candles.length - 1]?.time ?? Date.now()).toISOString(),
        source: {
          kind: "derived_tool",
          tool: "fibonacci_tool",
        },
        removable: true,
      });
      derivedLayers.push({
        id: "tool:range",
        type: "range_tool",
        createdAt: new Date(candles[candles.length - 1]?.time ?? Date.now()).toISOString(),
        source: {
          kind: "derived_tool",
          tool: "range_tool",
        },
        removable: true,
      });
      derivedLayers.push({
        id: "tool:measurement",
        type: "measurement_tool",
        createdAt: new Date(candles[candles.length - 1]?.time ?? Date.now()).toISOString(),
        source: {
          kind: "derived_tool",
          tool: "measurement_tool",
        },
        removable: true,
      });
    }

    derivedLayers.push({
      id: "analysis:structure",
      type: "analysis_label",
      createdAt: new Date(candles[candles.length - 1]?.time ?? Date.now()).toISOString(),
      source: {
        kind: "derived_tool",
        tool: "analysis_label",
        note: analysisLabel.title,
      },
      removable: true,
    });

    setChartLayerRegistry((current) => {
      const next = current.filter((item) => !derivedLayers.some((layer) => layer.id === item.id));
      for (const layer of derivedLayers) {
        if (!hiddenLayerKeys.includes(layer.id)) {
          next.push(layer);
        }
      }
      return next;
    });
  }, [analysisLabel.title, candles, fibLevels, hiddenLayerKeys, emaFast.length, emaSlow.length]);

  useEffect(() => {
    if (selectedTradeMarkerId && !visibleMarkerLayouts.some((item) => markerKey(item) === selectedTradeMarkerId)) {
      setSelectedTradeMarkerId(null);
    }
    if (selectedTradeClusterId && !clusteredTradeMarkers.some((item) => item.id === selectedTradeClusterId)) {
      setSelectedTradeClusterId(null);
    }
    if (selectedPositionId != null && !visiblePositionLayouts.some((item) => item.position.id === selectedPositionId)) {
      setSelectedPositionId(null);
    }
    if (selectedCustomToolId && !chartLayerRegistry.some((item) => item.id === selectedCustomToolId)) {
      setSelectedCustomToolId(null);
    }
    if (editingTool && !chartLayerRegistry.some((item) => item.id === editingTool.id)) {
      setEditingTool(null);
      setEditingCursorPoint(null);
    }
  }, [chartLayerRegistry, clusteredTradeMarkers, editingTool, selectedCustomToolId, selectedPositionId, selectedTradeClusterId, selectedTradeMarkerId, visibleMarkerLayouts, visiblePositionLayouts]);

  useEffect(() => {
    if (!editingTool) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setEditingTool(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [editingTool]);

  function positionLayerKey(positionId: number): string {
    return `position:${positionId}`;
  }

  function tradeLayerKey(marker: TradeMarker | MarkerLayout): string {
    return `trade:${markerKey(marker)}`;
  }

  function tradeCardLayerKey(marker: TradeMarker | MarkerLayout): string {
    return `trade-card:${markerKey(marker)}`;
  }

  function positionTargetLayerKey(positionId: number, leg: "take_profit" | "stop_loss"): string {
    return `position-target:${positionId}:${leg}`;
  }

  function hideLayer(key: string) {
    setHiddenLayerKeys((current) => (current.includes(key) ? current : [...current, key]));
    setChartLayerRegistry((current) => current.filter((item) => item.id !== key));
  }

  function upsertLayer(item: ChartLayerRegistryItem) {
    setChartLayerRegistry((current) => {
      const next = current.filter((entry) => entry.id !== item.id);
      next.push(item);
      return next;
    });
  }

  function updateCustomToolLayer(id: string, updater: (item: any) => any) {
    setChartLayerRegistry((current) =>
      current.map((item) => {
        if (item.id !== id || item.source.kind !== "custom_tool") {
          return item;
        }
        return updater(item);
      }),
    );
  }

  function clearChartLayersByType(types: ChartLayerType[]) {
    const idsToClear = chartLayerRegistry.filter((item) => item.removable && types.includes(item.type)).map((item) => item.id);
    if (idsToClear.length > 0) {
      setHiddenLayerKeys((current) => {
        const next = new Set(current);
        idsToClear.forEach((id) => next.add(id));
        return Array.from(next);
      });
    }
    setChartLayerRegistry((current) => current.filter((item) => !types.includes(item.type)));
    setSelectedTradeMarkerId(null);
    setSelectedTradeClusterId(null);
    setSelectedPositionId(null);
    setSelectedCustomToolId(null);
    setEditingTool(null);
    setEditingCursorPoint(null);
    setHoverTradeMarker(null);
    setHoverState(null);
    setDraftTool(null);
  }

  function clearAllLayers() {
    clearChartLayersByType(CLEARABLE_LAYER_TYPES);
    setDraftTool(null);
    setToolMode("none");
    setEditingTool(null);
    setEditingCursorPoint(null);
  }

  function clearHover() {
    setHoverState(null);
    setHoverTradeMarker(null);
  }

  function createToolId(mode: Exclude<ChartToolMode, "none">): string {
    toolIdRef.current += 1;
    return `tool:${mode}:${toolIdRef.current}`;
  }

  function getChartPointFromClient(clientX: number, clientY: number): ChartPoint | null {
    const svg = svgRef.current;
    if (!svg || candleLayouts.length === 0) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const scaleX = plotWidth / rect.width;
    const scaleY = height / rect.height;
    const svgX = (clientX - rect.left) * scaleX;
    const svgY = (clientY - rect.top) * scaleY;
    let nearest = candleLayouts[0];
    let nearestDistance = Math.abs(svgX - nearest.centerX);
    for (let index = 1; index < candleLayouts.length; index += 1) {
      const item = candleLayouts[index];
      const distance = Math.abs(svgX - item.centerX);
      if (distance < nearestDistance) {
        nearest = item;
        nearestDistance = distance;
      }
    }
    const cursorY = clamp(svgY, chartTop, chartTop + chartHeight);
    const rawPrice = yToPrice(cursorY);
    const snapCandidates = [
      { label: "开盘", price: nearest.candle.open },
      { label: "最高", price: nearest.candle.high },
      { label: "最低", price: nearest.candle.low },
      { label: "收盘", price: nearest.candle.close },
    ].filter((candidate) => Number.isFinite(candidate.price));
    let snappedPrice = rawPrice;
    let snapLabel: string | undefined;
    let snapDistance = Number.POSITIVE_INFINITY;
    for (const candidate of snapCandidates) {
      const candidateDistance = Math.abs(priceToY(candidate.price) - cursorY);
      if (candidateDistance < snapDistance) {
        snapDistance = candidateDistance;
        snappedPrice = candidate.price;
        snapLabel = candidate.label;
      }
    }
    if (snapDistance > 8) {
      snappedPrice = rawPrice;
      snapLabel = undefined;
    }
    return {
      x: nearest.centerX,
      y: cursorY,
      time: nearest.candle.time,
      price: snappedPrice,
      snapLabel,
    };
  }

  function updateHoverFromClientPoint(clientX: number, clientY: number) {
    const point = getChartPointFromClient(clientX, clientY);
    if (!point) return;
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const tooltipAnchor = point.x > plotWidth * 0.68 ? "left" : "right";
    const tooltipX = tooltipAnchor === "right"
      ? clamp(point.x + 18, 14, plotWidth - tooltipWidth - 14)
      : clamp(point.x - tooltipWidth - 18, 14, plotWidth - tooltipWidth - 14);
    const tooltipY = clamp(point.y - tooltipHeight - 10, 14, plotBottom - tooltipHeight - 10);
    const nearest = candleLayouts.find((item) => item.centerX === point.x) ?? candleLayouts[0];
    setHoverState({ index: nearest.index, candle: nearest.candle, x: point.x, y: point.y, price: point.price, tooltipX, tooltipY, tooltipAnchor });
  }

  function beginToolEdit(id: string, endpoint: "start" | "end", point: ChartPoint) {
    const item = chartLayerRegistry.find((entry) => entry.id === id && entry.source.kind === "custom_tool");
    if (!item || item.source.kind !== "custom_tool") {
      return;
    }
    setSelectedCustomToolId(id);
    setEditingTool({
      id,
      endpoint,
      anchor: point,
      original: {
        start: item.source.start,
        end: item.source.end,
      },
    });
    setEditingCursorPoint(point);
    setToolMode("none");
    setDraftTool(null);
  }

  function beginToolMove(id: string, point: ChartPoint) {
    const item = chartLayerRegistry.find((entry) => entry.id === id && entry.source.kind === "custom_tool");
    if (!item || item.source.kind !== "custom_tool") {
      return;
    }
    setSelectedCustomToolId(id);
    setEditingTool({
      id,
      endpoint: "move",
      anchor: point,
      original: {
        start: item.source.start,
        end: item.source.end,
      },
    });
    setEditingCursorPoint(point);
    setToolMode("none");
    setDraftTool(null);
  }

  function applyToolEditPoint(point: ChartPoint | null) {
    if (!point || !editingTool) {
      return;
    }
    updateCustomToolLayer(editingTool.id, (item) => {
      if (editingTool.endpoint === "move") {
        const deltaX = point.x - editingTool.anchor.x;
        const deltaY = point.y - editingTool.anchor.y;
        const deltaPrice = point.price - editingTool.anchor.price;
        return {
          ...item,
          source: {
            ...item.source,
            start: {
              ...editingTool.original.start,
              x: editingTool.original.start.x + deltaX,
              y: editingTool.original.start.y + deltaY,
              price: editingTool.original.start.price + deltaPrice,
            },
            end: {
              ...editingTool.original.end,
              x: editingTool.original.end.x + deltaX,
              y: editingTool.original.end.y + deltaY,
              price: editingTool.original.end.price + deltaPrice,
            },
          },
        };
      }

      return {
        ...item,
        source: {
          ...item.source,
          start: editingTool.endpoint === "start" ? point : item.source.start,
          end: editingTool.endpoint === "end" ? point : item.source.end,
        },
      };
    });
  }

  function finishToolEdit() {
    setEditingTool(null);
    setEditingCursorPoint(null);
  }

  function handleToolPointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (toolMode === "none" || event.button !== 0 || editingTool) {
      return;
    }
    const point = getChartPointFromClient(event.clientX, event.clientY);
    if (!point) {
      return;
    }
    event.preventDefault();
    setDraftTool({ mode: toolMode, start: point, end: point });
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handleToolPointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    updateHoverFromClientPoint(event.clientX, event.clientY);
    if (editingTool) {
      const point = getChartPointFromClient(event.clientX, event.clientY);
      setEditingCursorPoint(point);
      applyToolEditPoint(point);
      return;
    }
    if (!draftTool) {
      return;
    }
    const point = getChartPointFromClient(event.clientX, event.clientY);
    if (!point) {
      return;
    }
    setDraftTool((current) => (current ? { ...current, end: point } : current));
  }

  function finalizeDraftTool(event: ReactPointerEvent<SVGSVGElement>) {
    if (editingTool) {
      finishToolEdit();
      return;
    }
    const currentDraft = draftTool;
    if (!currentDraft) {
      return;
    }
    const point = getChartPointFromClient(event.clientX, event.clientY);
    if (point) {
      setDraftTool((current) => (current ? { ...current, end: point } : current));
    }

    const endPoint = point ?? currentDraft.end;
    const movedEnough = Math.abs(endPoint.x - currentDraft.start.x) > 4 || Math.abs(endPoint.price - currentDraft.start.price) > 0.0001;
    if (!movedEnough) {
      setDraftTool(null);
      return;
    }

    const layerType = currentDraft.mode;
    const id = createToolId(currentDraft.mode);
    const start = currentDraft.start;
    const end = endPoint;
    const note =
      currentDraft.mode === "measurement_tool"
        ? `${formatPrice(Math.abs(end.price - start.price))} / ${(((Math.abs(end.price - start.price)) / Math.max(start.price, 1e-9)) * 100).toFixed(2)}%`
        : currentDraft.mode === "fibonacci_tool"
          ? "custom fibonacci"
          : currentDraft.mode === "range_tool"
            ? "custom range"
            : "manual line";

    upsertLayer({
      id,
      type: layerType,
      createdAt: new Date(Math.max(start.time, end.time)).toISOString(),
      source: {
        kind: "custom_tool",
        market_id: openPositions[0]?.market_id ?? tradeMarkers[0]?.market_id ?? null,
        tool: layerType,
        start,
        end,
        note,
      },
      removable: true,
    });

    setDraftTool(null);
    setToolMode("none");
    event.currentTarget.releasePointerCapture(event.pointerId);
  }

  return (
    <div className="mm-kline-canvas" style={{ width: plotWidth }}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${plotWidth} ${height}`}
        className="mm-kline-svg"
        role="img"
        aria-label="Binance candlestick chart"
        onPointerDown={handleToolPointerDown}
        onPointerMove={handleToolPointerMove}
        onPointerUp={finalizeDraftTool}
        onPointerCancel={() => setDraftTool(null)}
        onMouseLeave={clearHover}
        onPointerLeave={clearHover}
      >
        {Array.from({ length: 6 }).map((_, index) => {
          const y = chartTop + (chartHeight / 5) * index;
          return <line key={index} x1={plotLeft} x2={plotRight} y1={y} y2={y} className="mm-grid-line" />;
        })}

        {candles.map((candle, index) => {
          const layout = candleLayouts[index];
          const wickTop = priceToY(candle.high);
          const wickBottom = priceToY(candle.low);
          const bodyTop = priceToY(Math.max(candle.open, candle.close));
          const bodyBottom = priceToY(Math.min(candle.open, candle.close));
          const bodyHeight = Math.max(bodyBottom - bodyTop, 3);
          const isUp = candle.close >= candle.open;
          const isHovered = hoverState?.index === index;
          return (
            <g key={candle.time} className={`mm-candle-group ${isHovered ? "is-hovered" : ""}`}>
              <line x1={layout.centerX} x2={layout.centerX} y1={wickTop} y2={wickBottom} className={`mm-wick ${isUp ? "is-up" : "is-down"} ${isHovered ? "is-hovered" : ""}`} />
              <rect x={layout.x} y={bodyTop} width={candleWidth} height={bodyHeight} className={`mm-body ${isUp ? "is-up" : "is-down"} ${isHovered ? "is-hovered" : ""}`} />
            </g>
          );
        })}

        {candles.map((candle, index) => {
          const layout = candleLayouts[index];
          const barHeight = Math.max((candle.volume / estimateVolumeScale(candles)) * volumeHeight, 8);
          const isHovered = hoverState?.index === index;
          return (
            <rect key={`${candle.time}-volume`} x={layout.x} y={height - volumeBottom + (volumeHeight - barHeight)} width={candleWidth} height={barHeight} className={`mm-volume-bar ${candle.close >= candle.open ? "is-up" : "is-down"} ${isHovered ? "is-hovered" : ""}`} />
          );
        })}

        {!hiddenLayerKeys.includes("indicator:ema20") && emaFast.some((item) => item != null) ? (
          <polyline
            className="mm-indicator-line is-fast"
            points={emaFast
              .map((item, index) => (item == null ? null : `${candleLayouts[index]?.centerX ?? 0},${priceToY(item.value)}`))
              .filter((value): value is string => value != null)
              .join(" ")}
          />
        ) : null}

        {!hiddenLayerKeys.includes("indicator:ema60") && emaSlow.some((item) => item != null) ? (
          <polyline
            className="mm-indicator-line is-slow"
            points={emaSlow
              .map((item, index) => (item == null ? null : `${candleLayouts[index]?.centerX ?? 0},${priceToY(item.value)}`))
              .filter((value): value is string => value != null)
              .join(" ")}
          />
        ) : null}

        {!hiddenLayerKeys.includes("tool:fibonacci") && fibLevels.length > 0 ? (
          <g className="mm-fibonacci-layer">
            {fibLevels.map((level) => (
              <g key={`fib-${level.ratio}`}>
                <line x1={plotLeft} x2={plotRight} y1={level.y} y2={level.y} className={`mm-fibonacci-line ${level.ratio === 0.5 ? "is-mid" : ""}`} />
                <rect x={plotRight - 70} y={clamp(level.y - 10, chartTop + 4, plotBottom - 20)} width="64" height="18" rx="6" className="mm-fibonacci-chip" />
                <text x={plotRight - 38} y={clamp(level.y + 3, chartTop + 16, plotBottom - 6)} textAnchor="middle" className="mm-fibonacci-label">
                  {(level.ratio * 100).toFixed(1)}%
                </text>
              </g>
            ))}
          </g>
        ) : null}

        {!hiddenLayerKeys.includes("tool:range") && swingHigh != null && swingLow != null ? (
          <g className="mm-range-layer">
            <line x1={plotLeft} x2={plotRight} y1={priceToY(swingHigh)} y2={priceToY(swingHigh)} className="mm-range-line is-high" />
            <line x1={plotLeft} x2={plotRight} y1={priceToY(swingLow)} y2={priceToY(swingLow)} className="mm-range-line is-low" />
          </g>
        ) : null}

        {!hiddenLayerKeys.includes("analysis:structure") ? (
          <g className="mm-analysis-label">
            <rect x={plotLeft + 12} y={chartTop + 10} width="172" height="46" rx="12" className={`mm-analysis-label-chip is-${analysisLabel.tone}`} />
            <text x={plotLeft + 24} y={chartTop + 28} className="mm-analysis-label-title">
              {analysisLabel.title}
            </text>
            <text x={plotLeft + 24} y={chartTop + 46} className="mm-analysis-label-subtitle">
              {analysisLabel.subtitle}
            </text>
          </g>
        ) : null}

        {!hiddenLayerKeys.includes("tool:measurement") ? (
          <g className="mm-measurement-label">
            <rect x={plotRight - 180} y={chartTop + 10} width="168" height="34" rx="10" className="mm-measurement-chip" />
            <text x={plotRight - 96} y={chartTop + 31} textAnchor="middle" className="mm-measurement-text">
              {measurementText}
            </text>
          </g>
        ) : null}

        {customToolLayers.map((item) =>
          renderCustomToolLayer(item, plotLeft, plotRight, chartTop, plotBottom, priceToY, {
            selected: item.id === selectedCustomToolId,
            editing: editingTool?.id === item.id,
            onSelect: () => setSelectedCustomToolId(item.id),
            onHandleDown: (endpoint, event) => {
              const point = getChartPointFromClient(event.clientX, event.clientY);
              if (point) {
                beginToolEdit(item.id, endpoint, point);
              }
            },
            onMoveDown: (event) => {
              const point = getChartPointFromClient(event.clientX, event.clientY);
              if (point) {
                beginToolMove(item.id, point);
              }
            },
          }),
        )}

        {draftTool ? renderDraftToolLayer(draftTool, plotLeft, plotRight, chartTop, plotBottom, priceToY) : null}

        {visiblePositionLayouts.map((item) => {
          const lineClass = item.position.side === "short" ? "is-short" : "is-long";
          const pnlClass = item.pnl >= 0 ? "is-up" : "is-down";
          const tpClass = item.position.side === "short" ? "is-short" : "is-long";
          const slClass = item.position.side === "short" ? "is-short" : "is-long";
          return (
            <g
              key={`position-${item.position.id}`}
              className={`mm-position-line ${lineClass} ${selectedPositionId === item.position.id ? "is-selected" : ""}`}
              role="button"
              aria-label={`${item.position.market_symbol} position line`}
              onClick={() => setSelectedPositionId(item.position.id)}
            >
              <line x1={plotLeft} x2={plotRight} y1={item.y} y2={item.y} className={`mm-position-line-stroke ${lineClass}`} />
              <circle cx={plotRight - 14} cy={item.y} r="4.5" className={`mm-position-line-dot ${lineClass}`} />
              <rect x={plotRight - 124} y={clamp(item.y - 12, chartTop + 4, plotBottom - 28)} width="118" height="24" rx="7" className={`mm-position-line-chip ${lineClass}`} />
              <text x={plotRight - 65} y={clamp(item.y + 4, chartTop + 18, plotBottom - 10)} textAnchor="middle" className="mm-position-line-label">
                {item.position.side === "long" ? "Long" : "Short"} {item.position.entry_price.toFixed(2)}
              </text>
              <text x={plotRight - 65} y={clamp(item.y + 18, chartTop + 32, plotBottom + 2)} textAnchor="middle" className={`mm-position-line-pnl ${pnlClass}`}>
                {formatSigned(item.pnl)} usdt {item.pct >= 0 ? "+" : ""}{item.pct.toFixed(2)}%
              </text>
              {item.takeProfitY != null ? (
                <g className="mm-position-line-target">
                  <line x1={plotLeft} x2={plotRight} y1={item.takeProfitY} y2={item.takeProfitY} className={`mm-position-line-target-stroke ${tpClass}`} />
                  <text x={plotRight - 12} y={clamp(item.takeProfitY - 6, chartTop + 12, plotBottom - 8)} textAnchor="end" className="mm-position-line-target-label is-up">
                    TP {item.position.take_profit_price?.toFixed(2) + "--"}
                  </text>
                </g>
              ) : null}
              {item.stopLossY != null ? (
                <g className="mm-position-line-target">
                  <line x1={plotLeft} x2={plotRight} y1={item.stopLossY} y2={item.stopLossY} className={`mm-position-line-target-stroke ${slClass} is-down`} />
                  <text x={plotRight - 12} y={clamp(item.stopLossY - 6, chartTop + 12, plotBottom - 8)} textAnchor="end" className="mm-position-line-target-label is-down">
                    SL {item.position.stop_loss_price?.toFixed(2) + "--"}
                  </text>
                </g>
              ) : null}
            </g>
          );
        })}

        {clusteredTradeMarkers.map((group, index) => {
          const isBuy = group.direction === "buy";
          const member = group.members[0];
          const chipHeight = group.members.length > 1 ? 30 : 26;
          const chipWidth = group.members.length > 1 ? 94 : 132;
          const chipX = group.tooltipAnchor === "left" ? group.x - chipWidth - 10 : group.x + 10;
          const chipY = clamp(group.labelY, 10, plotBottom - chipHeight - 10);
          const label = group.members.length > 1 ? `${group.members.length}${isBuy ? "买" : "卖"}` : `${isBuy ? "买" : "卖"} ${member.price.toFixed(2)}`;
          const subtle = group.members.length > 1 ? "聚合" : isBuy ? "买入" : "卖出";
          return (
            <g
              key={`${group.id}-${index}`}
              className={`mm-trade-marker ${isBuy ? "is-buy" : "is-sell"} ${group.members.length > 1 ? "is-cluster" : ""}`}
              onPointerEnter={() => setHoverTradeMarker(member)}
              onPointerLeave={() => setHoverTradeMarker(null)}
              onClick={() => {
                setSelectedTradeMarkerId(markerKey(member));
                setSelectedTradeClusterId(group.members.length > 1 ? group.id : null);
              }}
              role="button"
              aria-label={label}
            >
              <title>{markerTooltipText(member)}</title>
              <circle cx={group.x} cy={group.y} r={group.members.length > 1 ? "7" : "5.5"} className="mm-trade-marker-dot" />
              <line x1={group.x} x2={group.x} y1={group.y} y2={group.stemY2} className="mm-trade-marker-stem" />
              <rect x={chipX} y={chipY} width={chipWidth} height={chipHeight} rx="10" className="mm-trade-marker-chip" />
              <text x={chipX + 12} y={chipY + 18} textAnchor="start" className="mm-trade-marker-label">
                {label}
              </text>
              <text x={chipX + chipWidth - 10} y={chipY + 18} textAnchor="end" className="mm-trade-marker-label is-subtle">
                {subtle}
              </text>
            </g>
          );
        })}

        {selectedTradeMarker && selectedTradeMarker.x >= plotLeft && selectedTradeMarker.x <= plotRight && selectedTradeMarker.y >= chartTop && selectedTradeMarker.y <= plotBottom ? (
          <g className={`mm-selected-trade-line ${selectedTradeMarker.direction}`}>
            <line x1={plotLeft} x2={plotRight} y1={selectedTradeMarker.y} y2={selectedTradeMarker.y} className="mm-selected-trade-line-stroke" />
            <line x1={selectedTradeMarker.x} x2={selectedTradeMarker.x} y1={selectedTradeMarker.y} y2={selectedTradeMarker.stemY2} className="mm-selected-trade-link" />
            <rect x={plotRight - 162} y={clamp(selectedTradeMarker.y - 12, chartTop + 8, plotBottom - 30)} width="156" height="24" rx="8" className="mm-selected-trade-chip" />
            <text x={plotRight - 84} y={clamp(selectedTradeMarker.y + 4, chartTop + 22, plotBottom - 14)} textAnchor="middle" className="mm-selected-trade-label">
              {selectedTradeMarker.direction === "buy" ? "买入" : "卖出"} {selectedTradeMarker.price.toFixed(2)}
            </text>
          </g>
        ) : null}

        {currentPriceY != null && !hoverState ? <line x1={plotLeft} x2={plotRight} y1={currentPriceY} y2={currentPriceY} className="mm-current-price-line" /> : null}

        {hoverState ? (
          <g>
            <line x1={hoverState.x} x2={hoverState.x} y1={chartTop} y2={plotBottom} className="mm-hover-line is-vertical" />
            <line x1={plotLeft} x2={plotRight} y1={hoverState.y} y2={hoverState.y} className="mm-hover-line is-horizontal" />
            <rect x={plotRight - 58} y={hoverState.y - 11} width="58" height="22" rx="6" className="mm-hover-price-chip" />
            <text x={plotRight - 29} y={hoverState.y + 4} textAnchor="middle" className="mm-hover-price-label">
              {hoverState.price.toFixed(2)}
            </text>
            {hoverPositionSummary ? (
              <g>
                <rect x={plotRight - 146} y={clamp(hoverState.y + 14, chartTop + 12, plotBottom - 28)} width="146" height="22" rx="6" className={`mm-hover-pnl-chip ${hoverPositionSummary.pnl >= 0 ? "is-up" : "is-down"}`} />
                <text x={plotRight - 73} y={clamp(hoverState.y + 29, chartTop + 26, plotBottom - 14)} textAnchor="middle" className={`mm-hover-pnl-label ${hoverPositionSummary.pnl >= 0 ? "is-up" : "is-down"}`}>
                  {hoverPositionSummary.label}
                </text>
              </g>
            ) : null}
          </g>
        ) : null}

        {timeTicks.map((tick) => (
          <g key={tick.time}>
            <line x1={tick.x} x2={tick.x} y1={height - 52} y2={height - 46} className="mm-time-tick" />
            <text x={tick.x} y={height - 20} textAnchor="middle" className="mm-axis-label mm-time-axis-label">
              {tick.label}
            </text>
          </g>
        ))}
      </svg>

      {editingToolPreview ? (
        <div
          className="mm-custom-tool-hud"
          style={{
            left: clamp((editingToolPreview.point.x > plotWidth * 0.72 ? editingToolPreview.point.x - 220 : editingToolPreview.point.x + 14), 12, plotWidth - 232),
            top: clamp(editingToolPreview.point.y - 78, 16, height - 154),
          }}
        >
          <div className="mm-custom-tool-hud-head">
            <span>{editingToolPreview.title}</span>
            {editingToolPreview.snapLabel ? <em>鍚搁檮 路 {editingToolPreview.snapLabel}</em> : <em>鑷敱鎷栨嫿</em>}
          </div>
          <strong>
            {formatPrice(editingToolPreview.startPrice)} 鈫?{formatPrice(editingToolPreview.endPrice)}
          </strong>
          <p>
            {formatSigned(editingToolPreview.deltaPrice)} / {editingToolPreview.deltaPct >= 0 ? "+" : ""}
            {editingToolPreview.deltaPct.toFixed(2)}%
          </p>
          <span>时间璺ㄥ害 {formatCompact(editingToolPreview.spanBars)} ms</span>
        </div>
      ) : null}

      <div className="mm-chart-layer-panel">
        <div className="mm-chart-layer-panel-head">
          <div>
            <span className="mm-chart-layer-panel-kicker">图层管理</span>
            <strong>可清除图层</strong>
          </div>
          <div className="mm-chart-toolbar">
            {[
              { key: "manual_line", label: "画线" },
              { key: "range_tool", label: "区间" },
              { key: "measurement_tool", label: "测量" },
              { key: "fibonacci_tool", label: "斐波那契" },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                className={`mm-chart-toolbar-chip ${toolMode === item.key ? "is-active" : ""}`}
                onClick={() => {
                  setToolMode((current) => (current === item.key ? "none" : (item.key as Exclude<ChartToolMode, "none">)));
                  setDraftTool(null);
                }}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              className={`mm-chart-toolbar-chip ${toolMode === "none" ? "is-active" : ""}`}
              onClick={() => {
                setToolMode("none");
                setDraftTool(null);
              }}
            >
              取消
            </button>
          </div>
          <button type="button" className="mm-chart-layer-clear-all" onClick={clearAllLayers}>
            全部清除
          </button>
        </div>
        <div className="mm-chart-layer-panel-body">
          {editingCustomTool && editingCustomTool.source.kind === "custom_tool" ? (
            <div className="mm-chart-layer-panel-card is-editing">
              <div className="mm-chart-layer-panel-card-head">
                <span>编辑中</span>
                <button
                  type="button"
                  className="mm-chart-layer-card-close"
                  aria-label="退出编辑"
                  onClick={finishToolEdit}
                >
                  脳
                </button>
              </div>
              <strong>{editingCustomTool.type === "fibonacci_tool" ? "斐波那契工具" : editingCustomTool.type}</strong>
              <em>拖动图形本体可整体移动，拖动圆点可调整端点，按 Esc 退出。</em>
              <div className="mm-chart-layer-panel-meta">
                <span>{editingCustomTool.source.note ?? "自定义图层"}</span>
              </div>
              <button type="button" className="mm-chart-layer-clear-btn" onClick={finishToolEdit}>
                完成编辑
              </button>
            </div>
          ) : null}
          {selectedCustomTool && selectedCustomTool.source.kind === "custom_tool" ? (
            <div className={`mm-chart-layer-panel-card ${editingTool?.id === selectedCustomTool.id ? "is-muted" : ""}`}>
              <div className="mm-chart-layer-panel-card-head">
                <span>
                  {selectedCustomTool.type === "manual_line"
                    ? "鎵嬪姩画线"
                    : selectedCustomTool.type === "range_tool"
                      ? "区间宸ュ叿"
                      : selectedCustomTool.type === "measurement_tool"
                        ? "测量宸ュ叿"
                        : "斐波那契閭ｅ"}
                </span>
                <button
                  type="button"
                  className="mm-chart-layer-card-delete"
                  aria-label="删除自定义图层"
                  onClick={() => {
                    hideLayer(selectedCustomTool.id);
                    setSelectedCustomToolId(null);
                  }}
                >
                  鍒犻櫎
                </button>
              </div>
              <strong>
                {formatPrice(selectedCustomTool.source.start.price)} 鈫?{formatPrice(selectedCustomTool.source.end.price)}
              </strong>
              <em>
                {formatClock(selectedCustomTool.source.start.time)} / {formatClock(selectedCustomTool.source.end.time)}
              </em>
              <div className="mm-chart-layer-panel-meta">
                <span>{selectedCustomTool.source.note ?? "自定义图层"}</span>
              </div>
              <button
                type="button"
                className="mm-chart-layer-clear-btn"
                onClick={() => {
                  hideLayer(selectedCustomTool.id);
                  setSelectedCustomToolId(null);
                  setToolMode(selectedCustomTool.type as Exclude<ChartToolMode, "none">);
                }}
              >
                閲嶆柊缁樺埗
              </button>
            </div>
          ) : null}
          {selectedPositionLayout ? (
            <div className="mm-chart-layer-panel-card">
              <div className="mm-chart-layer-panel-card-head">
                <span>{selectedPositionLayout.position.market_symbol} 持仓</span>
                <button
                  type="button"
                  className="mm-chart-layer-card-close"
                  aria-label="删除图层"
                  onClick={() => {
                    hideLayer(positionLayerKey(selectedPositionLayout.position.id));
                    setSelectedPositionId(null);
                  }}
                >
                  脳
                </button>
              </div>
              <strong className={selectedPositionLayout.position.side === "short" ? "is-down" : "is-up"}>
                {selectedPositionLayout.position.side === "short" ? "Short" : "Long"} {selectedPositionLayout.position.entry_price.toFixed(2)} usdt
              </strong>
              <em>鐜颁环 {latest ? latest.close.toFixed(2) : "--"} usdt / 娴姩鐩堜簭 {formatSigned(selectedPositionLayout.pnl)} usdt</em>
              <button
                type="button"
                className="mm-chart-layer-clear-btn"
                onClick={() => {
                  hideLayer(positionLayerKey(selectedPositionLayout.position.id));
                  setSelectedPositionId(null);
                }}
              >
                娓呴櫎鍥惧眰
              </button>
            </div>
          ) : selectedTradeMarker ? (
            <div className="mm-chart-layer-panel-card">
              <div className="mm-chart-layer-panel-card-head">
                <span>{normalizeMarkerDirection(selectedTradeMarker.side) === "buy" ? "买入" : "卖出"}</span>
                <button
                  type="button"
                  className="mm-chart-layer-card-delete"
                  aria-label="鍒犻櫎浜ゆ槗鏍囪"
                  onClick={() => {
                    const confirmed = window.confirm("纭畾鍒犻櫎杩欐潯浜ゆ槗鏍囪鍚楋紵");
                    if (!confirmed) {
                      return;
                    }
                    void (async () => {
                      const sourceType = selectedTradeMarker.trade_id != null ? "trade" : "order";
                      const sourceId = selectedTradeMarker.trade_id ?? selectedTradeMarker.order_id;
                      if (sourceId == null) {
                        throw new Error("This marker does not have a deletable source id.");
                      }
                      await deletePaperMarker({
                        source_type: sourceType,
                        source_id: sourceId,
                        market_id: selectedTradeMarker.market_id,
                      });
                      hideLayer(tradeLayerKey(selectedTradeMarker));
                      setSelectedTradeMarkerId(null);
                      setSelectedTradeClusterId(null);
                    })();
                  }}
                >
                  鍒犻櫎
                </button>
              </div>
              <strong className={selectedTradeMarker.direction === "buy" ? "is-up" : "is-down"}>
                {selectedTradeMarker.price.toFixed(2)} usdt
              </strong>
              <em>数量 {selectedTradeMarker.quantity?.toFixed?.(6) + "--"} / 时间 {formatClock(getMarkerTimestamp(selectedTradeMarker) || Date.now())}</em>
              <button
                type="button"
                className="mm-chart-layer-clear-btn"
                onClick={() => {
                  hideLayer(tradeLayerKey(selectedTradeMarker));
                  setSelectedTradeMarkerId(null);
                  setSelectedTradeClusterId(null);
                }}
              >
                鍏抽棴鍗＄墖
              </button>
            </div>
          ) : (
            <>
              {hoverTradeMarker ? (
                <div
                  className={`mm-trade-marker-tooltip is-${hoverTradeMarker.tooltipAnchor}`}
                  style={{ left: hoverTradeMarker.tooltipX, top: hoverTradeMarker.tooltipY }}
                >
                  <div className="mm-trade-marker-tooltip-head">
                    <span>{normalizeMarkerDirection(hoverTradeMarker.side) === "buy" ? "Buy" : "Sell"}</span>
                    <strong>{hoverTradeMarker.price.toFixed(2)}</strong>
                  </div>
                  <div className="mm-trade-marker-tooltip-grid">
                    <div>
                      <span>Time</span>
                      <strong>{formatClock(getMarkerTimestamp(hoverTradeMarker) || Date.now())}</strong>
                    </div>
                    <div>
                      <span>Qty</span>
                      <strong>{hoverTradeMarker.quantity?.toFixed?.(6) + "--"}</strong>
                    </div>
                    <div>
                      <span>Fee</span>
                      <strong>{hoverTradeMarker.fee != null ? formatSigned(hoverTradeMarker.fee) : "--"}</strong>
                    </div>
                    <div>
                      <span>PnL</span>
                      <strong className={hoverTradeMarker.pnl != null && hoverTradeMarker.pnl >= 0 ? "is-up" : "is-down"}>
                        {hoverTradeMarker.pnl != null ? `${formatSigned(hoverTradeMarker.pnl)} usdt` : "--"}
                      </strong>
                    </div>
                  </div>
                  <div className="mm-trade-marker-tooltip-copy">
                    <div>
                      <span>Reason</span>
                      <strong>{hoverTradeMarker.reason + "--"}</strong>
                    </div>
                    <div>
                      <span>Strategy</span>
                      <strong>{hoverTradeMarker.strategyName + "--"}</strong>
                    </div>
                    <div>
                      <span>Snapshot</span>
                      <strong>{hoverTradeMarker.snapshotJson ? "Yes" : "--"}</strong>
                    </div>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
});

function KlinePriceAxis({
  candles,
  openPositions,
  scrollLeft,
  viewportWidth,
  viewCount,
}: {
  candles: CandlePoint[];
  openPositions: PaperPosition[];
  scrollLeft: number;
  viewportWidth: number;
  viewCount: number;
}) {
  const axisWidth = 84;
  const height = 560;
  const chartTop = 34;
  const chartBottom = 88;
  const chartHeight = height - chartTop - chartBottom;

  const latest = candles[candles.length - 1] ?? null;
  const zoomWindow = Math.max(120, Math.min(viewCount, 320));
  const step = clamp(1280 / Math.max(zoomWindow, 1), 4, 18);
  const leftPadding = 44;
  const visibleStart = Math.max(0, Math.floor((scrollLeft - leftPadding) / Math.max(step, 1e-6)) - 2);
  const visibleEnd = Math.min(candles.length - 1, Math.ceil((scrollLeft + viewportWidth - leftPadding) / Math.max(step, 1e-6)) + 2);
  const scaleSource = candles.slice(Math.max(0, visibleStart), visibleEnd + 1);
  const source = scaleSource.length > 0 ? scaleSource : candles.slice(-180);
  const rawHigh = source.length > 0 ? Math.max(...source.map((item) => item.high)) : latest?.close + 0;
  const rawLow = source.length > 0 ? Math.min(...source.map((item) => item.low)) : latest?.close + 0;
  const rawRange = Math.max(rawHigh - rawLow, 1e-6);
  const padding = Math.max(rawRange * 0.12, (latest?.close + 1) * 0.002, 0.25);
  const maxPrice = rawHigh + padding;
  const minPrice = rawLow - padding;
  const range = Math.max(maxPrice - minPrice, 1e-6);
  const priceToY = (price: number) => chartTop + ((maxPrice - price) / range) * chartHeight;
  const priceTicks = Array.from({ length: 6 }).map((_, index) => minPrice + ((maxPrice - minPrice) / 5) * (5 - index));
  const currentPriceY = latest ? priceToY(latest.close) : null;
  const positionLayouts = openPositions
    .map((position) => {
      if (!Number.isFinite(position.entry_price) || position.entry_price <= 0) return null;
      const takeProfitY =
        position.take_profit_price != null && Number.isFinite(position.take_profit_price)
          ? priceToY(Number(position.take_profit_price))
          : null;
      const stopLossY =
        position.stop_loss_price != null && Number.isFinite(position.stop_loss_price)
          ? priceToY(Number(position.stop_loss_price))
          : null;
      return {
        position,
        y: priceToY(position.entry_price),
        takeProfitY,
        stopLossY,
        pnl: latest ? calcPnl(position, latest.close) : 0,
      };
    })
    .filter((item): item is { position: PaperPosition; y: number; takeProfitY: number | null; stopLossY: number | null; pnl: number } => item !== null);

  return (
    <div className="mm-kline-axis" aria-hidden="true" style={{ width: axisWidth, height }}>
      <svg viewBox={`0 0 ${axisWidth} ${height}`} className="mm-kline-axis-svg">
        {priceTicks.map((value) => {
          const y = priceToY(value);
          return (
            <g key={value.toFixed(2)}>
              <line x1={8} x2={axisWidth - 28} y1={y} y2={y} className="mm-price-tick" />
              <text x={axisWidth - 6} y={y + 4} textAnchor="end" className="mm-axis-label mm-price-axis-label">
                {formatPrice(value)}
              </text>
            </g>
          );
        })}

        {currentPriceY != null && latest ? (
          <g>
            <rect x={axisWidth - 72} y={currentPriceY - 11} width="64" height="22" rx="6" className="mm-current-price-chip" />
            <text x={axisWidth - 40} y={currentPriceY + 4} textAnchor="middle" className="mm-current-price-label">
              {latest.close.toFixed(2)}
            </text>
          </g>
        ) : null}

        {positionLayouts.map((item) => {
          const isLong = item.position.side === "long";
          const pnlClass = item.pnl >= 0 ? "is-up" : "is-down";
          return (
            <g key={`axis-position-${item.position.id}`}>
              <rect x={axisWidth - 78} y={item.y - 11} width="70" height="22" rx="6" className={`mm-position-axis-chip ${isLong ? "is-long" : "is-short"}`} />
              <text x={axisWidth - 43} y={item.y + 4} textAnchor="middle" className="mm-position-axis-label">
                {isLong ? "Long" : "Short"} {item.position.entry_price.toFixed(0)}
              </text>
              <text x={axisWidth - 6} y={item.y + 4} textAnchor="end" className={`mm-position-axis-pnl ${pnlClass}`}>
                {item.pnl >= 0 ? "+" : ""}
                {formatCompact(item.pnl)}
              </text>
              {item.takeProfitY != null ? (
                <g>
                  <rect x={axisWidth - 76} y={item.takeProfitY - 10} width="68" height="20" rx="6" className="mm-position-axis-chip is-long" />
                  <text x={axisWidth - 42} y={item.takeProfitY + 4} textAnchor="middle" className="mm-position-axis-label">
                    TP {item.position.take_profit_price?.toFixed(0) + "--"}
                  </text>
                </g>
              ) : null}
              {item.stopLossY != null ? (
                <g>
                  <rect x={axisWidth - 76} y={item.stopLossY - 10} width="68" height="20" rx="6" className="mm-position-axis-chip is-short" />
                  <text x={axisWidth - 42} y={item.stopLossY + 4} textAnchor="middle" className="mm-position-axis-label">
                    SL {item.position.stop_loss_price?.toFixed(0) + "--"}
                  </text>
                </g>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function buildTimeTicks(
  candles: CandlePoint[],
  plotWidth: number,
  candleWidth: number,
  candleGap: number,
  leftPadding: number,
): Array<{ time: number; x: number; label: string }> {
  if (candles.length === 0) {
    return [];
  }

  const hourTicks = candles
    .map((candle, index) => {
      const date = new Date(candle.time);
      const minutes = date.getMinutes();
      const hours = date.getHours();
      const x = leftPadding + index * (candleWidth + candleGap) + candleWidth / 2;
      return {
        candle,
        index,
        minutes,
        hours,
        x,
      };
    })
    .filter(({ minutes }) => minutes === 0);

  const preferred = hourTicks.length > 0 ? hourTicks : candles.map((candle, index) => ({
    candle,
    index,
    x: leftPadding + index * (candleWidth + candleGap) + candleWidth / 2,
  }));

  const step = Math.max(1, Math.ceil(preferred.length / 5));
  const sampled = preferred.filter((_, index) => index % step === 0 || index === preferred.length - 1);

  return sampled.map(({ candle, x }) => {
    const date = new Date(candle.time);
    return {
      time: candle.time,
      x,
      label: `${String(date.getHours()).padStart(2, "0")}:00`,
    };
  });
}

function formatPrice(value: number): string {
  if (value >= 1000) {
    return value.toFixed(0);
  }
  return value.toFixed(1);
}

function formatSigned(value: number): string {
  if (!Number.isFinite(value)) {
    return "--";
  }
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}`;
}

function formatCompact(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return "--";
  }
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2)}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(2)}K`;
  }
  return value.toFixed(2);
}

function renderCustomToolLayer(
  item: ChartLayerRegistryItem,
  plotLeft: number,
  plotRight: number,
  chartTop: number,
  plotBottom: number,
  priceToY: (price: number) => number,
  options?: {
    selected?: boolean;
    editing?: boolean;
    onSelect?: () => void;
    onHandleDown?: (endpoint: "start" | "end", event: ReactPointerEvent<SVGElement>) => void;
    onMoveDown?: (event: ReactPointerEvent<SVGElement>) => void;
  },
) {
  if (item.source.kind !== "custom_tool") {
    return null;
  }

  const startX = item.source.start.x;
  const endX = item.source.end.x;
  const startY = priceToY(item.source.start.price);
  const endY = priceToY(item.source.end.price);
  const x1 = Math.min(startX, endX);
  const x2 = Math.max(startX, endX);
  const top = Math.min(startY, endY);
  const bottom = Math.max(startY, endY);
  const width = Math.max(Math.abs(endX - startX), 8);
  const height = Math.max(Math.abs(endY - startY), 8);

  if (item.type === "manual_line") {
    return (
      <g
        key={item.id}
        className={`mm-custom-tool-layer ${options?.selected ? "is-selected" : ""} ${options?.editing ? "is-editing" : ""}`}
        onClick={options?.onSelect}
        role="button"
      >
        <line
          x1={startX}
          x2={endX}
          y1={startY}
          y2={endY}
          className={`mm-custom-tool-line ${options?.selected ? "is-selected" : ""}`}
          onPointerDown={(event) => {
            if (event.button !== 0) {
              return;
            }
            event.preventDefault();
            event.stopPropagation();
            options?.onMoveDown?.(event);
          }}
        />
        <circle
          cx={startX}
          cy={startY}
          r="4"
          className="mm-custom-tool-handle"
          onPointerDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
            options?.onHandleDown?.("start", event);
          }}
        />
        <circle
          cx={endX}
          cy={endY}
          r="4"
          className="mm-custom-tool-handle"
          onPointerDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
            options?.onHandleDown?.("end", event);
          }}
        />
      </g>
    );
  }

  if (item.type === "range_tool") {
    return (
      <g
        key={item.id}
        className={`mm-custom-tool-layer ${options?.selected ? "is-selected" : ""} ${options?.editing ? "is-editing" : ""}`}
        onClick={options?.onSelect}
        role="button"
      >
        <rect
          x={x1}
          y={top}
          width={width}
          height={height}
          className={`mm-custom-tool-range ${options?.selected ? "is-selected" : ""}`}
          onPointerDown={(event) => {
            if (event.button !== 0) {
              return;
            }
            event.preventDefault();
            event.stopPropagation();
            options?.onMoveDown?.(event);
          }}
        />
        <line x1={plotLeft} x2={plotRight} y1={startY} y2={startY} className="mm-custom-tool-range-edge" />
        <line x1={plotLeft} x2={plotRight} y1={endY} y2={endY} className="mm-custom-tool-range-edge" />
        <rect
          x={x1}
          y={top}
          width={width}
          height={height}
          fill="transparent"
          onPointerDown={(event) => {
            if (event.button !== 0) {
              return;
            }
            event.stopPropagation();
            options?.onMoveDown?.(event);
          }}
        />
      </g>
    );
  }

  if (item.type === "measurement_tool") {
    return (
      <g
        key={item.id}
        className={`mm-custom-tool-layer ${options?.selected ? "is-selected" : ""} ${options?.editing ? "is-editing" : ""}`}
        onClick={options?.onSelect}
        role="button"
      >
        <line
          x1={startX}
          x2={endX}
          y1={startY}
          y2={endY}
          className={`mm-custom-tool-measure ${options?.selected ? "is-selected" : ""}`}
          onPointerDown={(event) => {
            if (event.button !== 0) {
              return;
            }
            event.preventDefault();
            event.stopPropagation();
            options?.onMoveDown?.(event);
          }}
        />
        <text x={x2 + 8} y={Math.max(Math.min(top - 6, plotBottom - 8), chartTop + 14)} className="mm-custom-tool-measure-text">
          {item.source.note ?? "--"}
        </text>
        <circle
          cx={startX}
          cy={startY}
          r="4"
          className="mm-custom-tool-handle"
          onPointerDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
            options?.onHandleDown?.("start", event);
          }}
        />
        <circle
          cx={endX}
          cy={endY}
          r="4"
          className="mm-custom-tool-handle"
          onPointerDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
            options?.onHandleDown?.("end", event);
          }}
        />
      </g>
    );
  }

  if (item.type === "fibonacci_tool") {
    const high = Math.max(item.source.start.price, item.source.end.price);
    const low = Math.min(item.source.start.price, item.source.end.price);
    const span = Math.max(high - low, 1e-6);
    const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786];
    return (
      <g
        key={item.id}
        className={`mm-custom-tool-layer ${options?.selected ? "is-selected" : ""} ${options?.editing ? "is-editing" : ""}`}
        onClick={options?.onSelect}
        role="button"
      >
        {levels.map((ratio) => {
          const price = high - span * ratio;
          const y = priceToY(price);
          return (
            <g key={`${item.id}-${ratio}`}>
              <line
                x1={plotLeft}
                x2={plotRight}
                y1={y}
                y2={y}
                className="mm-custom-tool-fib-line"
                onPointerDown={(event) => {
                  if (event.button !== 0) {
                    return;
                  }
                  event.preventDefault();
                  event.stopPropagation();
                  options?.onMoveDown?.(event);
                }}
              />
              <text x={plotRight - 12} y={clamp(y - 4, chartTop + 12, plotBottom - 8)} textAnchor="end" className="mm-custom-tool-fib-label">
                {(ratio * 100).toFixed(1)}%
              </text>
            </g>
          );
        })}
        <circle
          cx={startX}
          cy={startY}
          r="4"
          className="mm-custom-tool-handle"
          onPointerDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
            options?.onHandleDown?.("start", event);
          }}
        />
        <circle
          cx={endX}
          cy={endY}
          r="4"
          className="mm-custom-tool-handle"
          onPointerDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
            options?.onHandleDown?.("end", event);
          }}
        />
      </g>
    );
  }

  return null;
}

function renderDraftToolLayer(
  draft: DraftToolState,
  plotLeft: number,
  plotRight: number,
  chartTop: number,
  plotBottom: number,
  priceToY: (price: number) => number,
) {
  const startY = priceToY(draft.start.price);
  const endY = priceToY(draft.end.price);
  const x1 = Math.min(draft.start.x, draft.end.x);
  const x2 = Math.max(draft.start.x, draft.end.x);
  const top = Math.min(startY, endY);
  const bottom = Math.max(startY, endY);

  if (draft.mode === "manual_line") {
    return (
      <g className="mm-custom-tool-layer is-draft">
        <line x1={draft.start.x} x2={draft.end.x} y1={startY} y2={endY} className="mm-custom-tool-line is-draft" />
      </g>
    );
  }

  if (draft.mode === "range_tool") {
    return (
      <g className="mm-custom-tool-layer is-draft">
        <rect x={x1} y={top} width={Math.max(Math.abs(draft.end.x - draft.start.x), 8)} height={Math.max(Math.abs(endY - startY), 8)} className="mm-custom-tool-range is-draft" />
      </g>
    );
  }

  if (draft.mode === "measurement_tool") {
    const distance = Math.abs(draft.end.price - draft.start.price);
    const pct = (distance / Math.max(draft.start.price, 1e-9)) * 100;
    return (
      <g className="mm-custom-tool-layer is-draft">
        <line x1={draft.start.x} x2={draft.end.x} y1={startY} y2={endY} className="mm-custom-tool-measure is-draft" />
        <text x={Math.min(Math.max(x2 + 8, plotLeft + 8), plotRight - 80)} y={Math.max(Math.min(top - 6, plotBottom - 8), chartTop + 14)} className="mm-custom-tool-measure-text">
          {formatPrice(distance)} / {pct.toFixed(2)}%
        </text>
      </g>
    );
  }

  if (draft.mode === "fibonacci_tool") {
    const high = Math.max(draft.start.price, draft.end.price);
    const low = Math.min(draft.start.price, draft.end.price);
    const span = Math.max(high - low, 1e-6);
    const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786];
    return (
      <g className="mm-custom-tool-layer is-draft">
        {levels.map((ratio) => {
          const price = high - span * ratio;
          const y = priceToY(price);
          return <line key={ratio} x1={plotLeft} x2={plotRight} y1={y} y2={y} className="mm-custom-tool-fib-line is-draft" />;
        })}
      </g>
    );
  }

  return null;
}

function buildEmaSeries(candles: CandlePoint[], period: number): Array<{ time: number; value: number } | null> {
  if (candles.length === 0 || period <= 0) {
    return [];
  }

  const multiplier = 2 / (period + 1);
  const seedWindow = Math.min(period, candles.length);
  const seed = candles.slice(0, seedWindow).reduce((sum, candle) => sum + candle.close, 0) / Math.max(seedWindow, 1);
  const series: Array<{ time: number; value: number } | null> = [];
  let current = seed;

  candles.forEach((candle, index) => {
    if (index === 0) {
      current = candle.close;
    } else {
      current = (candle.close - current) * multiplier + current;
    }
    series.push(index < period - 1 ? null : { time: candle.time, value: current });
  });

  return series;
}

function getMarkerTimestamp(marker: TradeMarker): number {
  if (marker.timestamp != null && Number.isFinite(marker.timestamp)) {
    const value = Number(marker.timestamp);
    return value > 1e12 ? value : value * 1000;
  }
  if (marker.time) {
    const parsed = new Date(marker.time).getTime();
    return Number.isFinite(parsed) ? parsed : NaN;
  }
  return NaN;
}

function normalizeMarkerDirection(side: TradeMarker["side"]): "buy" | "sell" {
  const value = String(side).toLowerCase();
  return value === "sell" || value === "short" ? "sell" : "buy";
}

function isMarkerSide(marker: TradeMarker): boolean {
  if (!marker.kind) return true;
  return marker.kind === "open_long" || marker.kind === "open_short";
}

function markerKey(marker: TradeMarker | MarkerLayout): string {
  return marker.id + `${getMarkerTimestamp(marker)}:${marker.price}:${marker.side}:${marker.kind + "trade"}`;
}

function markerTooltipText(marker: MarkerLayout): string {
  return `${marker.direction === "buy" ? "买入" : "卖出"} ${marker.price.toFixed(2)} | 时间 ${formatClock(getMarkerTimestamp(marker) || Date.now())} | 数量 ${
    marker.quantity?.toFixed?.(6) + "--"
  } | 手续费${marker.fee != null ? formatSigned(marker.fee) : "--"} usdt | 盈亏${marker.pnl != null ? formatSigned(marker.pnl) : "--"} usdt${
    marker.reason ? ` | 原因${marker.reason}` : ""
  }${marker.strategyName ? ` | 策略${marker.strategyName}` : ""}`;
}

function groupMarkerLayouts(layouts: MarkerLayout[]): MarkerClusterLayout[] {
  const groups = new Map<string, MarkerLayout[]>();
  for (const layout of layouts) {
    const key = [
      layout.direction,
      Math.round(layout.x / 28),
      Math.round(layout.y / 22),
    ].join(":");
    const current = groups.get(key);
    if (current) {
      current.push(layout);
    } else {
      groups.set(key, [layout]);
    }
  }

  return Array.from(groups.entries()).map(([key, members]) => {
    const first = members[0];
    const count = members.length;
    const x = members.reduce((sum, item) => sum + item.x, 0) / count;
    const y = members.reduce((sum, item) => sum + item.y, 0) / count;
    const labelY = first.direction === "buy" ? y + 24 : y - 34;
    const stemY2 = first.direction === "buy" ? y + 14 : y - 14;
    const anchor = first.tooltipAnchor;
    const tooltipX = first.tooltipX;
    const tooltipY = first.tooltipY;
    return {
      id: key,
      members,
      x,
      y,
      labelY,
      stemY2,
      tooltipAnchor: anchor,
      tooltipX,
      tooltipY,
      direction: first.direction,
      label: count > 1 ? `${count}${first.direction === "buy" ? "买入" : "卖出"}` : `${first.direction === "buy" ? "买入" : "卖出"} ${first.price.toFixed(2)}`,
    };
  });
}

function timeToX(
  timestamp: number,
  candles: CandlePoint[],
  layouts: Array<{ centerX: number; candle: CandlePoint }>,
  plotLeft: number,
  plotRight: number,
): number {
  if (candles.length === 0 || layouts.length === 0) {
    return plotLeft;
  }
  const firstTime = candles[0].time;
  const lastTime = candles[candles.length - 1].time;
  if (!Number.isFinite(firstTime) || !Number.isFinite(lastTime) || firstTime === lastTime) {
    return layouts[Math.max(0, layouts.length - 1)].centerX;
  }
  if (timestamp <= firstTime) {
    return clamp(layouts[0].centerX, plotLeft, plotRight);
  }
  if (timestamp >= lastTime) {
    return clamp(layouts[layouts.length - 1].centerX, plotLeft, plotRight);
  }

  let low = 0;
  let high = candles.length - 1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const midTime = candles[mid].time;
    if (midTime === timestamp) {
      return clamp(layouts[mid].centerX, plotLeft, plotRight);
    }
    if (midTime < timestamp) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  const leftIndex = clamp(high, 0, candles.length - 1);
  const rightIndex = clamp(low, 0, candles.length - 1);
  if (leftIndex === rightIndex) {
    return clamp(layouts[leftIndex].centerX, plotLeft, plotRight);
  }

  const leftTime = candles[leftIndex].time;
  const rightTime = candles[rightIndex].time;
  const denominator = Math.max(rightTime - leftTime, 1);
  const ratio = clamp((timestamp - leftTime) / denominator, 0, 1);
  const leftX = layouts[leftIndex].centerX;
  const rightX = layouts[rightIndex].centerX;
  return clamp(leftX + ratio * (rightX - leftX), plotLeft, plotRight);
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

function calcPositionReturnPct(position: PaperPosition, price: number): number {
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(position.entry_price) || position.entry_price <= 0) {
    return 0;
  }
  if (position.side === "short") {
    return ((position.entry_price - price) / position.entry_price) * 100;
  }
  return ((price - position.entry_price) / position.entry_price) * 100;
}

function summarizeOpenPositions(
  openPositions: PaperPosition[],
  price: number,
): { title: string; label: string; pnl: number; pct: number } | null {
  if (!Number.isFinite(price) || price <= 0 || openPositions.length === 0) {
    return null;
  }

  const pnl = openPositions.reduce((sum, position) => sum + calcPnl(position, price), 0);
  const longCount = openPositions.filter((position) => position.side === "long").length;
  const shortCount = openPositions.length - longCount;
  const totalQty = openPositions.reduce((sum, position) => sum + Math.abs(position.qty), 0);
  const weightedEntry =
    totalQty > 0
      ? openPositions.reduce((sum, position) => sum + position.entry_price * Math.abs(position.qty), 0) / totalQty
      : 0;
  const allSameSide = openPositions.every((position) => position.side === openPositions[0]?.side);
  const pct =
    weightedEntry > 0 && allSameSide
      ? openPositions[0].side === "short"
        ? ((weightedEntry - price) / weightedEntry) * 100
        : ((price - weightedEntry) / weightedEntry) * 100
      : totalQty > 0
        ? (pnl / Math.max(totalQty * price, 1e-9)) * 100
        : 0;
  const title = openPositions.length === 1 ? "Open position PnL" : "Combined PnL";
  const prefix = longCount > 0 && shortCount === 0 ? "Long" : shortCount > 0 && longCount === 0 ? "Short" : "Mixed";
  return {
    title,
    label: `${prefix} ${formatSigned(pnl)} usdt`,
    pnl,
    pct,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function estimateVolumeScale(candles: CandlePoint[]): number {
  return Math.max(...candles.map((item) => item.volume), 1);
}

type RestKlineRow = {
  time: number | string;
  label?: string;
  open: number | string;
  high: number | string;
  low: number | string;
  close: number | string;
  volume: number | string;
  isClosed?: boolean;
};

async function loadHistoricalCandles(
  symbol: BinanceSymbol,
  interval: BinanceInterval,
  signal: AbortSignal,
): Promise<CandlePoint[]> {
  const response = await fetch(
    `/api/binance/klines?symbol=${symbol}&interval=${interval}&limit=1000`,
    {
      cache: "no-store",
      signal,
    },
  );

  if (!response.ok) {
    throw new Error(`Binance historical kline request failed: ${response.status}`);
  }

  const payload = (await response.json()) as RestKlineRow[];
  return payload.map((row) => parseRestKline(row)).filter((item): item is CandlePoint => item !== null);
}

function parseRestKline(row: RestKlineRow): CandlePoint | null {
  const openTime = toFiniteNumber(row.time);
  const open = toFiniteNumber(row.open);
  const high = toFiniteNumber(row.high);
  const low = toFiniteNumber(row.low);
  const close = toFiniteNumber(row.close);
  const volume = toFiniteNumber(row.volume);

  if (
    openTime === null ||
    open === null ||
    high === null ||
    low === null ||
    close === null ||
    volume === null
  ) {
    return null;
  }

  return {
    time: openTime,
    label: formatClock(openTime),
    open,
    high,
    low,
    close,
    volume,
    isClosed: Boolean(row.isClosed),
  };
}

function normalizeBinanceKline(kline: Record<string, unknown>): CandlePoint | null {
  const openTime = toFiniteNumber(kline.t);
  const open = toFiniteNumber(kline.o);
  const high = toFiniteNumber(kline.h);
  const low = toFiniteNumber(kline.l);
  const close = toFiniteNumber(kline.c);
  const volume = toFiniteNumber(kline.v);

  if (
    openTime === null ||
    open === null ||
    high === null ||
    low === null ||
    close === null ||
    volume === null
  ) {
    return null;
  }

  return {
    time: openTime,
    label: formatClock(openTime),
    open,
    high,
    low,
    close,
    volume,
    isClosed: Boolean(kline.x),
  };
}

function upsertCandles(current: CandlePoint[], incoming: CandlePoint): CandlePoint[] {
  if (current.length === 0) {
    return [incoming];
  }

  const next = current.slice();
  const last = next[next.length - 1];
  if (last && last.time === incoming.time) {
    next[next.length - 1] = incoming;
    return next.slice(-1000);
  }

  if (last && incoming.time < last.time) {
    const existingIndex = next.findIndex((item) => item.time === incoming.time);
    if (existingIndex >= 0) {
      next[existingIndex] = incoming;
      return next.slice(-1000);
    }
    return next;
  }

  next.push(incoming);
  return next.slice(-1000);
}

function formatClock(timestamp: number): string {
  if (!Number.isFinite(timestamp)) {
    return "--:--";
  }

  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return "--:--";
  }

  return date.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function toFiniteNumber(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}









