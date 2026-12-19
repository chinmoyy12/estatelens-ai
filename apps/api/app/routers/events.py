from __future__ import annotations

import asyncio
import json
from datetime import UTC, datetime

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse

from apps.api.app.services.events import event_bus

router = APIRouter(prefix="/events", tags=["Real-Time Synchronization"])


@router.get("/stream")
async def stream_realtime_events(request: Request) -> StreamingResponse:
    """Server-Sent Events stream pushing real-time prediction, watchlist, FX, portfolio, and dataset updates."""
    event_bus.bind_loop(asyncio.get_running_loop())
    queue = event_bus.subscribe()

    async def generator():
        try:
            hello = {
                "id": 0,
                "event": "sync.connected",
                "timestamp": datetime.now(UTC).isoformat(),
                "payload": {"channel": "estatelens-realtime"},
            }
            yield f"event: sync.connected\ndata: {json.dumps(hello)}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    evt = await asyncio.wait_for(queue.get(), timeout=15.0)
                    yield event_bus.format_sse(evt)
                except TimeoutError:
                    yield f": keepalive {datetime.now(UTC).isoformat()}\n\n"
        finally:
            event_bus.unsubscribe(queue)

    return StreamingResponse(
        generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
