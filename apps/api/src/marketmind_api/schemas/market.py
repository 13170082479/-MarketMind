from datetime import datetime

from pydantic import BaseModel


class MarketRead(BaseModel):
    id: int
    symbol: str
    exchange: str
    timeframe: str
    is_active: bool


class MarketSnapshotRead(BaseModel):
    id: int
    market_id: int
    timestamp: datetime
    open: float
    high: float
    low: float
    close: float
    volume: float
    funding_rate: float | None = None
    open_interest: float | None = None
    long_short_ratio: float | None = None
    extra_json: str | None = None


class AgentResultRead(BaseModel):
    id: int
    market_snapshot_id: int
    agent_type: str
    score: float
    pressure_level: str
    summary: str
    evidence_json: str | None = None

