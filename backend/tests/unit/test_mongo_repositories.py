from unittest.mock import AsyncMock, MagicMock

from app.adapters.db.repositories import MongoUserRepository
from app.domain.models import User


async def test_mongo_user_upsert_avoids_created_at_update_conflict() -> None:
    """Ensure created_at is only in $setOnInsert and never duplicated in $set."""
    fake_col = MagicMock()
    fake_col.update_one = AsyncMock()
    user = User(id="u-1", email="owner@company.com", name="Owner")
    fake_col.find_one = AsyncMock(return_value=user.model_dump())

    fake_db = {"users": fake_col}
    repo = MongoUserRepository(fake_db)  # type: ignore[arg-type]

    result = await repo.upsert_user(user)
    assert result.id == "u-1"

    update_doc = fake_col.update_one.call_args.args[1]
    assert "created_at" not in update_doc["$set"]
    assert "created_at" in update_doc["$setOnInsert"]
