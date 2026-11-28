import asyncio
import json
from collections import defaultdict
from collections.abc import AsyncIterator
from typing import Any


class SSEProgressBus:
    """In-memory per-campaign pub/sub bus for Server-Sent Events."""

    def __init__(self) -> None:
        self._subscribers: dict[str, list[asyncio.Queue[dict[str, Any] | None]]] = defaultdict(list)
        self._history: dict[str, list[dict[str, Any]]] = defaultdict(list)

    async def publish(self, campaign_id: str, event: dict[str, Any]) -> None:
        self._history[campaign_id].append(event)
        for queue in list(self._subscribers.get(campaign_id, [])):
            await queue.put(event)

    async def close(self, campaign_id: str) -> None:
        for queue in list(self._subscribers.get(campaign_id, [])):
            await queue.put(None)
        self._subscribers.pop(campaign_id, None)
        self._history.pop(campaign_id, None)

    async def subscribe(self, campaign_id: str) -> AsyncIterator[str]:
        queue: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()
        for past_event in self._history.get(campaign_id, []):
            await queue.put(past_event)
        self._subscribers[campaign_id].append(queue)
        try:
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=15.0)
                except TimeoutError:
                    yield ": keepalive\n\n"
                    continue
                if event is None:
                    break
                event_name = str(event.get("event", "message"))
                yield f"event: {event_name}\ndata: {json.dumps(event)}\n\n"
        finally:
            subs = self._subscribers.get(campaign_id)
            if subs and queue in subs:
                subs.remove(queue)
