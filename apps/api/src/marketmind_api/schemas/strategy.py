from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class StrategyCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    rule_json: dict[str, Any] = Field(default_factory=dict)
    is_active: bool = True


class StrategyStatusUpdateRequest(BaseModel):
    is_active: bool


class StrategyUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    rule_json: dict[str, Any] | None = None
    is_active: bool | None = None


class StrategyOutput(BaseModel):
    id: int
    user_id: int | None
    name: str
    description: str | None
    rule_json: dict[str, Any]
    is_active: bool
    created_at: datetime | None = None
    updated_at: datetime | None = None
