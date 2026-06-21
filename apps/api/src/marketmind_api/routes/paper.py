from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from marketmind_api.schemas.paper import PaperActionRequest, PaperStateOutput
from marketmind_api.services.paper import build_paper_state, delete_paper_marker, execute_paper_action

router = APIRouter(tags=["paper"])


@router.get("/state", response_model=PaperStateOutput)
def get_paper_state(market_id: int | None = Query(default=None, ge=1)) -> PaperStateOutput:
    try:
        return build_paper_state(market_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/action", response_model=PaperStateOutput)
def paper_action(payload: PaperActionRequest) -> PaperStateOutput:
    try:
        return execute_paper_action(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/markers/{source_type}/{source_id}", response_model=PaperStateOutput)
def remove_paper_marker(
    source_type: str,
    source_id: int,
    market_id: int | None = Query(default=None, ge=1),
) -> PaperStateOutput:
    try:
        return delete_paper_marker(source_type, source_id, market_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
