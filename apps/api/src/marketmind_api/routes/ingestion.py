from fastapi import APIRouter
from datetime import datetime, timezone

from marketmind_api.core.config import settings
from marketmind_api.services.binance import BinanceClient
from marketmind_api.services.ingestion import (
    backfill_binance_history,
    bootstrap_binance_latest_snapshots,
    collect_binance_market_specs,
)

router = APIRouter(tags=["ingestion"])


@router.post("/binance/bootstrap")
def bootstrap_binance(persist: bool = False) -> dict[str, object]:
    client = BinanceClient(
        rest_base_url=settings.binance_rest_base_url,
        ws_base_url=settings.binance_ws_base_url,
    )
    result = bootstrap_binance_latest_snapshots(client) if persist else collect_binance_market_specs(client)
    return {
        "exchange": result.exchange,
        "symbols": result.symbols,
        "timeframes": result.timeframes,
        "records_processed": result.records_processed,
    }


@router.get("/binance/specs")
def binance_specs() -> dict[str, object]:
    client = BinanceClient(
        rest_base_url=settings.binance_rest_base_url,
        ws_base_url=settings.binance_ws_base_url,
    )
    result = collect_binance_market_specs(client)
    return {
        "exchange": result.exchange,
        "symbols": result.symbols,
        "timeframes": result.timeframes,
        "records_processed": result.records_processed,
    }


@router.post("/binance/backfill")
def backfill_binance(
    start_time: str,
    end_time: str,
    symbol: str | None = None,
    timeframe: str | None = None,
) -> dict[str, object]:
    client = BinanceClient(
        rest_base_url=settings.binance_rest_base_url,
        ws_base_url=settings.binance_ws_base_url,
    )
    parsed_start = _parse_dt(start_time)
    parsed_end = _parse_dt(end_time)
    result = backfill_binance_history(
        client=client,
        start_time=parsed_start,
        end_time=parsed_end,
        symbol=symbol,
        timeframe=timeframe,
    )
    return {
        "exchange": result.exchange,
        "symbols": result.symbols,
        "timeframes": result.timeframes,
        "records_processed": result.records_processed,
        "start_time": parsed_start.isoformat(),
        "end_time": parsed_end.isoformat(),
        "symbol": symbol,
        "timeframe": timeframe,
    }


def _parse_dt(value: str) -> datetime:
    parsed = datetime.fromisoformat(value)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed
