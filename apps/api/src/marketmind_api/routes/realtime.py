from __future__ import annotations

import json

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from marketmind_api.services.realtime import build_realtime_frame
from marketmind_api.services.realtime_hub import hub

router = APIRouter(tags=["realtime"])


@router.websocket("/ws/markets/{market_id}")
async def websocket_market_stream(websocket: WebSocket, market_id: int) -> None:
    await websocket.accept()
    try:
        frame = build_realtime_frame(market_id)
        if frame is not None:
            await websocket.send_text(frame.model_dump_json())

        last_version = 0
        while True:
            frame, last_version = await hub.wait_for_update(market_id, last_version, timeout=30)
            if frame is None:
                continue
            await websocket.send_text(json.dumps(frame.model_dump()))
    except WebSocketDisconnect:
        return
