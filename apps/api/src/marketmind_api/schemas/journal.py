from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class JournalCreateRequest(BaseModel):
    title: str | None = Field(default=None, max_length=160)
    content: str = Field(min_length=1)
    market_id: int | None = Field(default=None, gt=0)
    related_trade_id: int | None = Field(default=None, gt=0)
    tags: list[str] = Field(default_factory=list)


class JournalOutput(BaseModel):
    id: int
    user_id: int
    market_id: int | None
    related_trade_id: int | None
    title: str
    content: str
    tags: list[str]
    created_at: datetime | None = None

