from pydantic import BaseModel


class RealtimeCandle(BaseModel):
    timestamp: str
    open: float
    high: float
    low: float
    close: float
    volume: float


class RealtimeMarketFrame(BaseModel):
    market_id: int
    symbol: str
    timeframe: str
    candles: list[RealtimeCandle]
    latest_close: float
    change_pct: float
    updated_at: str

