from typing import Any

import certifi
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from pymongo import ASCENDING, DESCENDING


class MongoDatabaseManager:
    """Manages async Motor MongoDB client lifecycle and collection indexes."""

    def __init__(self, uri: str, db_name: str) -> None:
        client_kwargs: dict[str, Any] = {"serverSelectionTimeoutMS": 10000}
        if uri.startswith("mongodb+srv://") or "tls=true" in uri.lower():
            client_kwargs["tlsCAFile"] = certifi.where()

        self._client: AsyncIOMotorClient[dict[str, object]] = AsyncIOMotorClient(
            uri, **client_kwargs
        )
        self._db: AsyncIOMotorDatabase[dict[str, object]] = self._client[db_name]

    @property
    def db(self) -> AsyncIOMotorDatabase[dict[str, object]]:
        return self._db

    async def ensure_indexes(self) -> None:
        """Create required unique and query indexes idempotently."""
        await self._db["users"].create_index([("id", ASCENDING)], unique=True)
        await self._db["users"].create_index([("email", ASCENDING)], unique=True)
        await self._db["sender_accounts"].create_index([("id", ASCENDING)], unique=True)
        await self._db["sender_accounts"].create_index([("user_id", ASCENDING)], unique=True)
        await self._db["templates"].create_index([("id", ASCENDING)], unique=True)
        await self._db["templates"].create_index(
            [("user_id", ASCENDING), ("created_at", DESCENDING)]
        )
        await self._db["campaigns"].create_index([("id", ASCENDING)], unique=True)
        await self._db["campaigns"].create_index(
            [("user_id", ASCENDING), ("created_at", DESCENDING)]
        )
        await self._db["email_jobs"].create_index([("id", ASCENDING)], unique=True)
        await self._db["email_jobs"].create_index([("campaign_id", ASCENDING)])
        await self._db["daily_quotas"].create_index(
            [("user_id", ASCENDING), ("date_utc", ASCENDING)],
            unique=True,
        )
        await self._db["consumed_nonces"].create_index([("nonce", ASCENDING)], unique=True)
        await self._db["consumed_nonces"].create_index(
            [("created_at", ASCENDING)],
            expireAfterSeconds=180,
        )

    async def ping(self) -> bool:
        """Return True if MongoDB responds to ping."""
        try:
            await self._db.command("ping")
            return True
        except Exception:
            return False

    def close(self) -> None:
        """Close the underlying MongoDB client."""
        self._client.close()
