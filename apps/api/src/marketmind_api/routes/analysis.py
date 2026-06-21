from fastapi import APIRouter

from marketmind_api.schemas.analysis import AnalyzeMarketRequest, MarketStructureReportOutput
from marketmind_engine.analysis import analyze_market_structure
from marketmind_engine.models import MarketSnapshot

router = APIRouter(tags=["analysis"])


@router.post("/run", response_model=MarketStructureReportOutput)
def run_analysis(payload: AnalyzeMarketRequest) -> MarketStructureReportOutput:
    snapshot = MarketSnapshot(
        symbol=payload.snapshot.symbol,
        timeframe=payload.snapshot.timeframe,
        timestamp=payload.snapshot.timestamp,
        open=payload.snapshot.open,
        high=payload.snapshot.high,
        low=payload.snapshot.low,
        close=payload.snapshot.close,
        volume=payload.snapshot.volume,
        funding_rate=payload.snapshot.funding_rate,
        open_interest=payload.snapshot.open_interest,
        long_short_ratio=payload.snapshot.long_short_ratio,
    )
    report = analyze_market_structure(snapshot)
    return MarketStructureReportOutput(
        headline=report.headline,
        body=report.body,
        signals=[
            {
                "agent_type": signal.agent_type,
                "score": signal.score,
                "pressure_level": signal.pressure_level,
                "summary": signal.summary,
                "evidence": signal.evidence,
            }
            for signal in report.signals
        ],
        feature_summary=report.feature_summary,
    )
