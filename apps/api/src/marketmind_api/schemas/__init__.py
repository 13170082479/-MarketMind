"""Pydantic schemas."""

from marketmind_api.schemas.analysis import AnalyzeMarketRequest, MarketStructureReportOutput
from marketmind_api.schemas.backtest import BacktestListItem, BacktestResultOutput, BacktestRunRequest
from marketmind_api.schemas.dashboard import DashboardSummary
from marketmind_api.schemas.market import AgentResultRead, MarketRead, MarketSnapshotRead
from marketmind_api.schemas.paper import (
    PaperActionRequest,
    PaperAccountOutput,
    PaperMarkerOutput,
    PaperOrderOutput,
    PaperPositionOutput,
    PaperStateOutput,
    PaperTradeOutput,
)
from marketmind_api.schemas.realtime import RealtimeCandle, RealtimeMarketFrame
from marketmind_api.schemas.strategy import (
    StrategyCreateRequest,
    StrategyOutput,
    StrategyStatusUpdateRequest,
    StrategyUpdateRequest,
)

__all__ = [
    "AnalyzeMarketRequest",
    "BacktestListItem",
    "BacktestResultOutput",
    "BacktestRunRequest",
    "DashboardSummary",
    "AgentResultRead",
    "MarketRead",
    "MarketSnapshotRead",
    "PaperActionRequest",
    "PaperAccountOutput",
    "PaperMarkerOutput",
    "PaperOrderOutput",
    "PaperPositionOutput",
    "PaperStateOutput",
    "PaperTradeOutput",
    "RealtimeCandle",
    "RealtimeMarketFrame",
    "StrategyCreateRequest",
    "StrategyOutput",
    "StrategyStatusUpdateRequest",
    "StrategyUpdateRequest",
]
