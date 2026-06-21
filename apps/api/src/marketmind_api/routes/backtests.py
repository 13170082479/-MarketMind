from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from marketmind_api.schemas.backtest import BacktestListItem, BacktestResultOutput, BacktestRunRequest
from marketmind_api.services.backtest import get_backtest, list_backtests, run_backtest

router = APIRouter(tags=["backtests"])


@router.get("", response_model=list[BacktestListItem])
def get_backtests(limit: int = Query(20, ge=1, le=100)) -> list[BacktestListItem]:
    return list_backtests(limit=limit)



@router.get("/{backtest_id}", response_model=BacktestResultOutput)
def get_backtest_detail(backtest_id: int) -> BacktestResultOutput:
    try:
        return get_backtest(backtest_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

@router.post("/run", response_model=BacktestResultOutput)
def execute_backtest(payload: BacktestRunRequest) -> BacktestResultOutput:
    if payload.end_time <= payload.start_time:
        raise HTTPException(status_code=400, detail="end_time must be greater than start_time")
    try:
        return run_backtest(
            strategy_id=payload.strategy_id,
            market_id=payload.market_id,
            start_time=payload.start_time,
            end_time=payload.end_time,
            initial_capital=payload.initial_capital,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

