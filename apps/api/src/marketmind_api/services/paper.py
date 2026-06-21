from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Iterable

from sqlalchemy.exc import OperationalError

from marketmind_api.core.config import settings
from marketmind_api.db.session import SessionLocal
from marketmind_api.models.market import Market, MarketSnapshot
from marketmind_api.models.paper import PaperAccount, PaperHiddenMarker, PaperOrder, PaperPosition, PaperTrade
from marketmind_api.models.strategy import Strategy
from marketmind_api.models.user import User
from marketmind_api.schemas.paper import (
    PaperAccountOutput,
    PaperActionRequest,
    PaperMarkerOutput,
    PaperOrderOutput,
    PaperPositionOutput,
    PaperStateOutput,
    PaperTradeOutput,
)
from marketmind_api.services.binance import BinanceClient
from marketmind_engine.analysis import analyze_market_structure
from marketmind_engine.models import MarketSnapshot as EngineSnapshot

DEFAULT_PAPER_EMAIL = "paper@marketmind.local"
DEFAULT_INITIAL_BALANCE = 10_000.0
DEFAULT_STRATEGY_FALLBACK = "Manual Sim"


@dataclass(slots=True)
class PaperMarketContext:
    market: Market
    live_price: float
    live_timestamp: datetime
    market_report: dict
    agent_snapshots: dict[str, dict]


def build_paper_state(market_id: int | None = None) -> PaperStateOutput:
    if SessionLocal is None:
        raise RuntimeError("DATABASE_URL is not configured")

    with SessionLocal() as session:
        account = ensure_paper_account(session)
        sync_pending_limit_orders(session)
        sync_auto_closures(session)

        markets = _paper_markets(session)
        selected_market = _resolve_market(session, market_id, markets)
        open_positions = _list_positions(session, account.id, status="open")
        market_contexts = _build_market_context_map(
            session,
            [selected_market, *[session.get(Market, position.market_id) for position in open_positions]],
        )
        selected_context = market_contexts.get(selected_market.id) or _build_market_context(session, selected_market)
        recent_orders = _list_orders(session, account.id, limit=20)
        open_orders = [order for order in recent_orders if order.status == "pending"]
        recent_trades = _list_trades(session, account.id, limit=20)
        hidden_marker_keys = _hidden_marker_key_set(session, account.id)

        unrealized_pnl = float(_calculate_unrealized_pnl_from_contexts(open_positions, market_contexts))
        realized_pnl = float(sum(float(trade.pnl or 0.0) for trade in recent_trades))
        win_rate_pct = _calculate_win_rate(recent_trades)
        max_drawdown_pct = _calculate_max_drawdown(recent_trades, unrealized_pnl)
        current_equity = float(DEFAULT_INITIAL_BALANCE) + realized_pnl + unrealized_pnl

        account.balance = current_equity - unrealized_pnl
        account.available_balance = account.balance - _sum_margin(open_positions) - _sum_reserved_margin(open_orders)
        account.equity = current_equity
        try:
            session.commit()
        except OperationalError as exc:
            session.rollback()
            if "readonly database" not in str(exc).lower():
                raise

        markers = _build_markers(session, account.id, recent_orders, recent_trades, open_positions, hidden_marker_keys)

        return PaperStateOutput(
            account=_to_account_output(account),
            live_market_id=selected_market.id,
            live_symbol=selected_market.symbol,
            live_timeframe=selected_market.timeframe,
            live_price=selected_context.live_price,
            unrealized_pnl=round(unrealized_pnl, 6),
            realized_pnl=round(realized_pnl, 6),
            win_rate_pct=round(win_rate_pct, 2),
            max_drawdown_pct=round(max_drawdown_pct, 2),
            open_positions=_to_position_outputs(session, open_positions),
            open_orders=_to_order_outputs(session, open_orders),
            recent_orders=_to_order_outputs(session, recent_orders),
            recent_trades=_to_trade_outputs(session, recent_trades),
            markers=markers,
            market_report=selected_context.market_report,
            updated_at=datetime.now(tz=timezone.utc),
        )


