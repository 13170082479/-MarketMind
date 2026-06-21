from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class BacktestRunRequest(BaseModel):
    strategy_id: int = Field(gt=0)
    market_id: int = Field(gt=0)
    start_time: datetime
    end_time: datetime
    initial_capital: float = Field(default=10_000.0, gt=0)


class BacktestTradeOutput(BaseModel):
    entry_time: datetime
    exit_time: datetime
    side: str
    entry_price: float
    exit_price: float
    pnl: float
    return_pct: float
    reason: str


class BacktestPointOutput(BaseModel):
    time: datetime
    equity: float
    price: float


class BacktestResultOutput(BaseModel):
    id: int | None = None
    strategy_id: int
    market_id: int
    strategy_name: str
    market_symbol: str
    timeframe: str
    start_time: datetime
    end_time: datetime
    config_json: dict[str, Any]
    metrics: dict[str, float]
    equity_curve: list[BacktestPointOutput]
    trades: list[BacktestTradeOutput]
    created_at: datetime | None = None


class BacktestListItem(BaseModel):
    id: int
    strategy_id: int
    market_id: int
    strategy_name: str
    market_symbol: str
    timeframe: str
    start_time: datetime
    end_time: datetime
    metrics: dict[str, float]
    created_at: datetime | None = None

