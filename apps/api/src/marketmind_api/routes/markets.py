from fastapi import APIRouter
from sqlalchemy import desc

from marketmind_api.core.config import settings
from marketmind_api.db.session import SessionLocal
from marketmind_api.models.market import Market, MarketSnapshot
from marketmind_api.services.binance import BinanceClient

router = APIRouter(tags=["markets"])


@router.get("/meta")
def market_meta() -> dict[str, list[str]]:
    client = BinanceClient(
        rest_base_url=settings.binance_rest_base_url,
        ws_base_url=settings.binance_ws_base_url,
    )
    symbols = sorted({spec.symbol for spec in client.supported_markets()})
    timeframes = sorted({spec.timeframe for spec in client.supported_markets()})
    return {"symbols": symbols, "timeframes": timeframes, "exchange": "binance"}


@router.get("")
def list_markets() -> list[dict[str, object]]:
    if SessionLocal is None:
        return []

    with SessionLocal() as session:
        markets = (
            session.query(Market)
            .order_by(Market.symbol.asc(), Market.timeframe.asc())
            .all()
        )
        return [
            {
                "id": market.id,
                "symbol": market.symbol,
                "exchange": market.exchange,
                "timeframe": market.timeframe,
                "is_active": market.is_active,
            }
            for market in markets
        ]


@router.get("/{market_id}/snapshots")
def list_market_snapshots(market_id: int, limit: int = 50) -> list[dict[str, object]]:
    if SessionLocal is None:
        return []

    with SessionLocal() as session:
        snapshots = (
            session.query(MarketSnapshot)
            .filter(MarketSnapshot.market_id == market_id)
            .order_by(desc(MarketSnapshot.timestamp))
            .limit(limit)
            .all()
        )
        return [
            {
                "id": snapshot.id,
                "market_id": snapshot.market_id,
                "timestamp": snapshot.timestamp,
                "open": snapshot.open,
                "high": snapshot.high,
                "low": snapshot.low,
                "close": snapshot.close,
                "volume": snapshot.volume,
                "funding_rate": snapshot.funding_rate,
                "open_interest": snapshot.open_interest,
                "long_short_ratio": snapshot.long_short_ratio,
                "extra_json": snapshot.extra_json,
            }
            for snapshot in snapshots
        ]