def execute_paper_action(payload: PaperActionRequest) -> PaperStateOutput:
    if SessionLocal is None:
        raise RuntimeError("DATABASE_URL is not configured")

    with SessionLocal() as session:
        account = ensure_paper_account(session)
        market = session.get(Market, payload.market_id)
        if market is None:
            raise ValueError(f"Market {payload.market_id} not found")

        sync_auto_closures(session)
        context = _build_market_context(session, market)
        strategy = session.get(Strategy, payload.strategy_id) if payload.strategy_id else None
        if payload.action in {"open_long", "open_short"}:
            side = "long" if payload.action == "open_long" else "short"
            if payload.order_type == "limit":
                if payload.limit_price is None:
                    raise ValueError("Limit order requires limit_price")
                _create_limit_open_order(
                    session=session,
                    account=account,
                    market=market,
                    context=context,
                    side=side,
                    strategy=strategy,
                    notional_usdt=payload.notional_usdt,
                    leverage=payload.leverage,
                    take_profit_pct=payload.take_profit_pct,
                    stop_loss_pct=payload.stop_loss_pct,
                    limit_price=payload.limit_price,
                    user_reason=payload.user_reason,
                )
            else:
                position = _open_position(
                    session=session,
                    account=account,
                    market=market,
                    context=context,
                    side=side,
                    strategy=strategy,
                    notional_usdt=payload.notional_usdt,
                    leverage=payload.leverage,
                    take_profit_pct=payload.take_profit_pct,
                    stop_loss_pct=payload.stop_loss_pct,
                    user_reason=payload.user_reason,
                )
                _create_order(
                    session=session,
                    account=account,
                    position=position,
                    market=market,
                    strategy=strategy,
                    order_type="market_open",
                    side=position.side,
                    price=context.live_price,
                    quantity=position.qty,
                    leverage=position.leverage,
                    take_profit_price=position.take_profit_price,
                    stop_loss_price=position.stop_loss_price,
                    reason_json={
                        "user_reason": payload.user_reason,
                        "action": payload.action,
                        "order_type": "market",
                        "market_report": context.market_report,
                        "agent_snapshots": context.agent_snapshots,
                    },
                    snapshot_json=_snapshot_payload(
                        context,
                        position.side,
                        payload.user_reason,
                        action=payload.action,
                        strategy_id=strategy.id if strategy is not None else None,
                        order_type="market",
                    ),
                )
                _create_protection_orders(
                    session=session,
                    account=account,
                    position=position,
                    market=market,
                    strategy=strategy,
                    context=context,
                    user_reason=payload.user_reason,
                )
        else:
            position = _resolve_position(session, account.id, payload.market_id, payload.position_id)
            if position is None:
                raise ValueError("No open position found for this market")
            reason = payload.action
            _close_position(
                session=session,
                account=account,
                position=position,
                market=market,
                context=context,
                close_reason=reason,
                user_reason=payload.user_reason,
            )

        try:
            session.commit()
        except OperationalError as exc:
            session.rollback()
            if "readonly database" not in str(exc).lower():
                raise
        return build_paper_state(payload.market_id)


def delete_paper_marker(source_type: str, source_id: int, market_id: int | None = None) -> PaperStateOutput:
    if SessionLocal is None:
        raise RuntimeError("DATABASE_URL is not configured")

    normalized_type = source_type.strip().lower()
    if normalized_type not in {"order", "trade"}:
        raise ValueError("Invalid marker source type")
    if source_id <= 0:
        raise ValueError("Invalid marker source id")

    with SessionLocal() as session:
        account = ensure_paper_account(session)
        marker = (
            session.query(PaperHiddenMarker)
            .filter(PaperHiddenMarker.paper_account_id == account.id)
            .filter(PaperHiddenMarker.source_type == normalized_type)
            .filter(PaperHiddenMarker.source_id == source_id)
            .first()
        )
        if marker is None:
            marker = PaperHiddenMarker(
                paper_account_id=account.id,
                source_type=normalized_type,
                source_id=source_id,
            )
            session.add(marker)
            session.flush()
        session.commit()
        return build_paper_state(market_id)


def ensure_paper_account(session) -> PaperAccount:
    user = session.query(User).filter(User.email == DEFAULT_PAPER_EMAIL).first()
    if user is None:
        user = User(email=DEFAULT_PAPER_EMAIL, password_hash="paper-only", role="paper")
        session.add(user)
        session.flush()

    account = session.query(PaperAccount).filter(PaperAccount.user_id == user.id).first()
    if account is None:
        account = PaperAccount(
            user_id=user.id,
            balance=DEFAULT_INITIAL_BALANCE,
            available_balance=DEFAULT_INITIAL_BALANCE,
            equity=DEFAULT_INITIAL_BALANCE,
        )
        session.add(account)
        session.flush()
    return account


def sync_auto_closures(session) -> None:
    open_positions = session.query(PaperPosition).filter(PaperPosition.status == "open").all()
    if not open_positions:
        return

    markets_by_id = {market.id: market for market in session.query(Market).filter(Market.id.in_({p.market_id for p in open_positions})).all()}
    context_cache: dict[int, PaperMarketContext] = {}

    for position in open_positions:
        market = markets_by_id.get(position.market_id)
        if market is None:
            continue
        context = context_cache.get(market.id)
        if context is None:
            context = _build_market_context(session, market)
            context_cache[market.id] = context
        if _should_take_profit(position, context.live_price):
            _close_position(
                session=session,
                account=_account_for_position(session, position.paper_account_id),
                position=position,
                market=market,
                context=context,
                close_reason="take_profit",
                user_reason="auto take profit",
            )
        elif _should_stop_loss(position, context.live_price):
            _close_position(
                session=session,
                account=_account_for_position(session, position.paper_account_id),
                position=position,
                market=market,
                context=context,
                close_reason="stop_loss",
                user_reason="auto stop loss",
            )


