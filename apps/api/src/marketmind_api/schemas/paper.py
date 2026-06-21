from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class PaperAccountOutput(BaseModel):
    id: int
    user_id: int
    balance: float
    available_balance: float
    equity: float
    created_at: datetime | None = None


class PaperPositionOutput(BaseModel):
    id: int
    market_id: int
    strategy_id: int | None = None
    market_symbol: str
    timeframe: str
    strategy_name: str | None = None
    side: str
    status: str
    entry_price: float
    qty: float
    leverage: float
    margin: float
    take_profit_price: float | None = None
    stop_loss_price: float | None = None
    exit_price: float | None = None
    pnl: float | None = None
    pnl_pct: float | None = None
    open_reason: str | None = None
    close_reason: str | None = None
    snapshot_json: dict | None = None
    opened_at: datetime | None = None
    closed_at: datetime | None = None


class PaperOrderOutput(BaseModel):
    id: int
    position_id: int | None = None
    market_id: int
    strategy_id: int | None = None
    market_symbol: str
    timeframe: str
    strategy_name: str | None = None
    order_type: str
    side: str
    status: str
    price: float
    quantity: float
    leverage: float
    take_profit_price: float | None = None
    stop_loss_price: float | None = None
    reason_json: dict | None = None
    snapshot_json: dict | None = None
    created_at: datetime | None = None
    filled_at: datetime | None = None


class PaperTradeOutput(BaseModel):
    id: int
    paper_account_id: int
    market_id: int
    strategy_id: int | None = None
    market_symbol: str
    timeframe: str
    strategy_name: str | None = None
    side: str
    entry_price: float
    exit_price: float | None = None
    qty: float
    pnl: float | None = None
    reason_json: dict | None = None
    snapshot_json: dict | None = None
    created_at: datetime | None = None


class PaperMarkerOutput(BaseModel):
    time: str
    price: float
    kind: Literal["open_long", "open_short", "close", "take_profit", "stop_loss"]
    label: str
    side: str
    market_id: int
    market_symbol: str
    order_id: int | None = None
    trade_id: int | None = None
    position_id: int | None = None


class PaperStateOutput(BaseModel):
    account: PaperAccountOutput
    live_market_id: int
    live_symbol: str
    live_timeframe: str
    live_price: float
    unrealized_pnl: float
    realized_pnl: float
    win_rate_pct: float
    max_drawdown_pct: float
    open_positions: list[PaperPositionOutput]
    open_orders: list[PaperOrderOutput]
    recent_orders: list[PaperOrderOutput]
    recent_trades: list[PaperTradeOutput]
    markers: list[PaperMarkerOutput]
    market_report: dict
    updated_at: datetime


class PaperActionRequest(BaseModel):
    action: Literal["open_long", "open_short", "close_position", "take_profit", "stop_loss"]
    market_id: int = Field(gt=0)
    strategy_id: int | None = Field(default=None, gt=0)
    position_id: int | None = Field(default=None, gt=0)
    order_type: Literal["market", "limit"] = "market"
    limit_price: float | None = Field(default=None, gt=0)
    notional_usdt: float = Field(default=1000.0, gt=0)
    leverage: float = Field(default=3.0, ge=1.0, le=100.0)
    take_profit_pct: float | None = Field(default=1.5, gt=0)
    stop_loss_pct: float | None = Field(default=1.0, gt=0)
    user_reason: str = Field(default="")
