from __future__ import annotations

from marketmind_engine.features import MarketFeatures, extract_market_features
from marketmind_engine.models import AgentSignal, MarketSnapshot, MarketStructureReport


def analyze_market_structure(snapshot: MarketSnapshot) -> MarketStructureReport:
    features = extract_market_features(snapshot)
    trend_score = _trend_follower_score(features)
    mean_reversion_score = _mean_reversion_score(features)
    forced_flow_score = _forced_flow_score(features)
    sideline_flow_score = _sideline_flow_score(features)

    signals = [
        AgentSignal(
            agent_type="trend_follower",
            score=round(trend_score, 2),
            pressure_level=_pressure_label(trend_score),
            summary=_trend_summary(features, trend_score),
            evidence={
                "return_pct": features.return_pct,
                "range_pct": features.range_pct,
                "volume_z": features.volume_z,
            },
        ),
        AgentSignal(
            agent_type="mean_reversion",
            score=round(mean_reversion_score, 2),
            pressure_level=_pressure_label(mean_reversion_score),
            summary=_mean_reversion_summary(features, mean_reversion_score),
            evidence={
                "body_ratio": features.candle_body_ratio,
                "volatility_proxy": features.volatility_proxy,
                "funding_bias": features.funding_bias,
            },
        ),
        AgentSignal(
            agent_type="forced_flow",
            score=round(forced_flow_score, 2),
            pressure_level=_pressure_label(forced_flow_score),
            summary=_forced_flow_summary(features, forced_flow_score),
            evidence={
                "open_interest_bias": features.open_interest_bias,
                "funding_bias": features.funding_bias,
                "long_short_bias": features.long_short_bias,
            },
        ),
        AgentSignal(
            agent_type="sideline_flow",
            score=round(sideline_flow_score, 2),
            pressure_level=_pressure_label(sideline_flow_score),
            summary=_sideline_summary(features, sideline_flow_score),
            evidence={
                "volume_z": features.volume_z,
                "volatility_proxy": features.volatility_proxy,
            },
        ),
    ]

    headline = _headline(snapshot.symbol, snapshot.timeframe, signals)
    body = _report_body(snapshot, features, signals)
    return MarketStructureReport(
        headline=headline,
        body=body,
        signals=signals,
        feature_summary={
            "trend_bias": features.trend_bias,
            "volatility_proxy": features.volatility_proxy,
            "funding_bias": features.funding_bias,
            "open_interest_bias": features.open_interest_bias,
            "long_short_bias": features.long_short_bias,
        },
    )


def _pressure_label(score: float) -> str:
    if score >= 80:
        return "high"
    if score >= 50:
        return "medium"
    return "low"


def _trend_follower_score(features: MarketFeatures) -> float:
    score = 50.0 + features.trend_bias * 0.6 + features.volume_z * 4.0 + features.volatility_proxy * 0.15
    return _clamp(score, 0.0, 100.0)


def _mean_reversion_score(features: MarketFeatures) -> float:
    score = 100.0 - abs(features.trend_bias) * 0.45 - features.volatility_proxy * 0.25 + max(0.0, 20.0 - features.volume_z * 2.0)
    if features.candle_body_ratio >= 0.75:
        score += 5.0
    return _clamp(score, 0.0, 100.0)


def _forced_flow_score(features: MarketFeatures) -> float:
    score = 35.0 + features.open_interest_bias * 0.55 + abs(features.funding_bias) * 0.2 + abs(features.long_short_bias) * 0.15
    if features.volatility_proxy >= 25:
        score += 8.0
    return _clamp(score, 0.0, 100.0)


def _sideline_flow_score(features: MarketFeatures) -> float:
    score = 100.0 - features.volume_z * 14.0 - features.volatility_proxy * 0.25 + max(0.0, 10.0 - abs(features.trend_bias) * 0.05)
    return _clamp(score, 0.0, 100.0)


def _trend_summary(features: MarketFeatures, score: float) -> str:
    if score >= 80:
        return "趋势追随者强势，价格扩张和成交参与同步增强。"
    if score >= 60:
        return "趋势追随者占优，但仍需观察是否出现接力衰减。"
    return "趋势追随者未形成明显优势，方向性不强。"


def _mean_reversion_summary(features: MarketFeatures, score: float) -> str:
    if score >= 80:
        return "价格偏离有限，逆势回归空间相对存在。"
    if score >= 60:
        return "均值回归力量中等，需观察波动扩张后的修复。"
    return "均值回归压力较弱，说明价格脱离均值较远或趋势更强。"


def _forced_flow_summary(features: MarketFeatures, score: float) -> str:
    if score >= 80:
        return "被迫交易压力较高，清算或止损推动的可能性增大。"
    if score >= 60:
        return "被迫交易存在抬升迹象，需留意阈值触发。"
    return "暂未看到明显的被迫交易压力聚集。"


def _sideline_summary(features: MarketFeatures, score: float) -> str:
    if score >= 70:
        return "场外资金参与度不足，市场可能缺少接力。"
    if score >= 45:
        return "场外资金处于观察阶段，可能等待确认。"
    return "场外资金已经明显加入，说明确认意愿增强。"


def _headline(symbol: str, timeframe: str, signals: list[AgentSignal]) -> str:
    forced = next((s for s in signals if s.agent_type == "forced_flow"), None)
    trend = next((s for s in signals if s.agent_type == "trend_follower"), None)
    if forced and forced.score >= 80:
        return f"{symbol} {timeframe} 存在较强被迫交易压力"
    if trend and trend.score >= 70:
        return f"{symbol} {timeframe} 趋势追随者占优"
    return f"{symbol} {timeframe} 市场结构中性"


def _report_body(snapshot: MarketSnapshot, features: MarketFeatures, signals: list[AgentSignal]) -> str:
    trend = next((s for s in signals if s.agent_type == "trend_follower"), None)
    forced = next((s for s in signals if s.agent_type == "forced_flow"), None)
    side = next((s for s in signals if s.agent_type == "sideline_flow"), None)

    parts = [
        f"{snapshot.symbol} {snapshot.timeframe} 当前价格回报为 {features.return_pct:.2f}%",
        trend.summary if trend else "",
        forced.summary if forced else "",
        side.summary if side else "",
    ]
    return " ".join(part for part in parts if part)


def _clamp(value: float, minimum: float, maximum: float) -> float:
    return max(minimum, min(maximum, value))

