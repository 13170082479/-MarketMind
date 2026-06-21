from __future__ import annotations

from dataclasses import dataclass
from math import fabs

from marketmind_engine.models import MarketSnapshot


@dataclass(slots=True)
class MarketFeatures:
    candle_range: float
    candle_body: float
    candle_body_ratio: float
    return_pct: float
    range_pct: float
    volume_z: float
    trend_bias: float
    volatility_proxy: float
    funding_bias: float
    open_interest_bias: float
    long_short_bias: float


def extract_market_features(snapshot: MarketSnapshot) -> MarketFeatures:
    base = max(snapshot.open, 1e-9)
    candle_range = max(snapshot.high - snapshot.low, 0.0)
    candle_body = fabs(snapshot.close - snapshot.open)
    candle_body_ratio = candle_body / max(candle_range, 1e-9)
    return_pct = (snapshot.close - snapshot.open) / base * 100.0
    range_pct = candle_range / base * 100.0
    volume_z = min(snapshot.volume / 100000.0, 5.0)
    trend_bias = _clamp(return_pct * 12.0 + candle_body_ratio * 25.0, -100.0, 100.0)
    volatility_proxy = _clamp(range_pct * 12.0 + candle_body_ratio * 15.0, 0.0, 100.0)
    funding_bias = _clamp((snapshot.funding_rate or 0.0) * 10000.0, -100.0, 100.0)
    open_interest_bias = _clamp((snapshot.open_interest or 0.0) / 1000000.0 * 100.0, 0.0, 100.0)
    long_short_bias = _clamp(((snapshot.long_short_ratio or 1.0) - 1.0) * 100.0, -100.0, 100.0)

    return MarketFeatures(
        candle_range=round(candle_range, 8),
        candle_body=round(candle_body, 8),
        candle_body_ratio=round(candle_body_ratio, 4),
        return_pct=round(return_pct, 4),
        range_pct=round(range_pct, 4),
        volume_z=round(volume_z, 4),
        trend_bias=round(trend_bias, 4),
        volatility_proxy=round(volatility_proxy, 4),
        funding_bias=round(funding_bias, 4),
        open_interest_bias=round(open_interest_bias, 4),
        long_short_bias=round(long_short_bias, 4),
    )


def _clamp(value: float, minimum: float, maximum: float) -> float:
    return max(minimum, min(maximum, value))

