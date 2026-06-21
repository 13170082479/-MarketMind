from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from marketmind_api.schemas.journal import JournalCreateRequest, JournalOutput
from marketmind_api.services.journal import create_journal, delete_journal, list_journals

router = APIRouter(tags=["journal"])


@router.get("", response_model=list[JournalOutput])
def get_journals(limit: int = Query(50, ge=1, le=200)) -> list[JournalOutput]:
    return list_journals(limit=limit)


@router.post("", response_model=JournalOutput)
def create_journal_entry(payload: JournalCreateRequest) -> JournalOutput:
    try:
        return create_journal(payload)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.delete("/{journal_id}")
def remove_journal_entry(journal_id: int) -> dict[str, str]:
    try:
        delete_journal(journal_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"status": "deleted"}

