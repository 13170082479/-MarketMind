from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime
from statistics import fmean
from typing import Any

from sqlalchemy import desc

from marketmind_api.db.session import SessionLocal
from marketmind_api.models.backtest import BacktestResult
from marketmind_api.models.market import Market, MarketSnapshot
from marketmind_api.models.strategy import Strategy
from marketmind_api.schemas.backtest import (
    BacktestListItem,
    BacktestPointOutput,
    BacktestResultOutput,
    BacktestTradeOutput,
)
from marketmind_engine.analysis import analyze_market_structure
from marketmind_engine.models import MarketSnapshot as EngineSnapshot


@dataclass(slots=True)
class _Position:
    side: str
    entry_time: datetime
    entry_price: float
    entry_equity: float
    quantity: float
    trade_notional: float


def list_backtests(limit: int = 20) -> list[BacktestListItem]:
    if SessionLocal is None:
        return []

    with SessionLocal() as session:
        rows = (
            session.query(BacktestResult, Strategy, Market)
            .join(Strategy, Strategy.id == BacktestResult.strategy_id)
            .join(Market, Market.id == BacktestResult.market_id)
            .order_by(desc(BacktestResult.created_at))
            .limit(limit)
            .all()
        )
        return [
            BacktestListItem(
                id=result.id,
                strategy_id=result.strategy_id,
                market_id=result.market_id,
                strategy_name=strategy.name,
                market_symbol=market.symbol,
                timeframe=market.timeframe,
                start_time=result.start_time,
                end_time=result.end_time,
                metrics=_load_json(result.metrics_json),
                created_at=result.created_at,
            )
            for result, strategy, market in rows
        ]


def get_backtest(backtest_id: int) -> BacktestResultOutput:
    if SessionLocal is None:
        raise RuntimeError("DATABASE_URL is not configured")

    with SessionLocal() as session:
        row = (
            session.query(BacktestResult, Strategy, Market)
            .join(Strategy, Strategy.id == BacktestResult.strategy_id)
            .join(Market, Market.id == BacktestResult.market_id)
            .filter(BacktestResult.id == backtest_id)
            .first()
        )
        if row is None:
            raise ValueError(f"Backtest not found: {backtest_id}")

        result, strategy, market = row
        return BacktestResultOutput(
            id=result.id,
            strategy_id=result.strategy_id,
            market_id=result.market_id,
            strategy_name=strategy.name,
            market_symbol=market.symbol,
            timeframe=market.timeframe,
            start_time=result.start_time,
            end_time=result.end_time,
            config_json=_load_json(result.config_json),
            metrics=_load_json(result.metrics_json),
            equity_curve=[BacktestPointOutput(**point) for point in _load_json(result.equity_curve_json)],
            trades=[],
            created_at=result.created_at,
        )


def run_backtest(
    strategy_id: int,
    market_id: int,
    start_time: datetime,
    end_time: datetime,
    initial_capital: float = 10_000.0,
) -> BacktestResultOutput:
    if SessionLocal is None:
        raise RuntimeError("DATABASE_URL is not configured")

    with SessionLocal() as session:
        strategy = session.get(Strategy, strategy_id)
        if strategy is None:
            raise ValueError(f"Strategy not found: {strategy_id}")

        market = session.get(Market, market_id)
        if market is None:
            raise ValueError(f"Market not found: {market_id}")

        snapshots = (
            session.query(MarketSnapshot)
            .filter(MarketSnapshot.market_id == market_id)
            .filter(MarketSnapshot.timestamp >= start_time)
            .filter(MarketSnapshot.timestamp <= end_time)
            .order_by(MarketSnapshot.timestamp.asc())
            .all()
        )
        if len(snapshots) < 2:
            raise ValueError("Not enough snapshots for backtest")

        rule = _load_json(strategy.rule_json)
        result = _simulate_backtest(strategy, market, snapshots, rule, initial_capital)

        record = BacktestResult(
            strategy_id=strategy.id,
            market_id=market.id,
            start_time=start_time,
            end_time=end_time,
            config_json=json.dumps(result["config_json"], ensure_ascii=False),
            metrics_json=json.dumps(result["metrics"], ensure_ascii=False),
            equity_curve_json=json.dumps(result["equity_curve"], ensure_ascii=False),
        )
        session.add(record)
        session.commit()
        session.refresh(record)

        return BacktestResultOutput(
            id=record.id,
            strategy_id=strategy.id,
            market_id=market.id,
            strategy_name=strategy.name,
            market_symbol=market.symbol,
            timeframe=market.timeframe,
            start_time=start_time,
            end_time=end_time,
            config_json=result["config_json"],
            metrics=result["metrics"],
            equity_curve=[BacktestPointOutput(**point) for point in result["equity_curve"]],
            trades=[BacktestTradeOutput(**trade) for trade in result["trades"]],
            created_at=record.created_at,
        )


