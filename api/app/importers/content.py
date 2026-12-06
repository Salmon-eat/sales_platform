"""Static page texts from seeds/content.json (upsert by key + lang)."""

import asyncio
import json
from pathlib import Path
from typing import Any

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.pages import ContentBlock

SEED_FILE = Path(__file__).resolve().parents[2] / "seeds" / "content.json"


def original_text(key: str, lang: str, path: Path = SEED_FILE) -> dict[str, Any] | None:
    """One text as the seed has it ({"title", "body", "data"}), or None when the seed lacks it."""
    text = json.loads(path.read_text(encoding="utf-8"))["blocks"].get(key, {}).get(lang)
    if text is None:
        return None
    return {"title": text["title"], "body": text.get("body", ""), "data": text.get("data", {})}


async def seed_content(session: AsyncSession, path: Path = SEED_FILE) -> int:
    data = json.loads(await asyncio.to_thread(path.read_text, encoding="utf-8"))
    rows = [
        {"key": key, "lang": lang, "title": v["title"], "body": v.get("body", ""), "data": v.get("data", {})}
        for key, langs in data["blocks"].items()
        for lang, v in langs.items()
    ]
    stmt = insert(ContentBlock)
    stmt = stmt.on_conflict_do_update(
        constraint="uq_content_blocks_key_lang",
        set_={"title": stmt.excluded.title, "body": stmt.excluded.body, "data": stmt.excluded.data},
        # a text the team edited in the admin wins over the seed, deploy after deploy
        where=ContentBlock.edited_at.is_(None),
    )
    await session.execute(stmt, rows)
    await session.commit()
    return len(rows)
