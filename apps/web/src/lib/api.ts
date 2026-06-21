export type DashboardSummary = {
  headline: string;
  subtitle: string;
  scan_items: Array<{
    symbol: string;
    structure: string;
    pressure_side: string;
    risk_level: string;
  }>;
  agents: Array<{
    name: string;
    score: number;
    pressure_level: string;
  }>;
  report: string[];
};

export type HealthInfo = {
  status: string;
  service: string;
};

export type MarketInfo = {
  id: number;
  symbol: string;
  exchange: string;
  timeframe: string;
  is_active: boolean;
};

export type MarketSnapshot = {
  id: number;
  market_id: number;
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  funding_rate: number | null;
  open_interest: number | null;
  long_short_ratio: number | null;
  extra_json: string | null;
};

export type StrategyInfo = {
  id: number;
  user_id: number | null;
  name: string;
  description: string | null;
  rule_json: Record<string, unknown>;
  is_active: boolean;
  created_at: string | null;
  updated_at: string | null;
};

export type BacktestSummary = {
  id: number;
  strategy_id: number;
  market_id: number;
  strategy_name: string;
  market_symbol: string;
  timeframe: string;
  start_time: string;
  end_time: string;
  metrics: Record<string, number>;
  created_at: string | null;
};

export type BacktestResult = {
  id: number | null;
  strategy_id: number;
  market_id: number;
  strategy_name: string;
  market_symbol: string;
  timeframe: string;
  start_time: string;
  end_time: string;
  config_json: Record<string, unknown>;
  metrics: Record<string, number>;
  equity_curve: Array<{ time: string; equity: number; price: number }>;
  trades: Array<{
    entry_time: string;
    exit_time: string;
    side: string;
    entry_price: number;
    exit_price: number;
    pnl: number;
    return_pct: number;
    reason: string;
    setup?: Record<string, unknown>;
  }>;
  created_at: string | null;
};

export type PaperAccount = {
  id: number;
  user_id: number;
  balance: number;
  available_balance: number;
  equity: number;
  created_at: string | null;
};

export type PaperPosition = {
  id: number;
  market_id: number;
  strategy_id: number | null;
  market_symbol: string;
  timeframe: string;
  strategy_name: string | null;
  side: string;
  status: string;
  entry_price: number;
  qty: number;
  leverage: number;
  margin: number;
  take_profit_price: number | null;
  stop_loss_price: number | null;
  exit_price: number | null;
  pnl: number | null;
  pnl_pct: number | null;
  open_reason: string | null;
  close_reason: string | null;
  snapshot_json: Record<string, unknown> | null;
  opened_at: string | null;
  closed_at: string | null;
};

export type PaperOrder = {
  id: number;
  position_id: number | null;
  market_id: number;
  strategy_id: number | null;
  market_symbol: string;
  timeframe: string;
  strategy_name: string | null;
  order_type: string;
  side: string;
  status: string;
  price: number;
  quantity: number;
  leverage: number;
  take_profit_price: number | null;
  stop_loss_price: number | null;
  reason_json: Record<string, unknown> | null;
  snapshot_json: Record<string, unknown> | null;
  created_at: string | null;
  filled_at: string | null;
};

export type PaperTrade = {
  id: number;
  paper_account_id: number;
  market_id: number;
  strategy_id: number | null;
  market_symbol: string;
  timeframe: string;
  strategy_name: string | null;
  side: string;
  entry_price: number;
  exit_price: number | null;
  qty: number;
  pnl: number | null;
  reason_json: Record<string, unknown> | null;
  snapshot_json: Record<string, unknown> | null;
  created_at: string | null;
};

export type PaperMarker = {
  time: string;
  price: number;
  kind: "open_long" | "open_short" | "close" | "take_profit" | "stop_loss";
  label: string;
  side: string;
  market_id: number;
  market_symbol: string;
  order_id?: number | null;
  trade_id?: number | null;
  position_id?: number | null;
};

