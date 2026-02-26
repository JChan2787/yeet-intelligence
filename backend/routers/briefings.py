import json

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from database import get_db
from models import Briefing

router = APIRouter()


@router.get("/")
async def list_briefings(
    limit: int = Query(10, ge=1, le=50),
    briefing_type: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
):
    """List recent briefings."""
    query = select(Briefing).order_by(Briefing.created_at.desc()).limit(limit)
    if briefing_type:
        query = query.where(Briefing.briefing_type == briefing_type)

    result = await db.execute(query)
    briefings = result.scalars().all()

    return [
        {
            "id": b.id,
            "briefing_type": b.briefing_type,
            "content_markdown": b.content_markdown,
            "content_json": json.loads(b.content_json) if b.content_json else None,
            "run_id": b.run_id,
            "created_at": b.created_at.isoformat() if b.created_at else None,
        }
        for b in briefings
    ]


@router.get("/latest")
async def latest_briefing(db: AsyncSession = Depends(get_db)):
    """Get the most recent briefing."""
    result = await db.execute(
        select(Briefing).order_by(Briefing.created_at.desc()).limit(1)
    )
    briefing = result.scalar_one_or_none()
    if not briefing:
        return None

    return {
        "id": briefing.id,
        "briefing_type": briefing.briefing_type,
        "content_markdown": briefing.content_markdown,
        "content_json": (
            json.loads(briefing.content_json) if briefing.content_json else None
        ),
        "run_id": briefing.run_id,
        "created_at": (
            briefing.created_at.isoformat() if briefing.created_at else None
        ),
    }


@router.post("/compose")
async def compose_briefing(db: AsyncSession = Depends(get_db)):
    """Manually trigger a briefing composition from existing data."""
    from services.briefing_composer import briefing_composer

    briefing = await briefing_composer.compose(db, run_id=None)
    if not briefing:
        return {"status": "no_data", "message": "Not enough data to compose a briefing"}

    return {
        "id": briefing.id,
        "briefing_type": briefing.briefing_type,
        "content_markdown": briefing.content_markdown,
        "content_json": (
            json.loads(briefing.content_json) if briefing.content_json else None
        ),
        "run_id": briefing.run_id,
        "created_at": (
            briefing.created_at.isoformat() if briefing.created_at else None
        ),
    }
