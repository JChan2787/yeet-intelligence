from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from database import get_db
from models import Market, WatchlistItem
from schemas import WatchlistCreate, WatchlistResponse, WatchlistUpdate
from services.polymarket_client import polymarket_client

router = APIRouter()


@router.get("/")
async def list_watchlist(db: AsyncSession = Depends(get_db)):
    """List all watched markets with their market data."""
    result = await db.execute(
        select(WatchlistItem).order_by(WatchlistItem.added_at.desc())
    )
    items = result.scalars().all()

    response = []
    for item in items:
        market = await db.get(Market, item.market_id)
        entry = {
            "id": item.id,
            "market_id": item.market_id,
            "added_at": item.added_at.isoformat() if item.added_at else None,
            "notes": item.notes,
            "alert_threshold": item.alert_threshold,
            "last_price": item.last_price,
            "last_checked": (
                item.last_checked.isoformat() if item.last_checked else None
            ),
            "market": None,
        }
        if market:
            entry["market"] = {
                "id": market.id,
                "slug": market.slug,
                "question": market.question,
                "category": market.category,
                "volume": market.volume,
                "volume_24h": market.volume_24h,
                "volume_1w": market.volume_1w,
                "volume_1m": market.volume_1m,
                "liquidity": market.liquidity,
                "spread": market.spread,
                "best_bid": market.best_bid,
                "best_ask": market.best_ask,
                "last_trade_price": market.last_trade_price,
                "price_change_24h": market.price_change_24h,
                "price_change_1w": market.price_change_1w,
                "price_change_1m": market.price_change_1m,
                "depth_bid_10pct": market.depth_bid_10pct,
                "depth_ask_10pct": market.depth_ask_10pct,
                "book_imbalance": market.book_imbalance,
                "parsed_prices": polymarket_client.parse_outcome_prices(
                    market.outcome_prices
                ),
                "clob_token_ids": polymarket_client.parse_clob_token_ids(
                    market.clob_token_ids
                ),
                "end_date": market.end_date,
                "image_url": market.image_url,
                "active": market.active,
            }
        response.append(entry)

    return response


@router.post("/", status_code=201)
async def add_to_watchlist(
    body: WatchlistCreate, db: AsyncSession = Depends(get_db)
):
    """Add a market to the watchlist."""
    existing = await db.execute(
        select(WatchlistItem).where(WatchlistItem.market_id == body.market_id)
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Market already in watchlist")

    market = await db.get(Market, body.market_id)
    if not market:
        raise HTTPException(status_code=404, detail="Market not found in database")

    last_price = None
    prices = polymarket_client.parse_outcome_prices(market.outcome_prices)
    if prices["yes"] > 0:
        last_price = prices["yes"]

    item = WatchlistItem(
        market_id=body.market_id,
        notes=body.notes,
        alert_threshold=body.alert_threshold,
        last_price=last_price,
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)

    return {
        "id": item.id,
        "market_id": item.market_id,
        "added_at": item.added_at.isoformat() if item.added_at else None,
        "notes": item.notes,
        "alert_threshold": item.alert_threshold,
        "last_price": item.last_price,
    }


@router.delete("/{item_id}")
async def remove_from_watchlist(
    item_id: int, db: AsyncSession = Depends(get_db)
):
    """Remove a market from the watchlist."""
    item = await db.get(WatchlistItem, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Watchlist item not found")
    await db.delete(item)
    await db.commit()
    return {"status": "removed", "id": item_id}


@router.patch("/{item_id}")
async def update_watchlist_item(
    item_id: int,
    body: WatchlistUpdate,
    db: AsyncSession = Depends(get_db),
):
    """Update watchlist item notes or alert threshold."""
    item = await db.get(WatchlistItem, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Watchlist item not found")

    if body.notes is not None:
        item.notes = body.notes
    if body.alert_threshold is not None:
        item.alert_threshold = body.alert_threshold

    await db.commit()
    return {
        "id": item.id,
        "market_id": item.market_id,
        "notes": item.notes,
        "alert_threshold": item.alert_threshold,
    }
