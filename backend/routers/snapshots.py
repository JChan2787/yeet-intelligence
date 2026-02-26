from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from database import get_db
from models import Snapshot

router = APIRouter()


@router.get("/{market_id}")
async def get_snapshots(
    market_id: str,
    limit: int = Query(200, ge=1, le=1000),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    """Get snapshot history for a market (chronological order for charting)."""
    result = await db.execute(
        select(Snapshot)
        .where(Snapshot.market_id == market_id)
        .order_by(Snapshot.captured_at.asc())
        .limit(limit)
        .offset(offset)
    )
    snapshots = result.scalars().all()

    return [
        {
            "id": s.id,
            "market_id": s.market_id,
            "price": s.price,
            "volume": s.volume,
            "volume_24h": s.volume_24h,
            "liquidity": s.liquidity,
            "spread": s.spread,
            "best_bid": s.best_bid,
            "best_ask": s.best_ask,
            "depth_bid_10pct": s.depth_bid_10pct,
            "depth_ask_10pct": s.depth_ask_10pct,
            "book_imbalance": s.book_imbalance,
            "captured_at": s.captured_at.isoformat() if s.captured_at else None,
        }
        for s in snapshots
    ]
