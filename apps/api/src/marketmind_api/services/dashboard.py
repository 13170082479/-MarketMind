from __future__ import annotations

from marketmind_api.db.session import SessionLocal
from marketmind_api.models.market import Market, MarketSnapshot
from marketmind_api.schemas.dashboard import AgentCard, DashboardSummary, MarketScanItem
from marketmind_engine.analysis import analyze_market_structure
from marketmind_engine.models import MarketSnapshot as EngineSnapshot, MarketStructureReport


def build_dashboard_summary() -> DashboardSummary:
    if SessionLocal is None:
        return _empty_summary()

    with SessionLocal() as session:
        markets = (
            session.query(Market)
            .filter(Market.is_active.is_(True))
            .order_by(Market.symbol.asc(), Market.timeframe.asc())
            .all()
        )
        if not markets:
            return _empty_summary()

        scans: list[tuple[Market, MarketSnapshot, MarketStructureReport]] = []
        for market in markets:
            snapshot = (
                session.query(MarketSnapshot)
                .filter(MarketSnapshot.market_id == market.id)
                .order_by(MarketSnapshot.timestamp.desc())
                .first()
            )
            if snapshot is None:
                continue

            report = analyze_market_structure(_to_engine_snapshot(market, snapshot))
            scans.append((market, snapshot, report))

        if not scans:
            return _empty_summary()

        primary_market, _, primary_report = _choose_primary_scan(scans)

        scan_items = [
            MarketScanItem(
                symbol=market.symbol,
                timeframe=market.timeframe,
                structure=_structure_label(report),
                pressure_side=_dominant_pressure(report.signals),
                risk_level=_risk_level(report.signals),
                score=_market_score(report.signals),
                summary=report.body,
            )
            for market, _, report in scans
        ]

        agents = [
            AgentCard(
                name=_agent_display_name(signal.agent_type),
                score=signal.score,
                pressure_level=signal.pressure_level,
                fill=_fill_color(signal.pressure_level),
                summary=signal.summary,
            )
            for signal in primary_report.signals
        ]

        return DashboardSummary(
            headline=primary_report.headline,
            subtitle=primary_report.body,
            primary_symbol=primary_market.symbol,
            primary_timeframe=primary_market.timeframe,
            scan_items=scan_items,
            agents=agents,
            report=[signal.summary for signal in primary_report.signals],
        )


def _to_engine_snapshot(market: Market, snapshot: MarketSnapshot) -> EngineSnapshot:
    return EngineSnapshot(
        symbol=market.symbol,
        timeframe=market.timeframe,
        timestamp=snapshot.timestamp,
        open=snapshot.open,
        high=snapshot.high,
        low=snapshot.low,
        close=snapshot.close,
        volume=snapshot.volume,
        funding_rate=snapshot.funding_rate,
        open_interest=snapshot.open_interest,
        long_short_ratio=snapshot.long_short_ratio,
    )


def _choose_primary_scan(scans: list[tuple[Market, MarketSnapshot, MarketStructureReport]]):
    preferred = next(
        (
            (market, snapshot, report)
            for market, snapshot, report in scans
            if market.symbol == "BTCUSDT" and market.timeframe == "15m"
        ),
        None,
    )
    if preferred is not None:
        return preferred
    return scans[0]


def _agent_display_name(agent_type: str) -> str:
    return {
        "trend_follower": "趋势追随者",
        "mean_reversion": "逆势交易者",
        "forced_flow": "被迫交易者",
        "sideline_flow": "场外资金",
    }.get(agent_type, agent_type)


def _dominant_pressure(signals) -> str:
    forced = next((signal for signal in signals if signal.agent_type == "forced_flow"), None)
    if forced and forced.score >= 80:
        return "被迫交易"
    trend = next((signal for signal in signals if signal.agent_type == "trend_follower"), None)
    if trend and trend.score >= 70:
        return "趋势主导"
    return "观望资金"


def _risk_level(signals) -> str:
    forced = next((signal for signal in signals if signal.agent_type == "forced_flow"), None)
    if forced and forced.score >= 80:
        return "高"
    trend = next((signal for signal in signals if signal.agent_type == "trend_follower"), None)
    if trend and trend.score >= 60:
        return "中"
    return "低"


def _structure_label(report) -> str:
    forced = next((signal for signal in report.signals if signal.agent_type == "forced_flow"), None)
    trend = next((signal for signal in report.signals if signal.agent_type == "trend_follower"), None)
    mean = next((signal for signal in report.signals if signal.agent_type == "mean_reversion"), None)
    side = next((signal for signal in report.signals if signal.agent_type == "sideline_flow"), None)

    candidates = [
        (forced.score if forced else 0.0, "被迫交易主导"),
        (trend.score if trend else 0.0, "趋势主导"),
        (mean.score if mean else 0.0, "逆势修复"),
        (side.score if side else 0.0, "观望整理"),
    ]
    return max(candidates, key=lambda item: item[0])[1]


def _market_score(signals) -> float:
    if not signals:
        return 0.0
    return round(sum(signal.score for signal in signals) / len(signals), 2)


def _fill_color(pressure_level: str) -> str:
    return {
        "high": "#ef4444",
        "medium": "#f59e0b",
        "low": "#22c55e",
    }.get(pressure_level, "#60a5fa")


def _empty_summary() -> DashboardSummary:
    return DashboardSummary(
        headline="等待 Binance 数据",
        subtitle="当前没有可用的真实市场摘要数据。",
        primary_symbol=None,
        primary_timeframe=None,
        scan_items=[],
        agents=[],
        report=[],
    )
