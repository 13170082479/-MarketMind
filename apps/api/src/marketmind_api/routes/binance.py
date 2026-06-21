from __future__ import annotations

from datetime import timezone
from typing import Any

import websockets
from fastapi import APIRouter, HTTPException, Query, WebSocket, WebSocketDisconnect

from marketmind_api.core.config import settings
from marketmind_api.services.binance import BinanceClient

router = APIRouter(tags=["binance"])

SUPPORTED_SYMBOLS = {"BTCUSDT", "ETHUSDT", "SOLUSDT"}
SUPPORTED_INTERVALS = {"1m", "15m", "1h", "4h", "1d"}


def _client() -> BinanceClient:
    return BinanceClient(
        rest_base_url=settings.binance_rest_base_url,
        ws_base_url=settings.binance_ws_base_url,
        futures_ws_base_url=settings.binance_futures_ws_base_url,
    )


@router.get("/api/binance/klines")
def fetch_klines(
    symbol: str = Query(..., min_length=3, max_length=20),
    interval: str = Query(..., min_length=1, max_length=8),
    limit: int = Query(500, ge=1, le=1000),
) -> list[dict[str, Any]]:
    normalized_symbol = symbol.upper()
    normalized_interval = interval.lower()
    _validate_market(normalized_symbol, normalized_interval)

    page = _client().fetch_klines(normalized_symbol, normalized_interval, limit=limit)
    return [
        {
            "time": int(candle.open_time.timestamp() * 1000),
            "label": candle.open_time.astimezone(timezone.utc).strftime("%H:%M"),
            "open": candle.open,
            "high": candle.high,
            "low": candle.low,
            "close": candle.close,
            "volume": candle.volume,
            "isClosed": True,
        }
        for candle in page.candles
    ]


@router.websocket("/ws/binance/kline/{symbol}/{interval}")
async def websocket_kline_proxy(websocket: WebSocket, symbol: str, interval: str) -> None:
    normalized_symbol = symbol.upper()
    normalized_interval = interval.lower()
    _validate_market(normalized_symbol, normalized_interval)

    await websocket.accept()
    upstream_url = f"{settings.binance_ws_base_url.rstrip('/')}/ws/{normalized_symbol.lower()}@kline_{normalized_interval}"

    try:
        async with websockets.connect(upstream_url, ping_interval=20, ping_timeout=20) as upstream:
            async for raw in upstream:
                await websocket.send_text(raw)
    except WebSocketDisconnect:
        return
    except Exception as exc:
        await websocket.close(code=1011, reason=str(exc))


@router.get("/api/binance/ticker/24hr")
def fetch_ticker_24hr(symbol: str = Query(..., min_length=3, max_length=20)) -> dict[str, Any]:
    normalized_symbol = symbol.upper()
    _validate_symbol(normalized_symbol)
    ticker = _client().fetch_24h_ticker(normalized_symbol)
    return {
        "symbol": ticker.symbol,
        "lastPrice": ticker.last_price,
        "priceChangePercent": ticker.price_change_percent,
        "highPrice": ticker.high_price,
        "lowPrice": ticker.low_price,
        "volume": ticker.volume,
        "quoteVolume": ticker.quote_volume,
    }


@router.websocket("/ws/binance/ticker/{symbol}")
async def websocket_ticker_proxy(websocket: WebSocket, symbol: str) -> None:
    normalized_symbol = symbol.upper()
    _validate_symbol(normalized_symbol)

    await websocket.accept()
    upstream_url = f"{settings.binance_ws_base_url.rstrip('/')}/ws/{normalized_symbol.lower()}@ticker"

    try:
        async with websockets.connect(upstream_url, ping_interval=20, ping_timeout=20) as upstream:
            async for raw in upstream:
                await websocket.send_text(raw)
    except WebSocketDisconnect:
        return
    except Exception as exc:
        await websocket.close(code=1011, reason=str(exc))


def _validate_market(symbol: str, interval: str) -> None:
    if symbol not in SUPPORTED_SYMBOLS:
        raise HTTPException(status_code=400, detail=f"Unsupported symbol: {symbol}")
    if interval not in SUPPORTED_INTERVALS:
        raise HTTPException(status_code=400, detail=f"Unsupported interval: {interval}")


def _validate_symbol(symbol: str) -> None:
    if symbol not in SUPPORTED_SYMBOLS:
        raise HTTPException(status_code=400, detail=f"Unsupported symbol: {symbol}")
