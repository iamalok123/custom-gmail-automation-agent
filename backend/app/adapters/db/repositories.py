from typing import Any

from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import DESCENDING, ReturnDocument
from pymongo.errors import DuplicateKeyError

from app.domain.models import (
    Campaign,
    EmailJob,
    EmailTemplate,
    SenderAccount,
    User,
    utc_now,
)


def _strip_mongo_id(doc: dict[str, Any] | None) -> dict[str, Any] | None:
    if doc is None:
        return None
    cleaned = dict(doc)
    cleaned.pop("_id", None)
    return cleaned


class MongoUserRepository:
    """MongoDB implementation of UserRepository."""

    def __init__(self, db: AsyncIOMotorDatabase[dict[str, object]]) -> None:
        self._col = db["users"]

    async def get_by_id(self, user_id: str) -> User | None:
        doc = await self._col.find_one({"id": user_id})
        cleaned = _strip_mongo_id(doc)
        return User.model_validate(cleaned) if cleaned else None

    async def get_by_email(self, email: str) -> User | None:
        doc = await self._col.find_one({"email": email.lower()})
        cleaned = _strip_mongo_id(doc)
        return User.model_validate(cleaned) if cleaned else None

    async def upsert_user(self, user: User) -> User:
        data = user.model_dump()
        created_at = data.pop("created_at", user.created_at)
        token_version = data.pop("token_version", user.token_version)
        data["email"] = user.email.lower()
        data["updated_at"] = utc_now()
        await self._col.update_one(
            {"email": data["email"]},
            {
                "$set": data,
                "$setOnInsert": {"created_at": created_at, "token_version": token_version},
            },
            upsert=True,
        )
        stored = await self.get_by_email(data["email"])
        return stored or user

    async def increment_token_version(self, user_id: str) -> None:
        await self._col.update_one(
            {"id": user_id},
            {"$inc": {"token_version": 1}, "$set": {"updated_at": utc_now()}},
        )


class MongoAccountRepository:
    """MongoDB implementation of AccountRepository."""

    def __init__(self, db: AsyncIOMotorDatabase[dict[str, object]]) -> None:
        self._col = db["sender_accounts"]

    async def get_by_user_id(self, user_id: str) -> SenderAccount | None:
        doc = await self._col.find_one({"user_id": user_id})
        cleaned = _strip_mongo_id(doc)
        return SenderAccount.model_validate(cleaned) if cleaned else None

    async def upsert_account(self, account: SenderAccount) -> SenderAccount:
        data = account.model_dump()
        data["updated_at"] = utc_now()
        await self._col.update_one(
            {"user_id": account.user_id},
            {"$set": data},
            upsert=True,
        )
        return account

    async def mark_status(self, account_id: str, status: str) -> None:
        await self._col.update_one(
            {"id": account_id},
            {"$set": {"status": status, "updated_at": utc_now()}},
        )


class MongoTemplateRepository:
    """MongoDB implementation of TemplateRepository."""

    def __init__(self, db: AsyncIOMotorDatabase[dict[str, object]]) -> None:
        self._col = db["templates"]

    async def list_by_user(self, user_id: str) -> list[EmailTemplate]:
        cursor = self._col.find({"user_id": user_id}).sort("created_at", DESCENDING)
        docs = await cursor.to_list(length=100)
        return [EmailTemplate.model_validate(_strip_mongo_id(d)) for d in docs]

    async def create(self, template: EmailTemplate) -> EmailTemplate:
        await self._col.insert_one(template.model_dump())
        return template

    async def delete(self, template_id: str, user_id: str) -> bool:
        res = await self._col.delete_one({"id": template_id, "user_id": user_id})
        return res.deleted_count > 0


