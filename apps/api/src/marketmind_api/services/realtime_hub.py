from __future__ import annotations

import asyncio
from dataclasses import dataclass, field

from marketmind_api.schemas.realtime import RealtimeMarketFrame


@dataclass
class RealtimeHub:
    _frames: dict[int, RealtimeMarketFrame] = field(default_factory=dict)
    _versions: dict[int, int] = field(default_factory=dict)
    _condition: asyncio.Condition = field(default_factory=asyncio.Condition)

    async def set_frame(self, market_id: int, frame: RealtimeMarketFrame) -> None:
        async with self._condition:
            self._frames[market_id] = frame
            self._versions[market_id] = self._versions.get(market_id, 0) + 1
            self._condition.notify_all()

    async def get_frame(self, market_id: int) -> RealtimeMarketFrame | None:
        async with self._condition:
            return self._frames.get(market_id)

    async def wait_for_update(
        self,
        market_id: int,
        last_seen_version: int,
        timeout: float | None = None,
    ) -> tuple[RealtimeMarketFrame | None, int]:
        async with self._condition:
            current_version = self._versions.get(market_id, 0)
            if current_version > last_seen_version:
                return self._frames.get(market_id), current_version

            try:
                await asyncio.wait_for(
                    self._condition.wait_for(lambda: self._versions.get(market_id, 0) > last_seen_version),
                    timeout=timeout,
                )
            except TimeoutError:
                return self._frames.get(market_id), last_seen_version

            return self._frames.get(market_id), self._versions.get(market_id, last_seen_version)


hub = RealtimeHub()