def _simulate_backtest(
    strategy: Strategy,
    market: Market,
    snapshots: list[MarketSnapshot],
    rule: dict[str, Any],
    initial_capital: float,
) -> dict[str, Any]:
    signal_type = str(rule.get("signal_type") or "trend_follower")
    if signal_type == "abc_pullback_long":
        return _simulate_abc_pullback_backtest(strategy, market, snapshots, rule, initial_capital)
    entry_score = float(rule.get("entry_score", 70))
    exit_score = float(rule.get("exit_score", 50))
    take_profit_pct = float(rule.get("take_profit_pct", 2.0))
    stop_loss_pct = float(rule.get("stop_loss_pct", 1.0))
    position_size_pct = float(rule.get("position_size_pct", 20.0))
    position_side = str(rule.get("position_side") or "long")

    equity = float(initial_capital)
    position: _Position | None = None
    equity_curve: list[dict[str, Any]] = []
    trades: list[dict[str, Any]] = []
    peak_equity = equity
    max_drawdown = 0.0

    for snapshot in snapshots:
        engine_snapshot = EngineSnapshot(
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
        report = analyze_market_structure(engine_snapshot)
        signal = next((item for item in report.signals if item.agent_type == signal_type), None)
        signal_score = signal.score if signal is not None else 0.0
        current_price = snapshot.close

        if position is None and signal_score >= entry_score:
            trade_notional = max(equity * position_size_pct / 100.0, 1.0)
            quantity = trade_notional / max(current_price, 1e-9)
            position = _Position(
                side=position_side,
                entry_time=snapshot.timestamp,
                entry_price=current_price,
                entry_equity=equity,
                quantity=quantity,
                trade_notional=trade_notional,
            )
        elif position is not None:
            pnl_pct = _position_return_pct(position.side, position.entry_price, current_price)
            should_exit = (
                pnl_pct >= take_profit_pct
                or pnl_pct <= -stop_loss_pct
                or signal_score <= exit_score
            )
            if should_exit:
                pnl = _position_pnl(position.side, position.quantity, position.entry_price, current_price)
                equity = position.entry_equity + pnl
                trades.append(
                    {
                        "entry_time": position.entry_time,
                        "exit_time": snapshot.timestamp,
                        "side": position.side,
                        "entry_price": position.entry_price,
                        "exit_price": current_price,
                        "pnl": round(pnl, 6),
                        "return_pct": round((pnl / max(position.trade_notional, 1e-9)) * 100, 4),
                        "reason": _exit_reason(pnl_pct, take_profit_pct, stop_loss_pct, signal_score, exit_score),
                    }
                )
                position = None

        if position is not None:
            pnl = _position_pnl(position.side, position.quantity, position.entry_price, current_price)
            equity = position.entry_equity + pnl

        peak_equity = max(peak_equity, equity)
        drawdown = 0.0 if peak_equity <= 0 else (peak_equity - equity) / peak_equity * 100.0
        max_drawdown = max(max_drawdown, drawdown)
        equity_curve.append(
            {
                "time": snapshot.timestamp.isoformat(),
                "equity": round(equity, 6),
                "price": round(current_price, 6),
            }
        )
    if position is not None:
        final_price = snapshots[-1].close
        pnl = _position_pnl(position.side, position.quantity, position.entry_price, final_price)
        equity = position.entry_equity + pnl
        trades.append(
            {
                "entry_time": position.entry_time.isoformat(),
                "exit_time": snapshots[-1].timestamp.isoformat(),
                "side": position.side,
                "entry_price": position.entry_price,
                "exit_price": final_price,
                "pnl": round(pnl, 6),
                "return_pct": round((pnl / max(position.trade_notional, 1e-9)) * 100, 4),
                "reason": "eod_close",
            }
        )
        equity_curve[-1]["equity"] = round(equity, 6)

    ending_equity = equity_curve[-1]["equity"] if equity_curve else initial_capital
    winning_trades = [trade for trade in trades if trade["pnl"] > 0]
    gross_profit = sum(trade["pnl"] for trade in trades if trade["pnl"] > 0)
    gross_loss = abs(sum(trade["pnl"] for trade in trades if trade["pnl"] < 0))
    profit_factor = gross_profit / gross_loss if gross_loss > 0 else float("inf")

    metrics = {
        "initial_capital": round(initial_capital, 6),
        "ending_equity": round(ending_equity, 6),
        "net_return_pct": round(((ending_equity - initial_capital) / max(initial_capital, 1e-9)) * 100.0, 4),
        "max_drawdown_pct": round(max_drawdown, 4),
        "trade_count": float(len(trades)),
        "win_rate_pct": round((len(winning_trades) / len(trades)) * 100.0, 4) if trades else 0.0,
        "profit_factor": round(profit_factor, 4) if profit_factor != float("inf") else 9999.0,
    }

    return {
        "config_json": {
            "strategy_id": strategy.id,
            "strategy_name": strategy.name,
            "market_id": market.id,
            "signal_type": signal_type,
            "entry_score": entry_score,
            "exit_score": exit_score,
            "take_profit_pct": take_profit_pct,
            "stop_loss_pct": stop_loss_pct,
            "position_size_pct": position_size_pct,
            "position_side": position_side,
        },
        "metrics": metrics,
        "equity_curve": equity_curve,
        "trades": trades,
    }


def _simulate_abc_pullback_backtest(
    strategy: Strategy,
    market: Market,
    snapshots: list[MarketSnapshot],
    rule: dict[str, Any],
    initial_capital: float,
) -> dict[str, Any]:
    lookback_bars = max(int(rule.get("lookback_bars", 40)), 8)
    volume_window = max(int(rule.get("volume_window", 20)), 3)
    entry_score = float(rule.get("entry_score", 70))
    volume_multiplier = float(rule.get("volume_multiplier", 1.3))
    retracement_min_ratio = float(rule.get("retracement_min_ratio", 0.28))
    retracement_max_ratio = float(rule.get("retracement_max_ratio", 0.38))
    entry_reclaim_ratio = float(rule.get("entry_reclaim_ratio", 0.33))
    wick_ratio_min = float(rule.get("wick_ratio_min", 0.25))
    stop_buffer_pct = float(rule.get("stop_buffer_pct", 0.8))
    max_hold_bars = max(int(rule.get("max_hold_bars", 40)), 1)

    equity = float(initial_capital)
    position: _Position | None = None
    position_meta: dict[str, Any] | None = None
    equity_curve: list[dict[str, Any]] = []
    trades: list[dict[str, Any]] = []
    peak_equity = equity
    max_drawdown = 0.0

    for index, snapshot in enumerate(snapshots):
        current_price = snapshot.close

        if position is None:
            setup = _build_abc_pullback_setup(
                snapshots=snapshots,
                index=index,
                lookback_bars=lookback_bars,
                volume_window=volume_window,
                volume_multiplier=volume_multiplier,
                retracement_min_ratio=retracement_min_ratio,
                retracement_max_ratio=retracement_max_ratio,
                entry_reclaim_ratio=entry_reclaim_ratio,
                wick_ratio_min=wick_ratio_min,
                stop_buffer_pct=stop_buffer_pct,
            )
            if setup.get("passed") and setup["score"] >= entry_score:
                trade_notional = max(equity * float(rule.get("position_size_pct", 20.0)) / 100.0, 1.0)
                quantity = trade_notional / max(current_price, 1e-9)
                position = _Position(
                    side="long",
                    entry_time=snapshot.timestamp,
                    entry_price=current_price,
                    entry_equity=equity,
                    quantity=quantity,
                    trade_notional=trade_notional,
                )
                position_meta = {
                    "setup": setup,
                    "entry_index": index,
                    "target_price": setup["target_price"],
                    "stop_price": setup["stop_price"],
                }
        elif position is not None and position_meta is not None:
            held_bars = index - int(position_meta["entry_index"])
            target_price = float(position_meta["target_price"])
            stop_price = float(position_meta["stop_price"])
            hit_stop = snapshot.low <= stop_price
            hit_target = snapshot.high >= target_price
            should_exit = hit_stop or hit_target or held_bars >= max_hold_bars
            if should_exit:
                exit_price = stop_price if hit_stop else target_price if hit_target else current_price
                pnl = _position_pnl(position.side, position.quantity, position.entry_price, exit_price)
                equity = position.entry_equity + pnl
                trades.append(
                    {
                        "entry_time": position.entry_time.isoformat(),
                        "exit_time": snapshot.timestamp.isoformat(),
                        "side": position.side,
                        "entry_price": round(position.entry_price, 6),
                        "exit_price": round(exit_price, 6),
                        "pnl": round(pnl, 6),
                        "return_pct": round((pnl / max(position.trade_notional, 1e-9)) * 100, 4),
                        "reason": "target_hit" if hit_target else "stop_loss" if hit_stop else "max_hold",
                        "setup": position_meta["setup"],
                    }
                )
                position = None
                position_meta = None

        if position is not None:
            pnl = _position_pnl(position.side, position.quantity, position.entry_price, current_price)
            equity = position.entry_equity + pnl

        peak_equity = max(peak_equity, equity)
        drawdown = 0.0 if peak_equity <= 0 else (peak_equity - equity) / peak_equity * 100.0
        max_drawdown = max(max_drawdown, drawdown)
        equity_curve.append(
            {
                "time": snapshot.timestamp.isoformat(),
                "equity": round(equity, 6),
                "price": round(current_price, 6),
            }
        )

    if position is not None and position_meta is not None:
        final_price = snapshots[-1].close
        pnl = _position_pnl(position.side, position.quantity, position.entry_price, final_price)
        equity = position.entry_equity + pnl
        trades.append(
            {
                "entry_time": position.entry_time.isoformat(),
                "exit_time": snapshots[-1].timestamp.isoformat(),
                "side": position.side,
                "entry_price": round(position.entry_price, 6),
                "exit_price": round(final_price, 6),
                "pnl": round(pnl, 6),
                "return_pct": round((pnl / max(position.trade_notional, 1e-9)) * 100, 4),
                "reason": "eod_close",
                "setup": position_meta["setup"],
            }
        )
        equity_curve[-1]["equity"] = round(equity, 6)

    ending_equity = equity_curve[-1]["equity"] if equity_curve else initial_capital
    winning_trades = [trade for trade in trades if trade["pnl"] > 0]
    gross_profit = sum(trade["pnl"] for trade in trades if trade["pnl"] > 0)
    gross_loss = abs(sum(trade["pnl"] for trade in trades if trade["pnl"] < 0))
    profit_factor = gross_profit / gross_loss if gross_loss > 0 else float("inf")

    return {
        "config_json": {
            "strategy_id": strategy.id,
            "strategy_name": strategy.name,
            "market_id": market.id,
            "signal_type": "abc_pullback_long",
            "lookback_bars": lookback_bars,
            "volume_window": volume_window,
            "entry_score": entry_score,
            "volume_multiplier": volume_multiplier,
            "retracement_min_ratio": retracement_min_ratio,
            "retracement_max_ratio": retracement_max_ratio,
            "entry_reclaim_ratio": entry_reclaim_ratio,
            "wick_ratio_min": wick_ratio_min,
            "stop_buffer_pct": stop_buffer_pct,
            "max_hold_bars": max_hold_bars,
            "rule_definition": {
                "A": "lookback window 内的最低低点",
                "B": "A 之后到当前为止的最高高点",
                "C": "B 之后到当前为止的最低低点",
                "retracement_ratio": "(B - C) / max(B - A, epsilon)",
                "entry_reclaim_ratio": "(close - C) / max(B - C, epsilon)",
                "target_price": "B * C / A",
                "upper_wick_ratio": "(high - max(open, close)) / max(high - low, epsilon)",
            },
        },
        "metrics": {
            "initial_capital": round(initial_capital, 6),
            "ending_equity": round(ending_equity, 6),
            "net_return_pct": round(((ending_equity - initial_capital) / max(initial_capital, 1e-9)) * 100.0, 4),
            "max_drawdown_pct": round(max_drawdown, 4),
            "trade_count": float(len(trades)),
            "win_rate_pct": round((len(winning_trades) / len(trades)) * 100.0, 4) if trades else 0.0,
            "profit_factor": round(profit_factor, 4) if profit_factor != float("inf") else 9999.0,
        },
        "equity_curve": equity_curve,
        "trades": trades,
    }


def _build_abc_pullback_setup(
    snapshots: list[MarketSnapshot],
    index: int,
    lookback_bars: int,
    volume_window: int,
    volume_multiplier: float,
    retracement_min_ratio: float,
    retracement_max_ratio: float,
    entry_reclaim_ratio: float,
    wick_ratio_min: float,
    stop_buffer_pct: float,
) -> dict[str, Any]:
    start = max(0, index - lookback_bars + 1)
    window = snapshots[start : index + 1]
    if len(window) < max(lookback_bars // 2, 8):
        return {
            "passed": False,
            "failure_reason": "not_enough_history",
            "score": 0.0,
            "conditions": {"history": {"passed": False, "required": max(lookback_bars // 2, 8), "available": len(window)}},
        }

    a_idx = min(range(len(window)), key=lambda i: window[i].low)
    if a_idx >= len(window) - 2:
        return {
            "passed": False,
            "failure_reason": "missing_impulse_leg",
            "score": 0.0,
            "conditions": {"history": {"passed": False, "reason": "missing_impulse_leg"}},
        }
    b_idx = max(range(a_idx + 1, len(window)), key=lambda i: window[i].high)
    if b_idx >= len(window) - 1:
        return {
            "passed": False,
            "failure_reason": "missing_pullback_leg",
            "score": 0.0,
            "conditions": {"history": {"passed": False, "reason": "missing_pullback_leg"}},
        }
    c_idx = min(range(b_idx + 1, len(window)), key=lambda i: window[i].low)

    a = window[a_idx]
    b = window[b_idx]
    c = window[c_idx]
    current = window[-1]

    impulse = max(b.high - a.low, 1e-9)
    retracement_ratio = (b.high - c.low) / impulse
    retracement_passed = retracement_min_ratio <= retracement_ratio <= retracement_max_ratio

    range_size = max(current.high - current.low, 1e-9)
    upper_wick_ratio = (current.high - max(current.open, current.close)) / range_size
    wick_passed = upper_wick_ratio >= wick_ratio_min

    average_volume = fmean(item.volume for item in window[-volume_window:])
    if average_volume <= 0:
        return {
            "passed": False,
            "failure_reason": "invalid_volume_baseline",
            "score": 0.0,
            "conditions": {"volume": {"passed": False, "reason": "invalid_volume_baseline"}},
        }
    volume_ratio = current.volume / average_volume
    volume_passed = volume_ratio >= volume_multiplier

    reclaim_ratio = (current.close - c.low) / max(b.high - c.low, 1e-9)
    reclaim_passed = reclaim_ratio >= entry_reclaim_ratio

    bullish_close = 1.0 if current.close >= current.open else 0.0
    body_ratio = abs(current.close - current.open) / range_size

    target_price = (b.high * c.low / max(a.low, 1e-9)) if a.low > 0 else b.high
    stop_price = max(c.low * (1.0 - stop_buffer_pct / 100.0), 0.0)

    score_components = {
      "retracement": round(_score_band(retracement_ratio, 0.33, 0.06, 30.0), 2),
      "reclaim": round(_score_band(reclaim_ratio, 0.33, 0.12, 30.0), 2),
      "volume": round(_score_band(volume_ratio, volume_multiplier, 1.5, 20.0), 2),
      "wick": round(_score_band(upper_wick_ratio, wick_ratio_min, 0.35, 10.0), 2),
      "bullish_close": 10.0 if bullish_close > 0 else 0.0,
      "body_strength": round(max(0.0, min(5.0, body_ratio * 10.0)), 2),
    }
    score = sum(score_components.values())

    conditions = {
        "A_start": {
            "time": a.timestamp.isoformat(),
            "price": round(a.low, 6),
        },
        "B_peak": {
            "time": b.timestamp.isoformat(),
            "price": round(b.high, 6),
        },
        "C_pullback": {
            "time": c.timestamp.isoformat(),
            "price": round(c.low, 6),
        },
        "retracement_ratio": {
            "value": round(retracement_ratio, 4),
            "min": retracement_min_ratio,
            "max": retracement_max_ratio,
            "passed": retracement_passed,
        },
        "reclaim_ratio": {
            "value": round(reclaim_ratio, 4),
            "min": entry_reclaim_ratio,
            "passed": reclaim_passed,
        },
        "volume_ratio": {
            "value": round(volume_ratio, 4),
            "min": volume_multiplier,
            "passed": volume_passed,
        },
        "upper_wick_ratio": {
            "value": round(upper_wick_ratio, 4),
            "min": wick_ratio_min,
            "passed": wick_passed,
        },
        "bullish_close": {
            "value": bullish_close,
            "passed": bullish_close > 0,
        },
        "stop_buffer_pct": stop_buffer_pct,
    }

    failed_condition = next(
        (
            name
            for name in ["retracement_ratio", "reclaim_ratio", "volume_ratio", "upper_wick_ratio", "bullish_close"]
            if not bool(conditions[name]["passed"])
        ),
        None,
    )
    failure_reasons = [
        reason
        for reason, passed in [
            ("history_window_ready", len(window) >= max(lookback_bars // 2, 8)),
            ("impulse_leg_found", a_idx < len(window) - 2),
            ("pullback_leg_found", b_idx < len(window) - 1),
            ("retracement_band", retracement_passed),
            ("upper_wick", wick_passed),
            ("volume_surge", volume_passed),
            ("reclaim_confirmation", reclaim_passed),
            ("bullish_close", bullish_close > 0),
        ]
        if not passed
    ]

    return {
        "passed": failed_condition is None,
        "failure_reason": failed_condition,
        "failure_reasons": failure_reasons,
        "score": round(min(100.0, score), 2),
        "score_breakdown": score_components,
        "A": conditions["A_start"],
        "B": conditions["B_peak"],
        "C": conditions["C_pullback"],
        "retracement_ratio": round(retracement_ratio, 4),
        "reclaim_ratio": round(reclaim_ratio, 4),
        "volume_ratio": round(volume_ratio, 4),
        "upper_wick_ratio": round(upper_wick_ratio, 4),
        "body_ratio": round(body_ratio, 4),
        "target_price": round(target_price, 6),
        "stop_price": round(stop_price, 6),
        "conditions": conditions,
    }


def _score_band(value: float, target: float, tolerance: float, max_score: float) -> float:
    distance = abs(value - target)
    if distance >= tolerance:
        return 0.0
    return max(0.0, max_score * (1.0 - distance / max(tolerance, 1e-9)))


def _position_return_pct(side: str, entry_price: float, price: float) -> float:
    if side == "short":
        return ((entry_price - price) / max(entry_price, 1e-9)) * 100.0
    return ((price - entry_price) / max(entry_price, 1e-9)) * 100.0


def _position_pnl(side: str, quantity: float, entry_price: float, price: float) -> float:
    if side == "short":
        return quantity * (entry_price - price)
    return quantity * (price - entry_price)


def _exit_reason(pnl_pct: float, take_profit_pct: float, stop_loss_pct: float, signal_score: float, exit_score: float) -> str:
    if pnl_pct >= take_profit_pct:
        return "take_profit"
    if pnl_pct <= -stop_loss_pct:
        return "stop_loss"
    if signal_score <= exit_score:
        return "signal_fade"
    return "manual_close"


def _load_json(raw: str | dict[str, Any] | None) -> dict[str, Any]:
    if raw is None:
        return {}
    if isinstance(raw, dict):
        return raw
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return {}