def sync_pending_limit_orders(session) -> None:
    pending_orders = (
        session.query(PaperOrder)
        .filter(PaperOrder.status == "pending", PaperOrder.order_type == "limit_open")
        .all()
    )
    if not pending_orders:
        return

    markets_by_id = {market.id: market for market in session.query(Market).filter(Market.id.in_({o.market_id for o in pending_orders})).all()}
    context_cache: dict[int, PaperMarketContext] = {}

    for order in pending_orders:
        market = markets_by_id.get(order.market_id)
        if market is None:
            continue
        context = context_cache.get(market.id)
        if context is None:
            context = _build_market_context(session, market)
            context_cache[market.id] = context

        limit_price = float(order.price)
        if not _should_fill_limit_open(order.side, context.live_price, limit_price):
            continue

        strategy = session.get(Strategy, order.strategy_id) if order.strategy_id is not None else None
        notional_usdt = float(_reason_json_value(order.reason_json, "notional_usdt", order.quantity * order.price))
        leverage = float(order.leverage)
        margin = float(_reason_json_value(order.reason_json, "reserved_margin", notional_usdt / leverage))
        position = _open_position(
            session=session,
            account=_account_for_position(session, order.paper_account_id),
            market=market,
            context=context,
            side=order.side,
            strategy=strategy,
            notional_usdt=notional_usdt,
            leverage=leverage,
            take_profit_pct=None,
            stop_loss_pct=None,
            user_reason=str(_reason_json_value(order.reason_json, "user_reason", "limit open")),
            entry_price=limit_price,
            reserve_margin=False,
        )
        position.qty = float(order.quantity)
        position.leverage = leverage
        position.margin = margin
        position.take_profit_price = order.take_profit_price
        position.stop_loss_price = order.stop_loss_price
        position.snapshot_json = json.dumps(
            {
                "entry": json.loads(order.snapshot_json) if order.snapshot_json else None,
                "fill": _snapshot_payload(
                    context,
                    order.side,
                    str(_reason_json_value(order.reason_json, "user_reason", "limit open")),
                    action=f"open_{order.side}",
                    strategy_id=order.strategy_id,
                    order_type="limit",
                    limit_price=limit_price,
                ),
            },
            ensure_ascii=False,
        )
        session.flush()
        order.position_id = position.id
        order.status = "filled"
        order.filled_at = datetime.now(tz=timezone.utc)
        order.reason_json = json.dumps(
            {
                **_parse_json(order.reason_json),
                "filled_price": limit_price,
                "filled_at": order.filled_at.isoformat(),
            },
            ensure_ascii=False,
        )
        _create_protection_orders(
            session=session,
            account=_account_for_position(session, order.paper_account_id),
            position=position,
            market=market,
            strategy=strategy,
            context=context,
            user_reason=str(_reason_json_value(order.reason_json, "user_reason", "limit open")),
        )


def _paper_markets(session) -> list[Market]:
    return (
        session.query(Market)
        .filter(Market.is_active.is_(True))
        .order_by(Market.symbol.asc(), Market.timeframe.asc())
        .all()
    )


def _resolve_market(session, market_id: int | None, markets: Iterable[Market]) -> Market:
    market_list = list(markets)
    if market_id is not None:
        found = next((market for market in market_list if market.id == market_id), None)
        if found is not None:
            return found
        found = session.get(Market, market_id)
        if found is not None:
            return found
    if market_list:
        return market_list[0]
    raise ValueError("No active markets available")


def _build_market_context(session, market: Market) -> PaperMarketContext:
    client = BinanceClient(
        rest_base_url=settings.binance_rest_base_url,
        ws_base_url=settings.binance_ws_base_url,
        futures_ws_base_url=settings.binance_futures_ws_base_url,
    )
    live_candle = None
    try:
        live_candle = client.fetch_latest_candle(market.symbol, "1m")
    except Exception:
        live_candle = None

    latest_snapshot = (
        session.query(MarketSnapshot)
        .filter(MarketSnapshot.market_id == market.id)
        .order_by(MarketSnapshot.timestamp.desc())
        .first()
    )

    if live_candle is not None:
        live_timestamp = live_candle.open_time
        live_price = float(live_candle.close)
    elif latest_snapshot is not None:
        live_timestamp = latest_snapshot.timestamp
        live_price = float(latest_snapshot.close)
    else:
        live_timestamp = datetime.now(tz=timezone.utc)
        live_price = 0.0

    base_snapshot = latest_snapshot or _synthetic_snapshot(market, live_timestamp, live_price)
    snapshot = EngineSnapshot(
        symbol=market.symbol,
        timeframe=market.timeframe,
        timestamp=live_timestamp,
        open=base_snapshot.open,
        high=max(base_snapshot.high, live_price),
        low=min(base_snapshot.low, live_price) if live_price > 0 else base_snapshot.low,
        close=live_price if live_price > 0 else base_snapshot.close,
        volume=base_snapshot.volume,
        funding_rate=base_snapshot.funding_rate,
        open_interest=base_snapshot.open_interest,
        long_short_ratio=base_snapshot.long_short_ratio,
    )
    report = analyze_market_structure(snapshot)
    agent_snapshots = {
        signal.agent_type: {
            "agent_type": signal.agent_type,
            "score": signal.score,
            "pressure_level": signal.pressure_level,
            "summary": signal.summary,
            "evidence": signal.evidence,
        }
        for signal in report.signals
    }
    return PaperMarketContext(
        market=market,
        live_price=live_price,
        live_timestamp=live_timestamp,
        market_report={
            "headline": report.headline,
            "body": report.body,
            "feature_summary": report.feature_summary,
            "signals": list(agent_snapshots.values()),
        },
        agent_snapshots=agent_snapshots,
    )


