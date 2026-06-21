from datetime import datetime

from pydantic import BaseModel, Field


class SnapshotInput(BaseModel):
    symbol: str = Field(min_length=1)
    timeframe: str = Field(min_length=1)
    timestamp: datetime
    open: float
    high: float
    low: float
    close: float
    volume: float
    funding_rate: float | None = None
    open_interest: float | None = None
    long_short_ratio: float | None = None


class AnalyzeMarketRequest(BaseModel):
    snapshot: SnapshotInput


class AgentSignalOutput(BaseModel):
    agent_type: str
    score: float
    pressure_level: str
    summary: str
    evidence: dict[str, float | str | int]


class MarketStructureReportOutput(BaseModel):
    headline: str
    body: str
    signals: list[AgentSignalOutput]
    feature_summary: dict[str, float] | None = None
