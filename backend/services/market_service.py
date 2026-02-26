import json
import logging
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from models import Market, Snapshot
from services.polymarket_client import polymarket_client

logger = logging.getLogger(__name__)


def _safe_float(val: Any) -> float | None:
    """Coerce a value to float, handling strings and ints from Gamma API."""
    if val is None:
        return None
    try:
        return float(val)
    except (ValueError, TypeError):
        return None


async def upsert_markets(
    db: AsyncSession, raw_markets: list[dict[str, Any]]
) -> list[Market]:
    results = []
    for raw in raw_markets:
        market_id = raw.get("id", "")
        if not market_id:
            continue

        existing = await db.get(Market, market_id)
        # Extract common fields from Gamma response (safe coercion — Gamma
        # returns volume/liquidity as strings, bestAsk sometimes as int)
        volume = _safe_float(raw.get("volume"))
        volume_24h = _safe_float(raw.get("volume24hr") or raw.get("volumeClob24hr"))
        liquidity = _safe_float(raw.get("liquidity") or raw.get("liquidityNum"))
        spread = _safe_float(raw.get("spread"))
        best_bid = _safe_float(raw.get("bestBid"))
        best_ask = _safe_float(raw.get("bestAsk"))
        last_trade_price = _safe_float(raw.get("lastTradePrice"))
        volume_1w = _safe_float(raw.get("volume1wk") or raw.get("volume1wkClob"))
        volume_1m = _safe_float(raw.get("volume1mo") or raw.get("volume1moClob"))
        price_change_24h = _safe_float(raw.get("oneDayPriceChange"))
        price_change_1w = _safe_float(raw.get("oneWeekPriceChange"))
        price_change_1m = _safe_float(raw.get("oneMonthPriceChange"))

        outcome_prices = raw.get("outcomePrices", "[]")
        if not isinstance(outcome_prices, str):
            outcome_prices = json.dumps(outcome_prices)
        clob_token_ids = raw.get("clobTokenIds", "[]")
        if not isinstance(clob_token_ids, str):
            clob_token_ids = json.dumps(clob_token_ids)

        if existing:
            existing.volume = volume
            existing.volume_24h = volume_24h
            existing.liquidity = liquidity
            existing.outcome_prices = outcome_prices
            existing.clob_token_ids = clob_token_ids
            existing.spread = spread
            existing.best_bid = best_bid
            existing.best_ask = best_ask
            existing.last_trade_price = last_trade_price
            existing.volume_1w = volume_1w
            existing.volume_1m = volume_1m
            existing.price_change_24h = price_change_24h
            existing.price_change_1w = price_change_1w
            existing.price_change_1m = price_change_1m
            existing.active = raw.get("active", True)
            existing.last_updated = datetime.utcnow()
            results.append(existing)
        else:
            market = Market(
                id=market_id,
                slug=raw.get("slug"),
                question=raw.get("question", ""),
                category=raw.get("category"),
                volume=volume,
                volume_24h=volume_24h,
                liquidity=liquidity,
                outcome_prices=outcome_prices,
                clob_token_ids=clob_token_ids,
                spread=spread,
                best_bid=best_bid,
                best_ask=best_ask,
                last_trade_price=last_trade_price,
                volume_1w=volume_1w,
                volume_1m=volume_1m,
                price_change_24h=price_change_24h,
                price_change_1w=price_change_1w,
                price_change_1m=price_change_1m,
                end_date=raw.get("endDate"),
                image_url=raw.get("image"),
                description=raw.get("description"),
                active=raw.get("active", True),
                last_updated=datetime.utcnow(),
            )
            db.add(market)
            results.append(market)

    await db.commit()
    return results


async def get_market_by_id(db: AsyncSession, market_id: str) -> Market | None:
    return await db.get(Market, market_id)


async def get_active_market_count(db: AsyncSession) -> int:
    result = await db.execute(
        select(func.count(Market.id)).where(Market.active.is_(True))
    )
    return result.scalar() or 0


async def get_all_markets(
    db: AsyncSession, limit: int = 50, offset: int = 0
) -> list[Market]:
    result = await db.execute(
        select(Market)
        .where(Market.active.is_(True))
        .order_by(Market.volume_24h.desc())
        .limit(limit)
        .offset(offset)
    )
    return list(result.scalars().all())