def _hidden_marker_key_set(session, account_id: int) -> set[tuple[str, int]]:
    rows = (
        session.query(PaperHiddenMarker.source_type, PaperHiddenMarker.source_id)
        .filter(PaperHiddenMarker.paper_account_id == account_id)
        .all()
    )
    return {(str(source_type), int(source_id)) for source_type, source_id in rows}


def _build_market_context_map(session, markets: Iterable[Market | None]) -> dict[int, PaperMarketContext]:
    contexts: dict[int, PaperMarketContext] = {}
    for market in markets:
        if market is None or market.id in contexts:
            continue
        contexts[market.id] = _build_market_context(session, market)
    return contexts


def _synthetic_snapshot(market: Market, timestamp: datetime, live_price: float) -> MarketSnapshot:
    return MarketSnapshot(
        market_id=market.id,
        timestamp=timestamp,
        open=live_price,
        high=live_price,
        low=live_price,
        close=live_price,
        volume=0.0,
        funding_rate=None,
        open_interest=None,
        long_short_ratio=None,
        extra_json=None,
    )


def _open_position(
    *,
    session,
    account: PaperAccount,
    market: Market,
    context: PaperMarketContext,
    side: str,
    strategy: Strategy | None,
    notional_usdt: float,
    leverage: float,
    take_profit_pct: float | None,
    stop_loss_pct: float | None,
    user_reason: str,
    entry_price: float | None = None,
    reserve_margin: bool = True,
) -> PaperPosition:
    price = float(entry_price if entry_price is not None else context.live_price)
    if price <= 0:
        raise ValueError("Live price is unavailable")

    margin = notional_usdt / leverage
    if reserve_margin and float(account.available_balance) < margin:
        raise ValueError("Insufficient available balance")

    qty = notional_usdt / price
    take_profit_price = _derive_target_price(side, price, take_profit_pct, True) if take_profit_pct else None
    stop_loss_price = _derive_target_price(side, price, stop_loss_pct, False) if stop_loss_pct else None

    position = PaperPosition(
        paper_account_id=account.id,
        market_id=market.id,
        strategy_id=strategy.id if strategy is not None else None,
        side=side,
        status="open",
        entry_price=price,
        qty=qty,
        leverage=leverage,
        margin=margin,
        take_profit_price=take_profit_price,
        stop_loss_price=stop_loss_price,
        open_reason=user_reason or "manual open",
        snapshot_json=json.dumps(
            _snapshot_payload(
                context,
                side,
                user_reason,
                action=f"open_{side}",
                strategy_id=strategy.id if strategy is not None else None,
                notional_usdt=notional_usdt,
                leverage=leverage,
            ),
            ensure_ascii=False,
        ),
    )
    session.add(position)
    session.flush()

    if reserve_margin:
        account.available_balance = float(account.available_balance) - margin

    return position


