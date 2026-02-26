from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from database import get_db
from models import Market
from services.market_service import get_active_market_count, get_all_markets, get_market_by_id
from services.polymarket_client import polymarket_client

router = APIRouter()


def _serialize_market(m: Market) -> dict:
    """Convert a Market ORM instance to an API response dict."""
    return {
        "id": m.id,
        "slug": m.slug,
        "question": m.question,
        "category": m.category,
        "description": m.description,
        "volume": m.volume,
        "volume_24h": m.volume_24h,
        "volume_1w": m.volume_1w,
        "volume_1m": m.volume_1m,
        "liquidity": m.liquidity,
        "spread": m.spread,
        "best_bid": m.best_bid,
        "best_ask": m.best_ask,
        "last_trade_price": m.last_trade_price,
        "price_change_24h": m.price_change_24h,
        "price_change_1w": m.price_change_1w,
        "price_change_1m": m.price_change_1m,
        "depth_bid_10pct": m.depth_bid_10pct,
        "depth_ask_10pct": m.depth_ask_10pct,
        "book_imbalance": m.book_imbalance,
        "parsed_prices": polymarket_client.parse_outcome_prices(m.outcome_prices),
        "clob_token_ids": polymarket_client.parse_clob_token_ids(m.clob_token_ids),
        "end_date": m.end_date,
        "image_url": m.image_url,
        "active": m.active,
        "last_updated": m.last_updated.isoformat() if m.last_updated else None,
    }


@router.get("/")
async def list_markets(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    volume_min: float | None = Query(None),
    source: str = Query("db", pattern="^(db|live)$"),
    db: AsyncSession = Depends(get_db),
):
    """List markets. source=db reads from local DB, source=live hits Polymarket."""
    if source == "live":
        raw = await polymarket_client.get_markets(
            limit=limit, offset=offset, volume_num_min=volume_min
        )
        for m in raw:
            if "outcomePrices" in m:
                m["parsed_prices"] = polymarket_client.parse_outcome_prices(
                    m["outcomePrices"]
                )
        return raw

    total = await get_active_market_count(db)
    markets = await get_all_markets(db, limit=limit, offset=offset)
    return {"items": [_serialize_market(m) for m in markets], "total": total}


# DISABLED: Gamma /search endpoint now requires authentication (401).
# Needs a Polymarket Gamma API key to reactivate.
# Frontend search bar is disabled in Header.tsx pending this.
@router.get("/search")
async def search_markets(query: str = Query(..., min_length=2)):
    """Search Polymarket for markets by keyword (always live)."""
    return await polymarket_client.search_markets(query)


@router.get("/tags")
async def get_tags():
    """Get available Polymarket categories/tags."""
    return await polymarket_client.get_tags()


@router.get("/price-history/{clob_token_id}")
async def get_price_history(
    clob_token_id: str,
    interval: str = Query("1w"),
    fidelity: int = Query(60),
):
    """Get price history for a specific CLOB token."""
    return await polymarket_client.get_price_history(
        clob_token_id, interval, fidelity
    )


@router.get("/{market_id}")
async def get_market(
    market_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Get a single market by ID."""
    market = await get_market_by_id(db, market_id)
    if not market:
        raise HTTPException(status_code=404, detail="Market not found")
    return _serialize_market(market)