async def capture_snapshots(db: AsyncSession, markets: list[Market]) -> int:
    """Create a point-in-time snapshot for each market. Returns count created."""
    count = 0
    now = datetime.utcnow()
    for m in markets:
        prices = polymarket_client.parse_outcome_prices(m.outcome_prices)
        price_yes = prices.get("yes", 0.0)

        snapshot = Snapshot(
            market_id=m.id,
            price=price_yes,
            volume=m.volume,
            volume_24h=m.volume_24h,
            liquidity=m.liquidity,
            spread=m.spread,
            best_bid=m.best_bid,
            best_ask=m.best_ask,
            depth_bid_10pct=m.depth_bid_10pct,
            depth_ask_10pct=m.depth_ask_10pct,
            book_imbalance=m.book_imbalance,
            captured_at=now,
        )
        db.add(snapshot)
        count += 1

    if count > 0:
        await db.commit()

    print(f"[Snapshot] Captured {count} snapshots")
    return count


def compute_depth_metrics(
    book: dict[str, Any], depth_pct: float = 0.10
) -> dict[str, float | None]:
    """Compute depth metrics from a raw order book response.

    Returns depth_bid_10pct, depth_ask_10pct, book_imbalance.
    depth_pct controls the window around midpoint (default 10%).
    """
    bids = book.get("bids") or []
    asks = book.get("asks") or []

    if not bids and not asks:
        return {"depth_bid_10pct": None, "depth_ask_10pct": None, "book_imbalance": None}

    # Find best bid (highest) and best ask (lowest) — don't assume sort order,
    # Polymarket's CLOB API sort is inconsistent with docs
    top_bid = max(
        (_safe_float(o["price"]) for o in bids if _safe_float(o["price"]) is not None),
        default=None,
    )
    top_ask = min(
        (_safe_float(o["price"]) for o in asks if _safe_float(o["price"]) is not None),
        default=None,
    )

    if top_bid is not None and top_ask is not None:
        midpoint = (top_bid + top_ask) / 2.0
    elif top_bid is not None:
        midpoint = top_bid
    elif top_ask is not None:
        midpoint = top_ask
    else:
        return {"depth_bid_10pct": None, "depth_ask_10pct": None, "book_imbalance": None}

    if midpoint <= 0:
        return {"depth_bid_10pct": None, "depth_ask_10pct": None, "book_imbalance": None}

    bid_floor = midpoint * (1.0 - depth_pct)
    ask_ceiling = midpoint * (1.0 + depth_pct)

    # Sum bid sizes within window
    depth_bid = 0.0
    for order in bids:
        price = _safe_float(order.get("price"))
        size = _safe_float(order.get("size"))
        if price is None or size is None:
            continue
        if price >= bid_floor:
            depth_bid += size

    # Sum ask sizes within window
    depth_ask = 0.0
    for order in asks:
        price = _safe_float(order.get("price"))
        size = _safe_float(order.get("size"))
        if price is None or size is None:
            continue
        if price <= ask_ceiling:
            depth_ask += size

    # Book imbalance: bid depth / ask depth (>1 = more buying pressure)
    imbalance = None
    if depth_ask > 0:
        imbalance = round(depth_bid / depth_ask, 4)

    return {
        "depth_bid_10pct": round(depth_bid, 2),
        "depth_ask_10pct": round(depth_ask, 2),
        "book_imbalance": imbalance,
    }


async def update_market_depth(
    db: AsyncSession, market_id: str, depth: dict[str, float | None]
) -> bool:
    """Update a market's depth metrics. Returns True if market was found."""
    market = await db.get(Market, market_id)
    if not market:
        return False
    market.depth_bid_10pct = depth.get("depth_bid_10pct")
    market.depth_ask_10pct = depth.get("depth_ask_10pct")
    market.book_imbalance = depth.get("book_imbalance")
    return True


async def cleanup_snapshots(db: AsyncSession, retention_days: int = 90) -> int:
    """Delete snapshots older than retention_days. Returns count deleted."""
    cutoff = datetime.utcnow() - timedelta(days=retention_days)
    result = await db.execute(
        delete(Snapshot).where(Snapshot.captured_at < cutoff)
    )
    await db.commit()
    deleted = result.rowcount
    if deleted > 0:
        print(f"[Snapshot] Cleaned up {deleted} snapshots older than {retention_days} days")
    return deleted