def _close_position(
    *,
    session,
    account: PaperAccount,
    position: PaperPosition,
    market: Market,
    context: PaperMarketContext,
    close_reason: str,
    user_reason: str,
) -> PaperTrade:
    if position.status != "open":
        raise ValueError("Position is already closed")

    exit_price = context.live_price
    pnl = _calculate_pnl(position.side, float(position.qty), float(position.entry_price), exit_price)
    pnl_pct = (pnl / max(float(position.margin), 1e-9)) * 100.0

    position.status = "closed"
    position.exit_price = exit_price
    position.pnl = pnl
    position.pnl_pct = pnl_pct
    position.close_reason = close_reason
    position.closed_at = datetime.now(tz=timezone.utc)
    position.snapshot_json = json.dumps(
        {
            "entry": json.loads(position.snapshot_json) if position.snapshot_json else None,
            "exit": _snapshot_payload(
                context,
                position.side,
                user_reason,
                action=close_reason,
                strategy_id=position.strategy_id,
            ),
        },
        ensure_ascii=False,
    )

    account.balance = float(account.balance) + pnl
    account.available_balance = float(account.available_balance) + float(position.margin) + pnl

    order = _create_order(
        session=session,
        account=account,
        position=position,
        market=market,
        strategy=session.get(Strategy, position.strategy_id) if position.strategy_id is not None else None,
        order_type=close_reason,
        side=position.side,
        price=exit_price,
        quantity=float(position.qty),
        leverage=float(position.leverage),
        reason_json={
            "user_reason": user_reason,
            "close_reason": close_reason,
            "market_report": context.market_report,
            "agent_snapshots": context.agent_snapshots,
        },
        snapshot_json=_snapshot_payload(
            context,
            position.side,
            user_reason,
            action=close_reason,
            strategy_id=position.strategy_id,
        ),
    )

    trade = PaperTrade(
        paper_account_id=account.id,
        market_id=market.id,
        side=position.side,
        entry_price=float(position.entry_price),
        exit_price=exit_price,
        qty=float(position.qty),
        pnl=pnl,
        reason_json=json.dumps(
            {
                "close_reason": close_reason,
                "user_reason": user_reason,
                "order_id": order.id,
            },
            ensure_ascii=False,
        ),
        snapshot_json=json.dumps(
            {
                "entry": json.loads(position.snapshot_json)["entry"] if position.snapshot_json else None,
                "exit": _snapshot_payload(
                    context,
                    position.side,
                    user_reason,
                    action=close_reason,
                    strategy_id=position.strategy_id,
                ),
                "market_report": context.market_report,
                "agent_snapshots": context.agent_snapshots,
                "leverage": position.leverage,
                "pnl_pct": pnl_pct,
                "position_id": position.id,
            },
            ensure_ascii=False,
        ),
    )
    session.add(trade)
    session.flush()
    _settle_related_orders(session, position, close_reason, exit_price)
    return trade


def _create_order(
    *,
    session,
    account: PaperAccount,
    position: PaperPosition | None,
    market: Market,
    strategy: Strategy | None,
    order_type: str,
    side: str,
    price: float,
    quantity: float,
    leverage: float,
    take_profit_price: float | None = None,
    stop_loss_price: float | None = None,
    reason_json: dict | None = None,
    snapshot_json: dict | None = None,
    status: str = "filled",
    filled_at: datetime | None = None,
) -> PaperOrder:
    order = PaperOrder(
        paper_account_id=account.id,
        position_id=position.id if position is not None else None,
        market_id=market.id,
        strategy_id=strategy.id if strategy is not None else None,
        order_type=order_type,
        side=side,
        status=status,
        price=price,
        quantity=quantity,
        leverage=leverage,
        take_profit_price=take_profit_price,
        stop_loss_price=stop_loss_price,
        reason_json=json.dumps(reason_json or {}, ensure_ascii=False),
        snapshot_json=json.dumps(snapshot_json or {}, ensure_ascii=False),
        filled_at=filled_at or (datetime.now(tz=timezone.utc) if status == "filled" else None),
    )
    session.add(order)
    session.flush()
    return order


def _create_limit_open_order(
    *,
    session,
    account: PaperAccount,
    market: Market,
    context: PaperMarketContext,
    side: str,
    strategy: Strategy | None,
    notional_usdt: float,
    leverage: float,
    take_profit_pct: float | None,
    stop_loss_pct: float | None,
    limit_price: float,
    user_reason: str,
) -> PaperOrder:
    margin = notional_usdt / leverage
    if float(account.available_balance) < margin:
        raise ValueError("Insufficient available balance")

    account.available_balance = float(account.available_balance) - margin
    order = _create_order(
        session=session,
        account=account,
        position=None,
        market=market,
        strategy=strategy,
        order_type="limit_open",
        side=side,
        price=limit_price,
        quantity=notional_usdt / limit_price,
        leverage=leverage,
        take_profit_price=_derive_target_price(side, limit_price, take_profit_pct, True) if take_profit_pct else None,
        stop_loss_price=_derive_target_price(side, limit_price, stop_loss_pct, False) if stop_loss_pct else None,
        reason_json={
            "user_reason": user_reason or "manual limit open",
            "action": f"open_{side}",
            "order_type": "limit",
            "notional_usdt": notional_usdt,
            "limit_price": limit_price,
            "reserved_margin": margin,
            "market_report": context.market_report,
            "agent_snapshots": context.agent_snapshots,
        },
        snapshot_json=_snapshot_payload(
            context,
            side,
            user_reason,
            action=f"open_{side}",
            strategy_id=strategy.id if strategy is not None else None,
            notional_usdt=notional_usdt,
            leverage=leverage,
            order_type="limit",
            limit_price=limit_price,
        ),
        status="pending",
    )
    return order


