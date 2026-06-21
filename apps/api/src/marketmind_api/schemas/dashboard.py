from pydantic import BaseModel


class MarketScanItem(BaseModel):
    symbol: str
    timeframe: str
    structure: str
    pressure_side: str
    risk_level: str
    score: float
    summary: str


class AgentCard(BaseModel):
    name: str
    score: float
    pressure_level: str
    fill: str
    summary: str


class DashboardSummary(BaseModel):
    headline: str
    subtitle: str
    primary_symbol: str | None = None
    primary_timeframe: str | None = None
    scan_items: list[MarketScanItem]
    agents: list[AgentCard]
    report: list[str]
