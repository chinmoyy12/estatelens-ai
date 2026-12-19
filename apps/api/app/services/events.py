from __future__ import annotations

import asyncio
import json
import logging
from datetime import UTC, datetime
from typing import Any

logger = logging.getLogger("estatelens.events")


class RealtimeEventBus:
    """In-process pub/sub broadcaster driving Server-Sent Events (SSE) real-time synchronization."""

    def __init__(self) -> None:
        self._subscribers: set[asyncio.Queue[dict[str, Any]]] = set()
        self._loop: asyncio.AbstractEventLoop | None = None
        self._seq = 0

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def subscribe(self) -> asyncio.Queue[dict[str, Any]]:
        try:
            self._loop = asyncio.get_running_loop()
        except RuntimeError:
            pass
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=64)
        self._subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue[dict[str, Any]]) -> None:
        self._subscribers.discard(q)

    def publish(self, event_type: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
        self._seq += 1
        envelope = {
            "id": self._seq,
            "event": event_type,
            "timestamp": datetime.now(UTC).isoformat(),
            "payload": payload or {},
        }
        dead: list[asyncio.Queue[dict[str, Any]]] = []
        for q in list(self._subscribers):
            def _push(target: asyncio.Queue[dict[str, Any]] = q, item: dict[str, Any] = envelope) -> None:
                try:
                    if target.full():
                        target.get_nowait()
                    target.put_nowait(item)
                except Exception as exc:
                    logger.debug("SSE queue push dropped: %s", exc)

            if self._loop and self._loop.is_running():
                try:
                    self._loop.call_soon_threadsafe(_push)
                except Exception:
                    dead.append(q)
            else:
                try:
                    _push()
                except Exception:
                    dead.append(q)

        for q in dead:
            self._subscribers.discard(q)
        return envelope

    @staticmethod
    def format_sse(envelope: dict[str, Any]) -> str:
        return f"id: {envelope['id']}\nevent: {envelope['event']}\ndata: {json.dumps(envelope)}\n\n"


event_bus = RealtimeEventBus()