def _create_protection_orders(
    *,
    session,
    account: PaperAccount,
    position: PaperPosition,
    market: Market,
    strategy: Strategy | None,
    context: PaperMarketContext,
    user_reason: str,
) -> None:
    protection_orders: list[tuple[str, float]] = []
    if position.take_profit_price is not None:
        protection_orders.append(("take_profit", float(position.take_profit_price)))
    if position.stop_loss_price is not None:
        protection_orders.append(("stop_loss", float(position.stop_loss_price)))

    for order_type, trigger_price in protection_orders:
        _create_order(
            session=session,
            account=account,
            position=position,
            market=market,
            strategy=strategy,
            order_type=order_type,
            side=position.side,
            price=trigger_price,
            quantity=float(position.qty),
            leverage=float(position.leverage),
            take_profit_price=position.take_profit_price,
            stop_loss_price=position.stop_loss_price,
            reason_json={
                "user_reason": user_reason,
                "action": f"protect_{order_type}",
                "market_report": context.market_report,
                "agent_snapshots": context.agent_snapshots,
                "linked_position_id": position.id,
            },
            snapshot_json=_snapshot_payload(
                context,
                position.side,
                user_reason,
                action=order_type,
                strategy_id=position.strategy_id,
            ),
            status="pending",
        )


def _resolve_position(session, account_id: int, market_id: int, position_id: int | None) -> PaperPosition | None:
    query = session.query(PaperPosition).filter(
        PaperPosition.paper_account_id == account_id,
        PaperPosition.market_id == market_id,
        PaperPosition.status == "open",
    )
    if position_id is not None:
        query = query.filter(PaperPosition.id == position_id)
    return query.order_by(PaperPosition.opened_at.asc()).first()


def _account_for_position(session, account_id: int) -> PaperAccount:
    account = session.get(PaperAccount, account_id)
    if account is None:
        raise ValueError("Paper account not found")
    return account


def _list_positions(session, account_id: int, status: str | None = None) -> list[PaperPosition]:
    query = session.query(PaperPosition).filter(PaperPosition.paper_account_id == account_id)
    if status is not None:
        query = query.filter(PaperPosition.status == status)
    return query.order_by(PaperPosition.opened_at.desc()).all()


def _list_orders(session, account_id: int, limit: int = 20) -> list[PaperOrder]:
    return (
        session.query(PaperOrder)
        .filter(PaperOrder.paper_account_id == account_id)
        .order_by(PaperOrder.created_at.desc())
        .limit(limit)
        .all()
    )


def _list_trades(session, account_id: int, limit: int = 20) -> list[PaperTrade]:
    return (
        session.query(PaperTrade)
        .filter(PaperTrade.paper_account_id == account_id)
        .order_by(PaperTrade.created_at.desc())
        .limit(limit)
        .all()
    )


def _to_account_output(account: PaperAccount) -> PaperAccountOutput:
    return PaperAccountOutput(
        id=account.id,
        user_id=account.user_id,
        balance=float(account.balance),
        available_balance=float(account.available_balance),
        equity=float(account.equity),
        created_at=account.created_at,
    )


def _to_position_outputs(session, positions: list[PaperPosition]) -> list[PaperPositionOutput]:
    return [
        PaperPositionOutput(
            id=position.id,
            market_id=position.market_id,
            strategy_id=position.strategy_id,
            market_symbol=_market_symbol(session, position.market_id),
            timeframe=_market_timeframe(session, position.market_id),
            strategy_name=_strategy_name(session, position.strategy_id),
            side=position.side,
            status=position.status,
            entry_price=float(position.entry_price),
            qty=float(position.qty),
            leverage=float(position.leverage),
            margin=float(position.margin),
            take_profit_price=position.take_profit_price,
            stop_loss_price=position.stop_loss_price,
            exit_price=position.exit_price,
            pnl=position.pnl,
            pnl_pct=position.pnl_pct,
            open_reason=position.open_reason,
            close_reason=position.close_reason,
            snapshot_json=json.loads(position.snapshot_json) if position.snapshot_json else None,
            opened_at=position.opened_at,
            closed_at=position.closed_at,
        )
        for position in positions
    ]


def _to_order_outputs(session, orders: list[PaperOrder]) -> list[PaperOrderOutput]:
    return [
        PaperOrderOutput(
            id=order.id,
            position_id=order.position_id,
            market_id=order.market_id,
            strategy_id=order.strategy_id,
            market_symbol=_market_symbol(session, order.market_id),
            timeframe=_market_timeframe(session, order.market_id),
            strategy_name=_strategy_name(session, order.strategy_id),
            order_type=order.order_type,
            side=order.side,
            status=order.status,
            price=float(order.price),
            quantity=float(order.quantity),
            leverage=float(order.leverage),
            take_profit_price=order.take_profit_price,
            stop_loss_price=order.stop_loss_price,
            reason_json=json.loads(order.reason_json) if order.reason_json else None,
            snapshot_json=json.loads(order.snapshot_json) if order.snapshot_json else None,
            created_at=order.created_at,
            filled_at=order.filled_at,
        )
        for order in orders
    ]


