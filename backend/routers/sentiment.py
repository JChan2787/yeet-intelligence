import asyncio

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from database import get_db
from models import Market, SentimentResult
from services.sentiment_manager import sentiment_manager
from services.polymarket_client import polymarket_client

router = APIRouter()


@router.get("/health")
async def sentiment_health():
    """Test xAI/Grok connection."""
    if not sentiment_manager.is_configured:
        return {"status": "unconfigured", "message": "XAI_API_KEY not set"}
    return await asyncio.to_thread(sentiment_manager.health_check)


@router.post("/analyze/{market_id}")
async def analyze_market(
    market_id: str,
    timeframe: str = Query("1d", pattern="^(1d|today|3d|1w)$"),
    db: AsyncSession = Depends(get_db),
):
    """Run sentiment analysis on a single market and persist the result."""
    if not sentiment_manager.is_configured:
        raise HTTPException(
            status_code=422,
            detail="XAI_API_KEY not configured. Set XAI_API_KEY in your .env file to enable sentiment analysis.",
        )

    result = await db.execute(select(Market).where(Market.id == market_id))
    market = result.scalar_one_or_none()
    if not market:
        return {"error": "Market not found"}

    prices = polymarket_client.parse_outcome_prices(market.outcome_prices)
    price = prices.get("yes", 0) if prices else 0
    volume = market.volume or 0

    sentiment = await asyncio.to_thread(
        sentiment_manager.get_topic_sentiment,
        question=market.question,
        price=price,
        volume=volume,
        timeframe=timeframe,
    )

    row = SentimentResult(
        market_id=market_id,
        sentiment_summary=sentiment["sentiment_summary"],
        divergence_note=sentiment.get("divergence_note"),
        analysis_text=sentiment.get("analysis_text"),
        citations=sentiment.get("citations"),
        sources_used=sentiment.get("sources_used"),
        timeframe=timeframe,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)

    return {
        "id": row.id,
        "market_id": row.market_id,
        "sentiment_summary": row.sentiment_summary,
        "divergence_note": row.divergence_note,
        "analysis_text": row.analysis_text,
        "citations": row.citations,
        "sources_used": row.sources_used,
        "timeframe": row.timeframe,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


@router.get("/market/{market_id}/history")
async def get_sentiment_history(
    market_id: str,
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
):
    """Get all sentiment results for a market (newest first)."""
    result = await db.execute(
        select(SentimentResult)
        .where(SentimentResult.market_id == market_id)
        .order_by(SentimentResult.created_at.desc())
        .limit(limit)
    )
    rows = result.scalars().all()

    return [
        {
            "id": row.id,
            "market_id": row.market_id,
            "sentiment_summary": row.sentiment_summary,
            "divergence_note": row.divergence_note,
            "analysis_text": row.analysis_text,
            "citations": row.citations,
            "sources_used": row.sources_used,
            "timeframe": row.timeframe,
            "created_at": row.created_at.isoformat() if row.created_at else None,
        }
        for row in rows
    ]


@router.get("/market/{market_id}")
async def get_market_sentiment(
    market_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Get the latest sentiment result for a market."""
    result = await db.execute(
        select(SentimentResult)
        .where(SentimentResult.market_id == market_id)
        .order_by(SentimentResult.created_at.desc())
        .limit(1)
    )
    row = result.scalar_one_or_none()
    if not row:
        return None

    return {
        "id": row.id,
        "market_id": row.market_id,
        "sentiment_summary": row.sentiment_summary,
        "divergence_note": row.divergence_note,
        "analysis_text": row.analysis_text,
        "citations": row.citations,
        "sources_used": row.sources_used,
        "timeframe": row.timeframe,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


@router.get("/batch")
async def get_batch_sentiment(
    market_ids: str = Query(..., description="Comma-separated market IDs"),
    db: AsyncSession = Depends(get_db),
):
    """Get latest sentiment for multiple markets at once."""
    ids = [mid.strip() for mid in market_ids.split(",") if mid.strip()]
    if not ids:
        return {}

    results = {}
    for mid in ids:
        result = await db.execute(
            select(SentimentResult)
            .where(SentimentResult.market_id == mid)
            .order_by(SentimentResult.created_at.desc())
            .limit(1)
        )
        row = result.scalar_one_or_none()
        if row:
            results[mid] = {
                "id": row.id,
                "market_id": row.market_id,
                "sentiment_summary": row.sentiment_summary,
                "divergence_note": row.divergence_note,
                "sources_used": row.sources_used,
                "timeframe": row.timeframe,
                "created_at": row.created_at.isoformat() if row.created_at else None,
            }
    return results
