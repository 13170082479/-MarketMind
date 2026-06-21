from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from marketmind_api.db.session import SessionLocal
from marketmind_api.models.market import Market, MarketSnapshot
from marketmind_api.services.binance import BinanceClient, BinanceMarketSnapshotPayload


@dataclass(frozen=True)
class IngestionResult:
    exchange: str
    symbols: list[str]
    timeframes: list[str]
    records_processed: int


def collect_binance_market_specs(client: BinanceClient) -> IngestionResult:
    specs = client.supported_markets()
    return IngestionResult(
        exchange="binance",
        symbols=sorted({spec.symbol for spec in specs}),
        timeframes=sorted({spec.timeframe for spec in specs}),
        records_processed=len(specs),
    )


def bootstrap_binance_latest_snapshots(client: BinanceClient) -> IngestionResult:
    if SessionLocal is None:
        raise RuntimeError("DATABASE_URL is not configured")
    specs = client.supported_markets()
    processed = 0
    with SessionLocal() as session:
        for spec in specs:
            snapshot_payload = client.fetch_latest_snapshot(spec.symbol, spec.timeframe)
            market_id = _upsert_market(session, spec.symbol, spec.timeframe)
            _upsert_market_snapshot(session, market_id, snapshot_payload)
            processed += 1
        session.commit()
    return IngestionResult(
        exchange="binance",
        symbols=sorted({spec.symbol for spec in specs}),
        timeframes=sorted({spec.timeframe for spec in specs}),
        records_processed=processed,
    )


def backfill_binance_history(
    client: BinanceClient,
    start_time: datetime,
    end_time: datetime,
    symbol: str | None = None,
    timeframe: str | None = None,
) -> IngestionResult:
    if SessionLocal is None:
        raise RuntimeError("DATABASE_URL is not configured")

    specs = [
        spec
        for spec in client.supported_markets()
        if (symbol is None or spec.symbol == symbol) and (timeframe is None or spec.timeframe == timeframe)
    ]
    processed = 0

    with SessionLocal() as session:
        for spec in specs:
            cursor_start = start_time
            while cursor_start < end_time:
                page = client.fetch_klines(spec.symbol, spec.timeframe, start_time=cursor_start, end_time=end_time)
                if not page.candles:
                    break

                market_id = _upsert_market(session, spec.symbol, spec.timeframe)
                for candle in page.candles:
                    if candle.open_time < start_time or candle.open_time > end_time:
                        continue
                    _upsert_market_snapshot(
                        session,
                        market_id,
                        BinanceMarketSnapshotPayload(
                            symbol=spec.symbol,
                            timeframe=spec.timeframe,
                            candle=candle,
                            funding_rate=client.fetch_latest_funding_rate(spec.symbol),
                            open_interest=client.fetch_open_interest(spec.symbol),
                            long_short_ratio=client.fetch_long_short_ratio(spec.symbol),
                        ),
                    )
                    processed += 1

                latest_time = page.candles[-1].open_time
                if not page.has_more or latest_time <= cursor_start:
                    break
                cursor_start = latest_time + timedelta(milliseconds=1)
            session.commit()

    return IngestionResult(
        exchange="binance",
        symbols=sorted({spec.symbol for spec in specs}),
        timeframes=sorted({spec.timeframe for spec in specs}),
        records_processed=processed,
    )


def _upsert_market(session, symbol: str, timeframe: str) -> int:
    stmt = select(Market).where(Market.symbol == symbol, Market.timeframe == timeframe)
    market = session.scalar(stmt)
    if market is not None:
        return market.id

    market = Market(symbol=symbol, exchange="binance", timeframe=timeframe, is_active=True)
    session.add(market)
    session.flush()
    return market.id


def _upsert_market_snapshot(
    session,
    market_id: int,
    payload: BinanceMarketSnapshotPayload,
) -> None:
    stmt = insert(MarketSnapshot).values(
        market_id=market_id,
        timestamp=payload.candle.open_time,
        open=payload.candle.open,
        high=payload.candle.high,
        low=payload.candle.low,
        close=payload.candle.close,
        volume=payload.candle.volume,
        funding_rate=payload.funding_rate,
        open_interest=payload.open_interest,
        long_short_ratio=payload.long_short_ratio,
        extra_json=f'{{"source":"{payload.source}"}}',
    ).on_conflict_do_update(
        index_elements=["market_id", "timestamp"],
        set_={
            "open": payload.candle.open,
            "high": payload.candle.high,
            "low": payload.candle.low,
            "close": payload.candle.close,
            "volume": payload.candle.volume,
            "funding_rate": payload.funding_rate,
            "open_interest": payload.open_interest,
            "long_short_ratio": payload.long_short_ratio,
            "extra_json": f'{{"source":"{payload.source}"}}',
        },
    )
    session.execute(stmt)