def _to_trade_outputs(session, trades: list[PaperTrade]) -> list[PaperTradeOutput]:
    return [
        PaperTradeOutput(
            id=trade.id,
            paper_account_id=trade.paper_account_id,
            market_id=trade.market_id,
            strategy_id=_trade_strategy_id(trade),
            market_symbol=_market_symbol(session, trade.market_id),
            timeframe=_market_timeframe(session, trade.market_id),
            strategy_name=_strategy_name(session, _trade_strategy_id(trade)),
            side=trade.side,
            entry_price=float(trade.entry_price),
            exit_price=float(trade.exit_price) if trade.exit_price is not None else None,
            qty=float(trade.qty),
            pnl=float(trade.pnl) if trade.pnl is not None else None,
            reason_json=json.loads(trade.reason_json) if trade.reason_json else None,
            snapshot_json=json.loads(trade.snapshot_json) if trade.snapshot_json else None,
            created_at=trade.created_at,
        )
        for trade in trades
    ]


def _trade_strategy_id(trade: PaperTrade) -> int | None:
    if not trade.snapshot_json:
        return None
    try:
        snapshot = json.loads(trade.snapshot_json)
    except json.JSONDecodeError:
        return None
    value = snapshot.get("strategy_id")
    return int(value) if isinstance(value, int) else None


def _market_symbol(session, market_id: int) -> str:
    market = session.get(Market, market_id)
    return market.symbol if market is not None else "--"


def _market_timeframe(session, market_id: int) -> str:
    market = session.get(Market, market_id)
    return market.timeframe if market is not None else "--"


def _strategy_name(session, strategy_id: int | None) -> str | None:
    if strategy_id is None:
        return DEFAULT_STRATEGY_FALLBACK
    strategy = session.get(Strategy, strategy_id)
    return strategy.name if strategy is not None else DEFAULT_STRATEGY_FALLBACK


def _parse_json(value: str | None) -> dict[str, object]:
    if not value:
        return {}
    try:
        parsed = json.loads(value)
    except json.JSONDecodeError:
        return {}
    return parsed if isinstance(parsed, dict) else {}


def _reason_json_value(reason_json: str | None, key: str, default: object) -> object:
    return _parse_json(reason_json).get(key, default)


def _should_fill_limit_open(side: str, live_price: float, limit_price: float) -> bool:
    if side == "short":
        return live_price >= limit_price
    return live_price <= limit_price


def _settle_related_orders(session, position: PaperPosition, close_reason: str, exit_price: float) -> None:
    related_orders = (
        session.query(PaperOrder)
        .filter(
            PaperOrder.position_id == position.id,
            PaperOrder.status == "pending",
        )
        .all()
    )
    if not related_orders:
        return

    trigger_kind = close_reason if close_reason in {"take_profit", "stop_loss"} else None
    for order in related_orders:
        if trigger_kind and order.order_type == trigger_kind:
            order.status = "filled"
            order.price = exit_price
            order.filled_at = datetime.now(tz=timezone.utc)
            continue
        order.status = "cancelled"


def _sum_reserved_margin(orders: list[PaperOrder]) -> float:
    total = 0.0
    for order in orders:
        if order.status != "pending" or order.order_type != "limit_open":
            continue
        total += float(_reason_json_value(order.reason_json, "reserved_margin", 0.0))
    return total


def _calculate_pnl(side: str, qty: float, entry_price: float, exit_price: float) -> float:
    if side == "short":
        return qty * (entry_price - exit_price)
    return qty * (exit_price - entry_price)


def _derive_target_price(side: str, entry_price: float, pct: float, is_take_profit: bool) -> float:
    delta = entry_price * pct / 100.0
    if side == "short":
        return entry_price - delta if is_take_profit else entry_price + delta
    return entry_price + delta if is_take_profit else entry_price - delta


def _should_take_profit(position: PaperPosition, price: float) -> bool:
    if position.take_profit_price is None:
        return False
    if position.side == "short":
        return price <= position.take_profit_price
    return price >= position.take_profit_price


def _should_stop_loss(position: PaperPosition, price: float) -> bool:
    if position.stop_loss_price is None:
        return False
    if position.side == "short":
        return price >= position.stop_loss_price
    return price <= position.stop_loss_price


def _calculate_unrealized_pnl(price: float, positions: list[PaperPosition]) -> float:
    total = 0.0
    for position in positions:
        total += _calculate_pnl(position.side, float(position.qty), float(position.entry_price), price)
    return total