class MongoCampaignRepository:
    """MongoDB implementation of CampaignRepository."""

    def __init__(self, db: AsyncIOMotorDatabase[dict[str, object]]) -> None:
        self._col = db["campaigns"]

    async def create(self, campaign: Campaign) -> Campaign:
        await self._col.insert_one(campaign.model_dump())
        return campaign

    async def get_by_id(self, campaign_id: str, user_id: str) -> Campaign | None:
        doc = await self._col.find_one({"id": campaign_id, "user_id": user_id})
        cleaned = _strip_mongo_id(doc)
        return Campaign.model_validate(cleaned) if cleaned else None

    async def list_by_user(self, user_id: str, limit: int = 25) -> list[Campaign]:
        cursor = self._col.find({"user_id": user_id}).sort("created_at", DESCENDING).limit(limit)
        docs = await cursor.to_list(length=limit)
        return [Campaign.model_validate(_strip_mongo_id(d)) for d in docs]

    async def update_progress(
        self, campaign_id: str, *, status: str, stats: dict[str, int], completed: bool = False
    ) -> None:
        update_fields: dict[str, Any] = {"status": status, "stats": stats}
        if completed:
            update_fields["completed_at"] = utc_now()
        await self._col.update_one({"id": campaign_id}, {"$set": update_fields})


class MongoEmailJobRepository:
    """MongoDB implementation of EmailJobRepository."""

    def __init__(self, db: AsyncIOMotorDatabase[dict[str, object]]) -> None:
        self._col = db["email_jobs"]

    async def create_many(self, jobs: list[EmailJob]) -> None:
        if jobs:
            await self._col.insert_many([job.model_dump() for job in jobs])

    async def list_by_campaign(self, campaign_id: str, user_id: str) -> list[EmailJob]:
        cursor = self._col.find({"campaign_id": campaign_id, "user_id": user_id})
        docs = await cursor.to_list(length=500)
        return [EmailJob.model_validate(_strip_mongo_id(d)) for d in docs]

    async def update_job(self, job_id: str, fields: dict[str, Any]) -> None:
        await self._col.update_one({"id": job_id}, {"$set": fields})


class MongoQuotaRepository:
    """MongoDB implementation of QuotaRepository."""

    def __init__(self, db: AsyncIOMotorDatabase[dict[str, object]]) -> None:
        self._col = db["daily_quotas"]

    async def get_today_count(self, user_id: str, date_utc: str) -> int:
        doc = await self._col.find_one({"user_id": user_id, "date_utc": date_utc})
        if doc is None:
            return 0
        count = doc.get("sent_count", 0)
        return int(count) if isinstance(count, (int, float)) else 0

    async def increment_today(self, user_id: str, date_utc: str, delta: int = 1) -> int:
        doc = await self._col.find_one_and_update(
            {"user_id": user_id, "date_utc": date_utc},
            {"$inc": {"sent_count": delta}},
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
        if doc is None:
            return delta
        count = doc.get("sent_count", delta)
        return int(count) if isinstance(count, (int, float)) else delta

    async def reserve_today(self, user_id: str, date_utc: str, amount: int, limit: int) -> bool:
        if amount <= 0:
            return True
        if amount > limit:
            return False
        try:
            doc = await self._col.find_one_and_update(
                {
                    "user_id": user_id,
                    "date_utc": date_utc,
                    "$or": [
                        {"sent_count": {"$lte": limit - amount}},
                        {"sent_count": {"$exists": False}},
                    ],
                },
                {"$inc": {"sent_count": amount}},
                upsert=True,
                return_document=ReturnDocument.AFTER,
            )
            return doc is not None
        except DuplicateKeyError:
            return False

    async def release_today(self, user_id: str, date_utc: str, amount: int) -> int:
        if amount <= 0:
            return await self.get_today_count(user_id, date_utc)
        doc = await self._col.find_one_and_update(
            {"user_id": user_id, "date_utc": date_utc},
            [{"$set": {"sent_count": {"$max": [0, {"$subtract": ["$sent_count", amount]}]}}}],
            return_document=ReturnDocument.AFTER,
        )
        if doc is None:
            return 0
        count = doc.get("sent_count", 0)
        return int(count) if isinstance(count, (int, float)) else 0


class MongoNonceRepository:
    """MongoDB-backed persistent one-time nonce store with TTL expiration."""

    def __init__(self, db: AsyncIOMotorDatabase[dict[str, object]]) -> None:
        self._col = db["consumed_nonces"]

    async def consume_once(self, nonce: str) -> bool:
        try:
            await self._col.insert_one({"nonce": nonce, "created_at": utc_now()})
            return True
        except DuplicateKeyError:
            return False
