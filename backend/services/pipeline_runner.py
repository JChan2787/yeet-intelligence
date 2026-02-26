import asyncio
import logging
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models import Briefing, Market, PipelineRun, SentimentResult, WatchlistItem
from config import settings
from services.market_service import (
    capture_snapshots,
    cleanup_snapshots,
    compute_depth_metrics,
    update_market_depth,
    upsert_markets,
)
from services.polymarket_client import polymarket_client
from services.sentiment_manager import sentiment_manager
from services.signal_detector import signal_detector
from services.briefing_composer import briefing_composer

logger = logging.getLogger(__name__)

MAX_SENTIMENT_CALLS = 10


class PipelineRunner:
    def __init__(self):
        self._running = False
        self._last_run_id: str | None = None

    @property
    def is_running(self) -> bool:
        return self._running

    async def _enrich_sentiment(
        self, db: AsyncSession, pipeline_run: PipelineRun
    ) -> int:
        """Run sentiment on watched markets. Returns number of calls made."""
        if not sentiment_manager.is_configured:
            print("[Sentiment] Skipping: XAI_API_KEY not configured")
            return 0

        # Get watched market IDs
        result = await db.execute(select(WatchlistItem))
        watchlist = result.scalars().all()
        if not watchlist:
            print("[Sentiment] Skipping: no watched markets")
            return 0

        market_ids = [w.market_id for w in watchlist[:MAX_SENTIMENT_CALLS]]
        print(f"[Sentiment] Enriching {len(market_ids)} watched markets")

        # Fetch market data for watched items
        result = await db.execute(
            select(Market).where(Market.id.in_(market_ids))
        )
        markets = {m.id: m for m in result.scalars().all()}

        calls = 0
        for mid in market_ids:
            market = markets.get(mid)
            if not market:
                continue

            try:
                prices = polymarket_client.parse_outcome_prices(
                    market.outcome_prices
                )
                price = prices.get("yes", 0) if prices else 0

                print(f"[Sentiment] Calling Grok for: {market.question[:60]}...")
                sentiment = await asyncio.to_thread(
                    sentiment_manager.get_topic_sentiment,
                    question=market.question,
                    price=float(price),
                    volume=float(market.volume or 0),
                )

                row = SentimentResult(
                    market_id=mid,
                    sentiment_summary=sentiment["sentiment_summary"],
                    divergence_note=sentiment.get("divergence_note"),
                    analysis_text=sentiment.get("analysis_text"),
                    citations=sentiment.get("citations"),
                    sources_used=sentiment.get("sources_used"),
                    timeframe=sentiment.get("timeframe"),
                )
                db.add(row)
                calls += 1
                print(f"[Sentiment] Done: {market.question[:60]}")

            except Exception as e:
                print(f"[Sentiment] FAILED market_id={mid}: {type(e).__name__}: {e}")
                logger.error(f"Sentiment failed for {mid}: {e}", exc_info=True)
                continue

        if calls > 0:
            await db.commit()

        print(f"[Sentiment] {calls}/{len(market_ids)} calls succeeded")
        return calls

    async def _enrich_depth(self, db: AsyncSession) -> int:
        """Fetch order book depth for watched markets. Returns count enriched."""
        result = await db.execute(select(WatchlistItem))
        watchlist = result.scalars().all()
        if not watchlist:
            print("[Depth] Skipping: no watched markets")
            return 0

        # Collect YES token IDs for each watched market
        market_ids = [w.market_id for w in watchlist]
        result = await db.execute(
            select(Market).where(Market.id.in_(market_ids))
        )
        markets = {m.id: m for m in result.scalars().all()}

        token_to_market: dict[str, str] = {}
        for mid, market in markets.items():
            token_ids = polymarket_client.parse_clob_token_ids(market.clob_token_ids)
            yes_token = token_ids.get("yes", "")
            if yes_token:
                token_to_market[yes_token] = mid

        if not token_to_market:
            print("[Depth] Skipping: no valid CLOB token IDs on watched markets")
            return 0

        print(f"[Depth] Fetching order books for {len(token_to_market)} watched markets")
        try:
            books = await polymarket_client.get_order_books(list(token_to_market.keys()))
        except Exception as e:
            print(f"[Depth] FAILED to fetch order books: {type(e).__name__}: {e}")
            logger.error(f"Order book fetch failed: {e}", exc_info=True)
            return 0

        enriched = 0
        for book in books:
            asset_id = book.get("asset_id", "")
            market_id = token_to_market.get(asset_id)
            if not market_id:
                continue

            depth = compute_depth_metrics(book)
            if await update_market_depth(db, market_id, depth):
                enriched += 1
                bid = depth.get("depth_bid_10pct")
                ask = depth.get("depth_ask_10pct")
                imb = depth.get("book_imbalance")
                print(f"[Depth] {market_id[:12]}... bid=${bid} ask=${ask} imbalance={imb}")

        if enriched > 0:
            await db.commit()

        print(f"[Depth] {enriched}/{len(token_to_market)} markets enriched")
        return enriched

    async def enrich_single_market(
        self, db: AsyncSession, market_id: str
    ) -> dict[str, Any]:
        """Run depth + snapshot enrichment for a single watched market. No sentiment."""
        # Validate market exists
        market = await db.get(Market, market_id)
        if not market:
            return {"status": "error", "reason": "Market not found"}

        # Validate market is on watchlist
        result = await db.execute(
            select(WatchlistItem).where(WatchlistItem.market_id == market_id)
        )
        if not result.scalar_one_or_none():
            return {"status": "error", "reason": "Market not on watchlist"}

        # Refresh market data from Gamma
        try:
            raw = await polymarket_client.get_market(market_id)
            updated = await upsert_markets(db, [raw])
            market = updated[0] if updated else market
        except Exception as e:
            print(f"[Enrich] Gamma refresh failed for {market_id}: {e}")
            logger.error(f"Enrich Gamma refresh failed: {e}", exc_info=True)

        # Fetch order book and compute depth
        depth_data = {
            "depth_bid_10pct": None,
            "depth_ask_10pct": None,
            "book_imbalance": None,
        }
        token_ids = polymarket_client.parse_clob_token_ids(market.clob_token_ids)
        yes_token = token_ids.get("yes", "")
        if yes_token:
            try:
                books = await polymarket_client.get_order_books([yes_token])
                if books:
                    depth_data = compute_depth_metrics(books[0])
                    await update_market_depth(db, market_id, depth_data)
                    await db.commit()
                    print(f"[Enrich] Depth: bid=${depth_data.get('depth_bid_10pct')} "
                          f"ask=${depth_data.get('depth_ask_10pct')} "
                          f"imbalance={depth_data.get('book_imbalance')}")
            except Exception as e:
                print(f"[Enrich] Depth fetch failed for {market_id}: {e}")
                logger.error(f"Enrich depth failed: {e}", exc_info=True)

        # Capture snapshot (AFTER depth so snapshot includes depth metrics)
        market = await db.get(Market, market_id)
        snapshots_captured = await capture_snapshots(db, [market])

        print(f"[Enrich] Completed for {market_id}: depth={depth_data}, snapshots={snapshots_captured}")
        return {
            "status": "completed",
            "market_id": market_id,
            "depth": depth_data,
            "snapshots_captured": snapshots_captured,
        }

    async def _compose_briefing(
        self, db: AsyncSession, run_id: str
    ) -> Briefing | None:
        """Compose combined briefing from pipeline data. Never fails the pipeline."""
        try:
            briefing = await briefing_composer.compose(db, run_id)
            if briefing:
                logger.info(f"Briefing composed: id={briefing.id}")
            else:
                logger.info("No briefing generated (insufficient data)")
            return briefing
        except Exception as e:
            logger.error(f"Briefing composition failed: {e}")
            return None

    async def run_discovery(
        self, db: AsyncSession, limit: int = 50, volume_min: float = 100000
    ) -> dict[str, Any]:
        if self._running:
            return {"status": "skipped", "reason": "pipeline already running"}

        self._running = True
        run_id = str(uuid.uuid4())
        self._last_run_id = run_id
        started_at = datetime.utcnow()

        pipeline_run = PipelineRun(
            id=run_id,
            mode="discovery",
            status="running",
            started_at=started_at,
        )
        db.add(pipeline_run)
        await db.commit()

        try:
            raw_markets = await polymarket_client.get_markets(
                limit=limit, volume_num_min=volume_min
            )
            markets = await upsert_markets(db, raw_markets)
            movers = signal_detector.detect_movers(raw_markets, top_n=20)

            # Order book depth for watchlist (graceful — never fails the pipeline)
            depth_enriched = 0
            try:
                depth_enriched = await self._enrich_depth(db)
            except Exception as e:
                print(f"[Depth] ERROR: {type(e).__name__}: {e}")
                logger.error(f"Depth enrichment failed: {e}", exc_info=True)

            # Snapshot capture (graceful — never fails the pipeline)
            # Runs AFTER depth enrichment so snapshots include depth metrics
            snapshots_captured = 0
            try:
                snapshots_captured = await capture_snapshots(db, markets)
                await cleanup_snapshots(db, settings.snapshot_retention_days)
            except Exception as e:
                print(f"[Snapshot] ERROR: {type(e).__name__}: {e}")
                logger.error(f"Snapshot capture/cleanup failed: {e}", exc_info=True)

            # Sentiment enrichment (graceful — never fails the pipeline)
            sentiment_calls = await self._enrich_sentiment(db, pipeline_run)

            # Briefing composition (graceful — never fails the pipeline)
            briefing = await self._compose_briefing(db, run_id)

            pipeline_run.status = "completed"
            pipeline_run.markets_scanned = len(raw_markets)
            pipeline_run.sentiment_calls = sentiment_calls
            pipeline_run.briefings_generated = 1 if briefing else 0
            pipeline_run.completed_at = datetime.utcnow()
            await db.commit()

            return {
                "run_id": run_id,
                "status": "completed",
                "markets_scanned": len(raw_markets),
                "depth_enriched": depth_enriched,
                "snapshots_captured": snapshots_captured,
                "sentiment_calls": sentiment_calls,
                "briefings_generated": 1 if briefing else 0,
                "movers": movers,
            }
        except Exception as e:
            logger.error(f"Discovery pipeline failed: {e}")
            pipeline_run.status = "failed"
            pipeline_run.error_message = str(e)
            pipeline_run.completed_at = datetime.utcnow()
            await db.commit()
            return {"run_id": run_id, "status": "failed", "error": str(e)}
        finally:
            self._running = False


pipeline_runner = PipelineRunner()
