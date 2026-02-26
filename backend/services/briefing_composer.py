"""Briefing Composer — deterministic template engine that aggregates
market data + sentiment results into a unified intelligence briefing.

No Grok API calls. Reads from DB, formats markdown + JSON, persists.
"""

import json
import logging
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models import Briefing, Market, SentimentResult, Snapshot, WatchlistItem
from services.polymarket_client import polymarket_client

logger = logging.getLogger(__name__)

ECONOMIC_KEYWORDS = [
    "fed", "federal reserve", "fomc", "interest rate", "inflation",
    "cpi", "gdp", "recession", "unemployment", "treasury",
    "rate cut", "rate hike", "debt ceiling",
]

VOLUME_SPIKE_MULTIPLIER = 3.0


@dataclass
class MarketContext:
    market_id: str
    question: str
    price_yes: float
    volume: float
    volume_24h: float
    category: str | None
    sentiment_summary: str | None = None
    divergence_note: str | None = None
    analysis_excerpt: str | None = None
    price_delta: float | None = None
    is_watched: bool = False
    volume_spike_ratio: float | None = None


@dataclass
class SectionResult:
    key: str
    title: str
    markdown: str
    data: list[dict[str, Any]]


class BriefingComposer:
    async def compose(
        self, db: AsyncSession, run_id: str | None = None
    ) -> Briefing | None:
        """Compose a combined briefing from current DB state. Returns persisted Briefing or None."""
        try:
            contexts = await self._gather_context(db)
            if not contexts:
                logger.info("No market data available for briefing")
                return None

            sections: list[SectionResult] = []
            for builder in [
                self._build_daily_movers,
                self._build_divergence_report,
                self._build_economic_barometer,
                self._build_new_money_alerts,
            ]:
                try:
                    result = builder(contexts)
                    if result:
                        sections.append(result)
                except Exception as e:
                    logger.error(f"Section builder {builder.__name__} failed: {e}")

            if not sections:
                logger.info("All sections empty — no briefing generated")
                return None

            content_markdown, content_json = self._assemble(sections)

            briefing = Briefing(
                briefing_type="combined",
                content_markdown=content_markdown,
                content_json=json.dumps(content_json),
                run_id=run_id,
            )
            db.add(briefing)
            await db.commit()
            await db.refresh(briefing)

            logger.info(f"Briefing composed: id={briefing.id}, sections={[s.key for s in sections]}")
            return briefing

        except Exception as e:
            logger.error(f"Briefing composition failed: {e}")
            return None

    async def _gather_context(self, db: AsyncSession) -> list[MarketContext]:
        """Query DB for all data needed across sections."""
        # Fetch all active markets
        result = await db.execute(select(Market).where(Market.active == True))
        markets = result.scalars().all()
        if not markets:
            return []

        # Fetch watchlist
        result = await db.execute(select(WatchlistItem))
        watchlist = {w.market_id for w in result.scalars().all()}

        # Fetch latest sentiment per market (subquery for max id per market_id)
        result = await db.execute(
            select(SentimentResult).order_by(SentimentResult.created_at.desc())
        )
        all_sentiments = result.scalars().all()
        latest_sentiment: dict[str, SentimentResult] = {}
        for s in all_sentiments:
            if s.market_id not in latest_sentiment:
                latest_sentiment[s.market_id] = s

        # Fetch last 2 snapshots per market for price deltas
        result = await db.execute(
            select(Snapshot).order_by(Snapshot.captured_at.desc())
        )
        all_snapshots = result.scalars().all()
        snapshots_by_market: dict[str, list[Snapshot]] = {}
        for snap in all_snapshots:
            bucket = snapshots_by_market.setdefault(snap.market_id, [])
            if len(bucket) < 2:
                bucket.append(snap)

        contexts: list[MarketContext] = []
        for m in markets:
            prices = polymarket_client.parse_outcome_prices(m.outcome_prices)
            price_yes = prices.get("yes", 0.0)

            # Price delta from snapshots
            price_delta = None
            snaps = snapshots_by_market.get(m.id, [])
            if len(snaps) >= 2:
                price_delta = snaps[0].price - snaps[1].price

            # Sentiment
            sent = latest_sentiment.get(m.id)
            sentiment_summary = sent.sentiment_summary if sent else None
            divergence_note = sent.divergence_note if sent else None
            analysis_excerpt = None
            if sent and sent.analysis_text:
                # First 300 chars of analysis for excerpt
                lines = sent.analysis_text.strip().split("\n")
                content_lines = [
                    l.strip() for l in lines
                    if l.strip() and not l.strip().startswith("#")
                ]
                analysis_excerpt = " ".join(content_lines)[:300]
                if len(" ".join(content_lines)) > 300:
                    analysis_excerpt += "..."

            # Volume spike ratio
            volume_spike_ratio = None
            total_vol = m.volume or 0
            daily_vol = m.volume_24h or 0
            if total_vol > 0 and daily_vol > 0:
                ratio = daily_vol / max(total_vol, 1)
                normalized = ratio * 30  # compare to 1/30 daily average
                if normalized > VOLUME_SPIKE_MULTIPLIER:
                    volume_spike_ratio = round(normalized, 2)

            contexts.append(MarketContext(
                market_id=m.id,
                question=m.question,
                price_yes=price_yes,
                volume=total_vol,
                volume_24h=daily_vol,
                category=m.category,
                sentiment_summary=sentiment_summary,
                divergence_note=divergence_note,
                analysis_excerpt=analysis_excerpt,
                price_delta=price_delta,
                is_watched=m.id in watchlist,
                volume_spike_ratio=volume_spike_ratio,
            ))

        return contexts

    def _build_daily_movers(self, contexts: list[MarketContext]) -> SectionResult | None:
        """FR-5.1: Biggest price swings + sentiment context."""
        movers = sorted(contexts, key=lambda c: c.volume_24h, reverse=True)[:10]
        movers = [m for m in movers if m.volume_24h > 0]
        if not movers:
            return None

        lines: list[str] = []
        data: list[dict[str, Any]] = []

        for m in movers:
            price_pct = f"{m.price_yes * 100:.0f}%"
            vol_str = self._format_volume(m.volume_24h)

            delta_str = ""
            if m.price_delta is not None:
                delta_pct = m.price_delta * 100
                arrow = "+" if delta_pct >= 0 else ""
                delta_str = f" ({arrow}{delta_pct:.1f}pp)"

            line = f"**{m.question}** at {price_pct}{delta_str}. {vol_str} in 24h volume."
            if m.sentiment_summary:
                line += f"\n*X vibe: {m.sentiment_summary}*"
            if m.analysis_excerpt and m.is_watched:
                line += f"\n{m.analysis_excerpt}"

            lines.append(line)
            data.append({
                "market_id": m.market_id,
                "question": m.question,
                "price_yes": m.price_yes,
                "volume_24h": m.volume_24h,
                "price_delta": m.price_delta,
                "sentiment_summary": m.sentiment_summary,
            })

        md = "## Daily Movers\n\n" + "\n\n".join(lines)
        return SectionResult(key="daily_movers", title="Daily Movers", markdown=md, data=data)

    def _build_divergence_report(self, contexts: list[MarketContext]) -> SectionResult | None:
        """FR-5.2: Markets where X sentiment disagrees with price."""
        divergent = [c for c in contexts if c.divergence_note and c.is_watched]
        if not divergent:
            return None

        lines: list[str] = []
        data: list[dict[str, Any]] = []

        for m in divergent:
            price_pct = f"{m.price_yes * 100:.0f}%"
            line = f"**{m.question}** (market: {price_pct})\n{m.divergence_note}"
            lines.append(line)
            data.append({
                "market_id": m.market_id,
                "question": m.question,
                "price_yes": m.price_yes,
                "divergence_note": m.divergence_note,
            })

        md = "## Divergence Alerts\n\n" + "\n\n".join(lines)
        return SectionResult(key="divergence", title="Divergence Alerts", markdown=md, data=data)

    def _build_economic_barometer(self, contexts: list[MarketContext]) -> SectionResult | None:
        """FR-5.3: Prediction market odds on Fed, inflation, rates."""
        econ_markets: list[MarketContext] = []
        for c in contexts:
            q_lower = c.question.lower()
            cat_lower = (c.category or "").lower()
            if any(kw in q_lower or kw in cat_lower for kw in ECONOMIC_KEYWORDS):
                econ_markets.append(c)

        if not econ_markets:
            return None

        # Sort by volume descending for relevance
        econ_markets.sort(key=lambda c: c.volume_24h, reverse=True)
        econ_markets = econ_markets[:8]

        lines: list[str] = []
        data: list[dict[str, Any]] = []

        for m in econ_markets:
            price_pct = f"{m.price_yes * 100:.0f}%"
            delta_str = ""
            if m.price_delta is not None:
                delta_pct = m.price_delta * 100
                direction = "up" if delta_pct > 0 else "down"
                delta_str = f" ({direction} {abs(delta_pct):.1f}pp)"

            lines.append(f"- {m.question}: **{price_pct}**{delta_str}")
            data.append({
                "market_id": m.market_id,
                "question": m.question,
                "price_yes": m.price_yes,
                "price_delta": m.price_delta,
            })

        md = "## Economic Barometer\n\n" + "\n".join(lines)
        return SectionResult(key="economic_barometer", title="Economic Barometer", markdown=md, data=data)

    def _build_new_money_alerts(self, contexts: list[MarketContext]) -> SectionResult | None:
        """FR-5.4: Rapidly capitalizing markets (volume spike detection)."""
        spiking = [c for c in contexts if c.volume_spike_ratio is not None]
        spiking.sort(key=lambda c: c.volume_spike_ratio or 0, reverse=True)
        spiking = spiking[:5]

        if not spiking:
            return None

        lines: list[str] = []
        data: list[dict[str, Any]] = []

        for m in spiking:
            price_pct = f"{m.price_yes * 100:.0f}%"
            vol_str = self._format_volume(m.volume_24h)
            spike_str = f"{m.volume_spike_ratio:.1f}x daily average"

            line = f"**{m.question}** at {price_pct} — {vol_str} in 24h ({spike_str})"
            if m.sentiment_summary:
                line += f"\n*X vibe: {m.sentiment_summary}*"

            lines.append(line)
            data.append({
                "market_id": m.market_id,
                "question": m.question,
                "price_yes": m.price_yes,
                "volume_24h": m.volume_24h,
                "volume_spike_ratio": m.volume_spike_ratio,
                "sentiment_summary": m.sentiment_summary,
            })

        md = "## New Money Alerts\n\n" + "\n\n".join(lines)
        return SectionResult(key="new_money", title="New Money Alerts", markdown=md, data=data)

    def _assemble(
        self, sections: list[SectionResult]
    ) -> tuple[str, dict[str, Any]]:
        """Merge sections into combined markdown + JSON."""
        now = datetime.utcnow()

        content_markdown = "\n\n---\n\n".join(s.markdown for s in sections)

        content_json: dict[str, Any] = {
            "generated_at": now.isoformat(),
            "sections": [s.key for s in sections],
        }
        for s in sections:
            content_json[s.key] = s.data

        return content_markdown, content_json

    @staticmethod
    def _format_volume(vol: float) -> str:
        if vol >= 1_000_000:
            return f"${vol / 1_000_000:.1f}M"
        if vol >= 1_000:
            return f"${vol / 1_000:.0f}K"
        return f"${vol:.0f}"


briefing_composer = BriefingComposer()
