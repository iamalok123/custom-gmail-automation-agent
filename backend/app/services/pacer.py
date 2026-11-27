import asyncio
import random
from collections import defaultdict, deque

from app.domain.models import EmailJob


def interleave_by_domain(jobs: list[EmailJob]) -> list[EmailJob]:
    """Order jobs round-robin across recipient domains to protect deliverability."""
    buckets: dict[str, deque[EmailJob]] = defaultdict(deque)
    domain_order: list[str] = []

    for job in jobs:
        domain = job.recipient_domain.lower()
        if domain not in buckets:
            domain_order.append(domain)
        buckets[domain].append(job)

    ordered: list[EmailJob] = []
    while len(ordered) < len(jobs):
        for domain in domain_order:
            if buckets[domain]:
                ordered.append(buckets[domain].popleft())
    return ordered


class JitterPacer:
    """Applies randomized delay between consecutive dispatches."""

    async def wait_next(
        self,
        min_delay_sec: float,
        max_delay_sec: float,
        cancel_event: asyncio.Event | None = None,
    ) -> None:
        low = max(0.0, min_delay_sec)
        high = max(low, max_delay_sec)
        if high <= 0.0:
            return
        delay = random.uniform(low, high)
        if cancel_event is None:
            await asyncio.sleep(delay)
            return
        try:
            await asyncio.wait_for(cancel_event.wait(), timeout=delay)
        except TimeoutError:
            return
