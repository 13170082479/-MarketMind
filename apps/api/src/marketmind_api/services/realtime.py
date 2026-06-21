from __future__ import annotations

from datetime import datetime, timezone

from marketmind_api.db.session import SessionLocal
from marketmind_api.models.market import Market, MarketSnapshot
from marketmind_api.schemas.realtime import RealtimeCandle, RealtimeMarketFrame


def build_realtime_frame(market_id: int, limit: int = 120) -> RealtimeMarketFrame | None:
    if SessionLocal is None:
        return None

    with SessionLocal() as session:
        market = session.get(Market, market_id)
        if market is None:
            return None

        snapshots = (
            session.query(MarketSnapshot)
            .filter(MarketSnapshot.market_id == market_id)
            .order_by(MarketSnapshot.timestamp.desc())
            .limit(limit)
            .all()
        )
        if not snapshots:
            return None

        candles = [
            RealtimeCandle(
                timestamp=snapshot.timestamp.astimezone(timezone.utc).isoformat(),
                open=float(snapshot.open),
                high=float(snapshot.high),
                low=float(snapshot.low),
                close=float(snapshot.close),
                volume=float(snapshot.volume),
            )
            for snapshot in reversed(snapshots)
        ]
        latest_close = float(snapshots[0].close)
        first_open = float(candles[0].open)
        change_pct = ((latest_close - first_open) / first_open) * 100.0
        return RealtimeMarketFrame(
            market_id=market.id,
            symbol=market.symbol,
            timeframe=market.timeframe,
            candles=candles,
            latest_close=latest_close,
            change_pct=change_pct,
            updated_at=datetime.now(tz=timezone.utc).isoformat(),
        )


def persist_realtime_frame(frame: RealtimeMarketFrame) -> None:
    if SessionLocal is None:
        return

    with SessionLocal() as session:
        market = session.get(Market, frame.market_id)
        if market is None:
            return

        candle = frame.candles[-1]
        timestamp = datetime.fromisoformat(candle.timestamp)
        existing = (
            session.query(MarketSnapshot)
            .filter(MarketSnapshot.market_id == frame.market_id, MarketSnapshot.timestamp == timestamp)
            .first()
        )

        if existing is None:
            existing = MarketSnapshot(
                market_id=frame.market_id,
                timestamp=timestamp,
                open=candle.open,
                high=candle.high,
                low=candle.low,
                close=candle.close,
                volume=candle.volume,
                funding_rate=None,
                open_interest=None,
                long_short_ratio=None,
                extra_json='{"source":"binance_ws"}',
            )
            session.add(existing)
        else:
            existing.open = candle.open
            existing.high = candle.high
            existing.low = candle.low
            existing.close = candle.close
            existing.volume = candle.volume
            existing.extra_json = '{"source":"binance_ws"}'

        session.commit()
