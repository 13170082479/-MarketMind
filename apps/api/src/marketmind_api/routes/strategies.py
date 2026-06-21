from __future__ import annotations

import json

from fastapi import APIRouter, HTTPException

from marketmind_api.db.session import SessionLocal
from marketmind_api.models.backtest import BacktestResult
from marketmind_api.models.strategy import Strategy
from marketmind_api.schemas.strategy import (
    StrategyCreateRequest,
    StrategyOutput,
    StrategyStatusUpdateRequest,
    StrategyUpdateRequest,
)

router = APIRouter(tags=["strategies"])


@router.get("", response_model=list[StrategyOutput])
def list_strategies() -> list[StrategyOutput]:
    if SessionLocal is None:
        return []

    with SessionLocal() as session:
        strategies = session.query(Strategy).order_by(Strategy.created_at.desc()).all()
        return [_to_output(strategy) for strategy in strategies]


@router.post("", response_model=StrategyOutput)
def create_strategy(payload: StrategyCreateRequest) -> StrategyOutput:
    if SessionLocal is None:
        raise HTTPException(status_code=503, detail="DATABASE_URL is not configured")

    with SessionLocal() as session:
        existing = session.query(Strategy).filter(Strategy.name == payload.name).first()
        if existing is not None:
            raise HTTPException(status_code=409, detail="Strategy name already exists")
        strategy = Strategy(
            name=payload.name,
            description=payload.description,
            rule_json=json.dumps(payload.rule_json, ensure_ascii=False),
            is_active=payload.is_active,
        )
        session.add(strategy)
        session.commit()
        session.refresh(strategy)
        return _to_output(strategy)


@router.get("/{strategy_id}", response_model=StrategyOutput)
def get_strategy(strategy_id: int) -> StrategyOutput:
    if SessionLocal is None:
        raise HTTPException(status_code=503, detail="DATABASE_URL is not configured")

    with SessionLocal() as session:
        strategy = session.get(Strategy, strategy_id)
        if strategy is None:
            raise HTTPException(status_code=404, detail="Strategy not found")
        return _to_output(strategy)


@router.patch("/{strategy_id}/status", response_model=StrategyOutput)
def update_strategy_status(strategy_id: int, payload: StrategyStatusUpdateRequest) -> StrategyOutput:
    if SessionLocal is None:
        raise HTTPException(status_code=503, detail="DATABASE_URL is not configured")

    with SessionLocal() as session:
        strategy = session.get(Strategy, strategy_id)
        if strategy is None:
            raise HTTPException(status_code=404, detail="Strategy not found")
        strategy.is_active = payload.is_active
        session.commit()
        session.refresh(strategy)
        return _to_output(strategy)


@router.patch("/{strategy_id}", response_model=StrategyOutput)
def update_strategy(strategy_id: int, payload: StrategyUpdateRequest) -> StrategyOutput:
    if SessionLocal is None:
        raise HTTPException(status_code=503, detail="DATABASE_URL is not configured")

    with SessionLocal() as session:
        strategy = session.get(Strategy, strategy_id)
        if strategy is None:
            raise HTTPException(status_code=404, detail="Strategy not found")

        if payload.name is not None and payload.name != strategy.name:
            existing = session.query(Strategy).filter(Strategy.name == payload.name).first()
            if existing is not None and existing.id != strategy_id:
                raise HTTPException(status_code=409, detail="Strategy name already exists")
            strategy.name = payload.name
        if payload.description is not None:
            strategy.description = payload.description
        if payload.rule_json is not None:
            strategy.rule_json = json.dumps(payload.rule_json, ensure_ascii=False)
        if payload.is_active is not None:
            strategy.is_active = payload.is_active

        session.commit()
        session.refresh(strategy)
        return _to_output(strategy)


@router.post("/{strategy_id}/duplicate", response_model=StrategyOutput)
def duplicate_strategy(strategy_id: int) -> StrategyOutput:
    if SessionLocal is None:
        raise HTTPException(status_code=503, detail="DATABASE_URL is not configured")

    with SessionLocal() as session:
        strategy = session.get(Strategy, strategy_id)
        if strategy is None:
            raise HTTPException(status_code=404, detail="Strategy not found")

        base_name = f"{strategy.name} Copy"
        duplicate_name = _unique_duplicate_name(session, base_name)
        duplicated = Strategy(
            name=duplicate_name,
            description=strategy.description,
            rule_json=strategy.rule_json,
            is_active=strategy.is_active,
        )
        session.add(duplicated)
        session.commit()
        session.refresh(duplicated)
        return _to_output(duplicated)


@router.delete("/{strategy_id}")
def delete_strategy(strategy_id: int) -> dict[str, str]:
    if SessionLocal is None:
        raise HTTPException(status_code=503, detail="DATABASE_URL is not configured")

    with SessionLocal() as session:
        strategy = session.get(Strategy, strategy_id)
        if strategy is None:
            raise HTTPException(status_code=404, detail="Strategy not found")

        linked_backtest = (
            session.query(BacktestResult)
            .filter(BacktestResult.strategy_id == strategy_id)
            .first()
        )
        if linked_backtest is not None:
            raise HTTPException(status_code=409, detail="Strategy has backtest results and cannot be deleted")

        session.delete(strategy)
        session.commit()
        return {"status": "deleted"}


def _to_output(strategy: Strategy) -> StrategyOutput:
    try:
        rule_json = json.loads(strategy.rule_json)
    except json.JSONDecodeError:
        rule_json = {}
    return StrategyOutput(
        id=strategy.id,
        user_id=strategy.user_id,
        name=strategy.name,
        description=strategy.description,
        rule_json=rule_json,
        is_active=strategy.is_active,
        created_at=strategy.created_at,
        updated_at=strategy.updated_at,
    )


def _unique_duplicate_name(session, base_name: str) -> str:
    candidate = base_name
    index = 2
    while session.query(Strategy).filter(Strategy.name == candidate).first() is not None:
        candidate = f"{base_name} {index}"
        index += 1
    return candidate
