from dataclasses import dataclass, field
from datetime import datetime


@dataclass(slots=True)
class MarketSnapshot:
    symbol: str
    timeframe: str
    timestamp: datetime
    open: float
    high: float
    low: float
    close: float
    volume: float
    funding_rate: float | None = None
    open_interest: float | None = None
    long_short_ratio: float | None = None


@dataclass(slots=True)
class AgentSignal:
    agent_type: str
    score: float
    pressure_level: str
    summary: str
    evidence: dict[str, float | str | int] = field(default_factory=dict)


@dataclass(slots=True)
class MarketStructureReport:
    headline: str
    body: str
    signals: list[AgentSignal]
    feature_summary: dict[str, float] | None = None
