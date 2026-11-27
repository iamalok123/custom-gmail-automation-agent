import asyncio


class SendPacer:
    """Applies a fixed anti-spam delay between consecutive email dispatches."""

    def __init__(self, delay_seconds: float = 6.0) -> None:
        self._delay_seconds = max(0.0, delay_seconds)

    @property
    def delay_seconds(self) -> float:
        return self._delay_seconds

    async def wait_next(self, cancel_event: asyncio.Event | None = None) -> None:
        """Sleep for the configured interval, waking immediately if cancelled."""
        if self._delay_seconds <= 0.0:
            return
        if cancel_event is None:
            await asyncio.sleep(self._delay_seconds)
            return
        try:
            await asyncio.wait_for(cancel_event.wait(), timeout=self._delay_seconds)
        except TimeoutError:
            return