def _calculate_unrealized_pnl_from_contexts(
    positions: list[PaperPosition],
    contexts: dict[int, PaperMarketContext],
) -> float:
    total = 0.0
    for position in positions:
        context = contexts.get(position.market_id)
        if context is None:
            continue
        total += _calculate_pnl(position.side, float(position.qty), float(position.entry_price), context.live_price)
    return total


def _sum_margin(positions: list[PaperPosition]) -> float:
    return sum(float(position.margin) for position in positions)


def _calculate_win_rate(trades: list[PaperTrade]) -> float:
    closed = [trade for trade in trades if trade.pnl is not None]
    if not closed:
        return 0.0
    wins = sum(1 for trade in closed if float(trade.pnl or 0.0) > 0)
    return (wins / len(closed)) * 100.0


def _calculate_max_drawdown(trades: list[PaperTrade], unrealized_pnl: float) -> float:
    equity = DEFAULT_INITIAL_BALANCE
    peak = equity
    max_drawdown = 0.0
    for trade in reversed(trades):
        if trade.pnl is None:
            continue
        equity += float(trade.pnl)
        peak = max(peak, equity)
        if peak > 0:
            drawdown = (peak - equity) / peak * 100.0
            max_drawdown = max(max_drawdown, drawdown)
    current_equity = equity + unrealized_pnl
    peak = max(peak, current_equity)
    if peak > 0:
        max_drawdown = max(max_drawdown, (peak - current_equity) / peak * 100.0)
    return max_drawdown


def _build_markers(
    session,
    account_id: int,
    orders: list[PaperOrder],
    trades: list[PaperTrade],
    positions: list[PaperPosition],
    hidden_marker_keys: set[tuple[str, int]],
) -> list[PaperMarkerOutput]:
    markers: list[PaperMarkerOutput] = []
    open_positions_by_id = {position.id: position for position in positions}

    for order in orders:
        if order.status != "filled":
            continue
        if order.id is not None and ("order", int(order.id)) in hidden_marker_keys:
            continue
        if order.order_type in {"market_open", "limit_open"} or order.order_type.startswith("open"):
            kind = "open_long" if order.side == "long" else "open_short"
            label = "Open Long" if order.side == "long" else "Open Short"
        elif order.order_type == "take_profit":
            kind = "take_profit"
            label = "Take Profit"
        elif order.order_type == "stop_loss":
            kind = "stop_loss"
            label = "Stop Loss"
        else:
            kind = "close"
            label = "Close"
        markers.append(
            PaperMarkerOutput(
                time=order.filled_at.isoformat() if order.filled_at else order.created_at.isoformat(),
                price=float(order.price),
                kind=kind,
                label=label,
                side=order.side,
                market_id=order.market_id,
                market_symbol=_market_symbol(session, order.market_id),
                order_id=order.id,
                trade_id=None,
                position_id=order.position_id,
            )
        )

    for trade in trades:
        if trade.id is not None and ("trade", int(trade.id)) in hidden_marker_keys:
            continue
        payload = json.loads(trade.snapshot_json) if trade.snapshot_json else {}
        exit_snapshot = payload.get("exit", {}) if isinstance(payload, dict) else {}
        position_id = payload.get("position_id") if isinstance(payload, dict) else None
        if isinstance(exit_snapshot, dict):
            close_kind = str(exit_snapshot.get("action", "close"))
            if close_kind not in {"take_profit", "stop_loss"}:
                close_kind = "close"
            markers.append(
                PaperMarkerOutput(
                    time=str(exit_snapshot.get("timestamp", trade.created_at.isoformat())),
                    price=float(exit_snapshot.get("close", trade.exit_price or trade.entry_price)),
                    kind=close_kind,  # type: ignore[arg-type]
                    label={"take_profit": "Take Profit", "stop_loss": "Stop Loss"}.get(close_kind, "Close"),
                    side=trade.side,
                    market_id=trade.market_id,
                    market_symbol=_market_symbol(session, trade.market_id),
                    order_id=None,
                    trade_id=trade.id,
                    position_id=position_id,
                )
            )

    markers.sort(key=lambda item: item.time)
    return markers[-60:]


def _snapshot_payload(
    context: PaperMarketContext,
    side: str,
    user_reason: str,
    *,
    action: str,
    strategy_id: int | None = None,
    notional_usdt: float | None = None,
    leverage: float | None = None,
    order_type: str | None = None,
    limit_price: float | None = None,
) -> dict:
    return {
        "timestamp": context.live_timestamp.isoformat(),
        "symbol": context.market.symbol,
        "timeframe": context.market.timeframe,
        "price": context.live_price,
        "action": action,
        "side": side,
        "user_reason": user_reason,
        "strategy_id": strategy_id,
        "notional_usdt": notional_usdt,
        "leverage": leverage,
        "order_type": order_type,
        "limit_price": limit_price,
        "market_report": context.market_report,
        "agent_snapshots": context.agent_snapshots,
    }