export type PaperState = {
  account: PaperAccount;
  live_market_id: number;
  live_symbol: string;
  live_timeframe: string;
  live_price: number;
  unrealized_pnl: number;
  realized_pnl: number;
  win_rate_pct: number;
  max_drawdown_pct: number;
  open_positions: PaperPosition[];
  open_orders: PaperOrder[];
  recent_orders: PaperOrder[];
  recent_trades: PaperTrade[];
  markers: PaperMarker[];
  market_report: {
    headline: string;
    body: string;
    feature_summary?: Record<string, number> | null;
    signals?: Array<{
      agent_type: string;
      score: number;
      pressure_level: string;
      summary: string;
      evidence: Record<string, unknown>;
    }>;
  };
  updated_at: string;
};

export type JournalEntry = {
  id: number;
  user_id: number;
  market_id: number | null;
  related_trade_id: number | null;
  title: string;
  content: string;
  tags: string[];
  created_at: string | null;
};

export type BinanceTicker24h = {
  symbol: string;
  lastPrice: number;
  priceChangePercent: number;
  highPrice: number;
  lowPrice: number;
  volume: number;
  quoteVolume: number;
};

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000";

export function buildWebSocketUrl(path: string): string {
  const url = new URL(API_BASE_URL);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = path;
  url.search = "";
  return url.toString();
}

export async function fetchDashboardSummary(): Promise<DashboardSummary | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/dashboard/summary`, {
      cache: "no-store",
    });
    if (!response.ok) {
      return null;
    }
    return (await response.json()) as DashboardSummary;
  } catch {
    return null;
  }
}

export async function fetchHealth(): Promise<HealthInfo | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/health`, {
      cache: "no-store",
    });
    if (!response.ok) {
      return null;
    }
    return (await response.json()) as HealthInfo;
  } catch {
    return null;
  }
}

export async function fetchMarkets(): Promise<MarketInfo[]> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/markets`, { cache: "no-store" });
    if (!response.ok) return [];
    return (await response.json()) as MarketInfo[];
  } catch {
    return [];
  }
}

export async function fetchMarketSnapshots(marketId: number, limit = 120): Promise<MarketSnapshot[]> {
  try {
    const response = await fetch(
      `${API_BASE_URL}/api/markets/${marketId}/snapshots?limit=${limit}`,
      { cache: "no-store" },
    );
    if (!response.ok) return [];
    return ((await response.json()) as MarketSnapshot[]).reverse();
  } catch {
    return [];
  }
}

export async function fetchStrategies(): Promise<StrategyInfo[]> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/strategies`, { cache: "no-store" });
    if (!response.ok) return [];
    return (await response.json()) as StrategyInfo[];
  } catch {
    return [];
  }
}

export async function fetchStrategy(strategyId: number): Promise<StrategyInfo | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/strategies/${strategyId}`, {
      cache: "no-store",
    });
    if (!response.ok) return null;
    return (await response.json()) as StrategyInfo;
  } catch {
    return null;
  }
}

export async function fetchBinanceTicker24h(symbol: string): Promise<BinanceTicker24h | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/binance/ticker/24hr?symbol=${symbol}`, {
      cache: "no-store",
    });
    if (!response.ok) return null;
    return (await response.json()) as BinanceTicker24h;
  } catch {
    return null;
  }
}

export async function fetchBacktests(limit = 20): Promise<BacktestSummary[]> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/backtests?limit=${limit}`, {
      cache: "no-store",
    });
    if (!response.ok) return [];
    return (await response.json()) as BacktestSummary[];
  } catch {
    return [];
  }
}

export async function fetchBacktest(backtestId: number): Promise<BacktestResult | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/backtests/${backtestId}`, {
      cache: "no-store",
    });
    if (!response.ok) return null;
    return (await response.json()) as BacktestResult;
  } catch {
    return null;
  }
}

export async function createStrategy(payload: {
  name: string;
  description: string;
  rule_json: Record<string, unknown>;
  is_active?: boolean;
}): Promise<StrategyInfo> {
  const response = await fetch(`${API_BASE_URL}/api/strategies`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, is_active: payload.is_active ?? true }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error("创建策略失败");
  }
  return data as StrategyInfo;
}

