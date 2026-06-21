from __future__ import annotations

import asyncio
import json
from collections.abc import Awaitable, Callable

import websockets

from marketmind_api.models.market import Market
from marketmind_api.schemas.realtime import RealtimeCandle, RealtimeMarketFrame
from marketmind_api.services.binance import BinanceClient, BinanceMarketSpec
from marketmind_api.services.realtime import persist_realtime_frame
from marketmind_api.services.realtime_hub import hub

PersistFrameFn = Callable[[RealtimeMarketFrame], Awaitable[None]]


class BinanceStreamRunner:
    def __init__(self, client: BinanceClient, persist_frame: PersistFrameFn | None = None) -> None:
        self.client = client
        self.persist_frame = persist_frame

    async def run_forever(self) -> None:
        specs = self.client.supported_markets()
        grouped = self._group_specs(specs)
        tasks = [asyncio.create_task(self._run_group(symbol, items)) for symbol, items in grouped.items()]
        await asyncio.gather(*tasks)

    async def _run_group(self, symbol: str, specs: list[BinanceMarketSpec]) -> None:
        stream_names = ",".join(f"{spec.symbol.lower()}@kline_{spec.timeframe}" for spec in specs)
        url = f"{self.client.ws_base_url}/stream?streams={stream_names}"

        while True:
            try:
                async with websockets.connect(url, ping_interval=20, ping_timeout=20) as socket:
                    async for raw in socket:
                        payload = json.loads(raw)
                        data = payload.get("data", {})
                        kline = data.get("k", {})
                        if not kline:
                            continue
                        interval = kline.get("i")
                        market_spec = next((spec for spec in specs if spec.timeframe == interval), None)
                        if market_spec is None:
                            continue
                        frame = await self._build_frame(market_spec, kline)
                        if frame is None:
                            continue
                        await hub.set_frame(frame.market_id, frame)
                        if self.persist_frame is not None:
                            await self.persist_frame(frame)
            except Exception:
                await asyncio.sleep(3)

    async def _build_frame(self, spec: BinanceMarketSpec, kline: dict[str, object]) -> RealtimeMarketFrame | None:
        from marketmind_api.db.session import SessionLocal

        if SessionLocal is None:
            return None

        open_time = int(kline.get("t", 0)) / 1000
        close = float(kline.get("c", 0.0))
        open_price = float(kline.get("o", 0.0))
        high = float(kline.get("h", 0.0))
        low = float(kline.get("l", 0.0))
        volume = float(kline.get("v", 0.0))

        with SessionLocal() as session:
            market = (
                session.query(Market)
                .filter(Market.symbol == spec.symbol, Market.timeframe == spec.timeframe)
                .first()
            )
            if market is None:
                return None

            candle = RealtimeCandle(
                timestamp=self._to_iso_timestamp(kline.get("T", open_time)),
                open=open_price,
                high=high,
                low=low,
                close=close,
                volume=volume,
            )
            return RealtimeMarketFrame(
                market_id=market.id,
                symbol=market.symbol,
                timeframe=market.timeframe,
                candles=[
                    candle,
                ],
                latest_close=close,
                change_pct=((close - open_price) / max(open_price, 1e-9)) * 100.0,
                updated_at=self._to_iso_timestamp(kline.get("T", open_time)),
            )

    def _group_specs(self, specs: list[BinanceMarketSpec]) -> dict[str, list[BinanceMarketSpec]]:
        grouped: dict[str, list[BinanceMarketSpec]] = {}
        for spec in specs:
            grouped.setdefault(spec.symbol, []).append(spec)
        return grouped

    def _to_iso_timestamp(self, value: object) -> str:
        millis = float(value)
        from datetime import datetime, timezone

        return datetime.fromtimestamp(millis / 1000, tz=timezone.utc).isoformat()


async def persist_frame_to_db(frame: RealtimeMarketFrame) -> None:
    persist_realtime_frame(frame)
