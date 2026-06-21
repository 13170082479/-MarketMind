from __future__ import annotations

import hashlib
import math
import random
from datetime import datetime, timedelta, timezone

from marketmind_api.db.init import create_all_tables
from marketmind_api.db.session import SessionLocal
from marketmind_api.models.market import Market, MarketSnapshot


_TIMEFRAME_STEPS = {
    "1m": timedelta(minutes=1),
    "15m": timedelta(minutes=15),
    "1h": timedelta(hours=1),
    "4h": timedelta(hours=4),
    "1d": timedelta(days=1),
}

_BASE_PRICES = {
    "BTCUSDT": 62_500.0,
    "ETHUSDT": 3_500.0,
    "SOLUSDT": 150.0,
}


def main() -> None:
    create_all_tables()
    if SessionLocal is None:
        raise RuntimeError("DATABASE_URL is not configured")

    with SessionLocal() as session:
        markets = session.query(Market).order_by(Market.symbol.asc(), Market.timeframe.asc()).all()
        if not markets:
            print("No markets found, skip snapshot seeding.")
            return

        total_inserted = 0
        for market in markets:
            existing = session.query(MarketSnapshot.id).filter(MarketSnapshot.market_id == market.id).first()
            if existing is not None:
                continue

            inserted = _seed_market_history(session, market)
            total_inserted += inserted

        session.commit()

    print(f"MarketMind seed market snapshots inserted: {total_inserted}.")


def _seed_market_history(session, market: Market, points: int = 240) -> int:
    step = _TIMEFRAME_STEPS.get(market.timeframe)
    if step is None:
        return 0

    base_price = _BASE_PRICES.get(market.symbol, 100.0)
    seed_value = int(hashlib.sha256(f"{market.symbol}:{market.timeframe}".encode("utf-8")).hexdigest()[:16], 16)
    rng = random.Random(seed_value)

    end_time = datetime.now(timezone.utc).replace(second=0, microsecond=0)
    start_time = end_time - step * (points - 1)

    phase = rng.random() * math.tau
    drift_direction = 1 if (seed_value % 2 == 0) else -1
    price = base_price * (0.98 + rng.random() * 0.04)

    inserted = 0
    market_id = market.id
    for index in range(points):
        timestamp = start_time + step * index
        progress = index / max(points - 1, 1)

        trend_wave = math.sin(progress * math.tau * 2.0 + phase) * base_price * 0.008
        seasonal_wave = math.cos(progress * math.tau * 5.0 + phase * 0.5) * base_price * 0.003
        regime_drift = (progress - 0.5) * base_price * 0.02 * drift_direction
        shock = rng.uniform(-1.0, 1.0) * base_price * 0.004

        open_price = price
        close_price = max(0.01, open_price + trend_wave + seasonal_wave + regime_drift + shock)
        candle_body = close_price - open_price
        wick_scale = abs(candle_body) * 0.45 + base_price * 0.0015
        high_price = max(open_price, close_price) + wick_scale + rng.random() * base_price * 0.0008
        low_price = max(0.01, min(open_price, close_price) - wick_scale - rng.random() * base_price * 0.0008)

        volume_base = 50_000 + progress * 75_000
        volume_wave = (math.sin(progress * math.tau * 3.0 + phase) + 1.5) * 18_000
        volume = volume_base + volume_wave + abs(candle_body) * 120.0 + rng.random() * 6_000

        funding_rate = round(math.sin(progress * math.tau * 2.0 + phase) * 0.00015, 6)
        open_interest = round(450_000 + progress * 300_000 + abs(candle_body) * 900, 3)
        long_short_ratio = round(0.95 + (math.cos(progress * math.tau * 1.5 + phase) + 1.0) * 0.22, 4)

        session.add(
            MarketSnapshot(
                market_id=market_id,
                timestamp=timestamp,
                open=round(open_price, 6),
                high=round(high_price, 6),
                low=round(low_price, 6),
                close=round(close_price, 6),
                volume=round(volume, 6),
                funding_rate=funding_rate,
                open_interest=open_interest,
                long_short_ratio=long_short_ratio,
                extra_json='{"source":"local_seed"}',
            )
        )

        price = close_price
        inserted += 1

    return inserted


if __name__ == "__main__":
    main()
