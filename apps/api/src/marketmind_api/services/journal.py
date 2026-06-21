from __future__ import annotations

import json

from sqlalchemy import desc

from marketmind_api.db.session import SessionLocal
from marketmind_api.models.journal import Journal
from marketmind_api.services.paper import ensure_paper_account
from marketmind_api.schemas.journal import JournalCreateRequest, JournalOutput


def list_journals(limit: int = 100) -> list[JournalOutput]:
    if SessionLocal is None:
        return []

    with SessionLocal() as session:
        user = _journal_owner_user_id(session)
        rows = (
            session.query(Journal)
            .filter(Journal.user_id == user)
            .order_by(desc(Journal.created_at))
            .limit(limit)
            .all()
        )
        return [_to_output(row) for row in rows]


def create_journal(payload: JournalCreateRequest) -> JournalOutput:
    if SessionLocal is None:
        raise RuntimeError("DATABASE_URL is not configured")

    with SessionLocal() as session:
        user_id = _journal_owner_user_id(session)
        title = (payload.title or "").strip() or _default_title(payload.content)
        journal = Journal(
            user_id=user_id,
            market_id=payload.market_id,
            related_trade_id=payload.related_trade_id,
            title=title,
            content=payload.content.strip(),
            tags_json=json.dumps(payload.tags, ensure_ascii=False),
        )
        session.add(journal)
        session.commit()
        session.refresh(journal)
        return _to_output(journal)


def delete_journal(journal_id: int) -> None:
    if SessionLocal is None:
        raise RuntimeError("DATABASE_URL is not configured")

    with SessionLocal() as session:
        user_id = _journal_owner_user_id(session)
        journal = session.get(Journal, journal_id)
        if journal is None or journal.user_id != user_id:
            raise ValueError("Journal not found")
        session.delete(journal)
        session.commit()


def _journal_owner_user_id(session) -> int:
    account = ensure_paper_account(session)
    return account.user_id


def _to_output(journal: Journal) -> JournalOutput:
    try:
        tags = json.loads(journal.tags_json) if journal.tags_json else []
    except json.JSONDecodeError:
        tags = []
    return JournalOutput(
        id=journal.id,
        user_id=journal.user_id,
        market_id=journal.market_id,
        related_trade_id=journal.related_trade_id,
        title=journal.title,
        content=journal.content,
        tags=tags if isinstance(tags, list) else [],
        created_at=journal.created_at,
    )


def _default_title(content: str) -> str:
    text = content.strip().splitlines()[0] if content.strip() else "复盘笔记"
    return text[:160]