export async function updateStrategyStatus(strategyId: number, isActive: boolean): Promise<StrategyInfo> {
  const response = await fetch(`${API_BASE_URL}/api/strategies/${strategyId}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ is_active: isActive }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error("更新策略状态失败");
  }
  return data as StrategyInfo;
}

export async function updateStrategy(
  strategyId: number,
  payload: {
    name?: string;
    description?: string | null;
    rule_json?: Record<string, unknown>;
    is_active?: boolean;
  },
): Promise<StrategyInfo> {
  const response = await fetch(`${API_BASE_URL}/api/strategies/${strategyId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error("更新策略失败");
  }
  return data as StrategyInfo;
}

export async function duplicateStrategy(strategyId: number): Promise<StrategyInfo> {
  const response = await fetch(`${API_BASE_URL}/api/strategies/${strategyId}/duplicate`, {
    method: "POST",
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error("复制策略失败");
  }
  return data as StrategyInfo;
}

export async function deleteStrategy(strategyId: number): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/api/strategies/${strategyId}`, {
    method: "DELETE",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error("删除策略失败");
  }
}

export async function runBacktest(payload: {
  strategy_id: number;
  market_id: number;
  start_time: string;
  end_time: string;
  initial_capital: number;
}): Promise<BacktestResult> {
  const response = await fetch(`${API_BASE_URL}/api/backtests/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error("回测运行失败");
  }
  return data as BacktestResult;
}

export async function fetchPaperState(marketId?: number): Promise<PaperState | null> {
  try {
    const query = typeof marketId === "number" ? `?market_id=${marketId}` : "";
    const response = await fetch(`${API_BASE_URL}/api/paper/state${query}`, {
      cache: "no-store",
    });
    if (!response.ok) return null;
    return (await response.json()) as PaperState;
  } catch {
    return null;
  }
}

export async function submitPaperAction(payload: {
  action: "open_long" | "open_short" | "close_position" | "take_profit" | "stop_loss";
  market_id: number;
  strategy_id?: number | null;
  position_id?: number | null;
  order_type?: "market" | "limit";
  limit_price?: number | null;
  notional_usdt?: number;
  leverage?: number;
  take_profit_pct?: number | null;
  stop_loss_pct?: number | null;
  user_reason?: string;
}): Promise<PaperState> {
  const response = await fetch(`${API_BASE_URL}/api/paper/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error("模拟交易执行失败");
  }
  return data as PaperState;
}

export async function deletePaperMarker(payload: {
  source_type: "order" | "trade";
  source_id: number;
  market_id?: number;
}): Promise<PaperState> {
  const query = typeof payload.market_id === "number" ? `?market_id=${payload.market_id}` : "";
  const response = await fetch(
    `${API_BASE_URL}/api/paper/markers/${payload.source_type}/${payload.source_id}${query}`,
    {
      method: "DELETE",
    },
  );
  const data = await response.json();
  if (!response.ok) {
    throw new Error("删除交易标记失败");
  }
  return data as PaperState;
}

export async function fetchJournalEntries(limit = 50): Promise<JournalEntry[]> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/journal?limit=${limit}`, {
      cache: "no-store",
    });
    if (!response.ok) return [];
    return (await response.json()) as JournalEntry[];
  } catch {
    return [];
  }
}

export async function createJournalEntry(payload: {
  title?: string | null;
  content: string;
  market_id?: number | null;
  related_trade_id?: number | null;
  tags?: string[];
}): Promise<JournalEntry> {
  const response = await fetch(`${API_BASE_URL}/api/journal`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...payload,
      title: payload.title ?? null,
      market_id: payload.market_id ?? null,
      related_trade_id: payload.related_trade_id ?? null,
      tags: payload.tags ?? [],
    }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error("创建复盘笔记失败");
  }
  return data as JournalEntry;
}

export async function deleteJournalEntry(journalId: number): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/api/journal/${journalId}`, {
    method: "DELETE",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error("删除复盘笔记失败");
  }
}



