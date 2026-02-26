import json
import logging
from datetime import datetime
from typing import Any

from xai_sdk import Client
from xai_sdk.chat import user, system
from xai_sdk.tools import x_search

from config import settings

logger = logging.getLogger(__name__)


class SentimentManager:
    """
    Grok-powered sentiment analysis for prediction markets via X/Twitter.
    Uses the Agent Tools API (x_search) — server-side agentic tool calling.
    """

    def __init__(self):
        self._client = None
        self.default_model = "grok-4-fast"
        self.timeout = 3600

    @property
    def is_configured(self) -> bool:
        return bool(settings.xai_api_key)

    def _get_client(self) -> Client:
        if self._client is None:
            if not self.is_configured:
                raise ValueError("XAI_API_KEY not set")
            self._client = Client(settings.xai_api_key, timeout=self.timeout)
            logger.info("Initialized xAI Client")
        return self._client

    def _extract_response(self, response) -> dict[str, Any]:
        citations = []
        if hasattr(response, "citations") and response.citations:
            citations = list(response.citations)

        sources_used = 0
        if hasattr(response, "server_side_tool_usage") and response.server_side_tool_usage:
            sources_used = sum(response.server_side_tool_usage.values())

        return {
            "analysis_text": response.content,
            "citations": citations,
            "sources_used": sources_used,
        }

    def _create_chat(self):
        """Create a chat with X search tool enabled."""
        client = self._get_client()
        return client.chat.create(
            model=self.default_model,
            tools=[x_search()],
        )

    def get_topic_sentiment(
        self,
        question: str,
        price: float,
        volume: float,
        timeframe: str = "1d",
    ) -> dict[str, Any]:
        """
        Analyze X/Twitter sentiment for a prediction market topic.
        Uses SRS Prompt Set 1: Market Sentiment Analysis.
        """
        chat = self._create_chat()

        system_prompt = (
            "You are an expert analyst of public sentiment on prediction markets. "
            "Given a prediction market topic, search X for recent posts to gauge what "
            "the crowd is feeling about this outcome.\n\n"
            "Pay close attention to:\n"
            "- Insider knowledge claims\n"
            "- Breaking news that shifts probability\n"
            "- Emotional vs. analytical posts\n"
            "- Contrarian signals against the market price\n\n"
            "Provide your analysis as a natural language assessment:\n"
            "- What is the overall vibe on X? (bullish, skeptical, mixed, heated, quiet?)\n"
            "- Key narratives driving the conversation (3-5 bullet points)\n"
            "- Notable credible voices or breaking developments\n"
            "- Does X sentiment agree or disagree with the current market price? "
            "If it disagrees, describe the gap in plain language — don't score it numerically."
        )

        price_pct = round(float(price) * 100)
        vol_str = f"${float(volume):,.0f}" if volume else "unknown"
        user_prompt = (
            f'The prediction market "{question}" currently trades at {price_pct}% '
            f"probability with {vol_str} in volume.\n\n"
            "Search X for recent discussion about this topic and analyze the sentiment."
        )

        chat.append(system(system_prompt))
        chat.append(user(user_prompt))
        response = chat.sample()

        result = self._extract_response(response)

        # Parse vibe from first content line for summary badge
        text = result["analysis_text"]
        lines = text.strip().split("\n")
        summary = "No analysis available"
        for line in lines:
            stripped = line.strip().lstrip("#").strip()
            if stripped and not stripped.startswith("-"):
                summary = stripped[:200]
                break

        # Check for divergence language
        divergence_note = None
        lower = text.lower()
        if "disagree" in lower or "diverge" in lower or "gap" in lower or "contrast" in lower:
            for line in lines:
                ll = line.lower()
                if any(w in ll for w in ("disagree", "diverge", "gap", "contrast")):
                    divergence_note = line.strip()
                    break

        return {
            "sentiment_summary": summary,
            "divergence_note": divergence_note,
            "analysis_text": text,
            "citations": json.dumps(result["citations"]),
            "sources_used": result["sources_used"],
            "timeframe": timeframe,
            "timestamp": datetime.now().isoformat(),
        }

    def discover_trending_topics(
        self, categories: str | None = None
    ) -> dict[str, Any]:
        """
        Discover trending prediction market topics on X.
        Uses SRS Prompt Set 2: Trending Discovery (Yeet Detector).
        """
        chat = self._create_chat()

        system_prompt = (
            "You are an expert at identifying prediction market topics generating "
            "unusual buzz on X. Focus on:\n"
            "- Topics with sudden spikes in discussion volume\n"
            "- Emerging narratives that could move prediction markets\n"
            "- Breaking news with market implications\n"
            "- Viral takes from credible analysts or insiders\n"
            "- Quality of discussions (avoid obvious spam or bot activity)\n\n"
            "Provide your analysis in this structure:\n"
            "1. Top 5-10 topics with the most X activity\n"
            "2. Whether sentiment leans toward a specific outcome\n"
            "3. Any topics where X discussion is ahead of prediction market price movement\n"
            "4. Emerging topics that don't have prediction markets yet but should"
        )

        cat_filter = f" Focus on {categories}." if categories else ""
        user_prompt = (
            "Search X for prediction market topics generating the most discussion "
            f"right now.{cat_filter}"
        )

        chat.append(system(system_prompt))
        chat.append(user(user_prompt))
        response = chat.sample()

        result = self._extract_response(response)
        return {
            "trending_analysis": result["analysis_text"],
            "categories": categories,
            "citations": json.dumps(result["citations"]),
            "sources_used": result["sources_used"],
            "timestamp": datetime.now().isoformat(),
        }

    def analyze_divergence(
        self, watchlist_summary: str
    ) -> dict[str, Any]:
        """
        Batch divergence analysis across multiple watched markets.
        Uses SRS Prompt Set 3: Divergence Analysis (Crowd vs. Street).
        """
        chat = self._create_chat()

        system_prompt = (
            "You are a divergence analyst specializing in prediction markets. "
            "Your job is to identify cases where public discussion on X disagrees "
            "with prediction market prices.\n\n"
            "A market trading at 80% while X is overwhelmingly skeptical is a signal.\n"
            "A market at 20% while X is buzzing with insider confidence is a signal.\n\n"
            "For each market provided, assess:\n"
            "- Does X sentiment agree or disagree with the current market price?\n"
            "- How strong is the disagreement (mild, moderate, severe)?\n"
            "- What is driving the disagreement (breaking news, insider info, "
            "emotional reaction, contrarian thesis)?\n\n"
            "Rank markets by divergence magnitude — biggest disagreements first."
        )

        user_prompt = (
            "I'm tracking these prediction markets:\n\n"
            f"{watchlist_summary}\n\n"
            "For each, search X for recent discussion and identify any divergence "
            "between the X crowd sentiment and the current market price."
        )

        chat.append(system(system_prompt))
        chat.append(user(user_prompt))
        response = chat.sample()

        result = self._extract_response(response)
        return {
            "divergence_analysis": result["analysis_text"],
            "citations": json.dumps(result["citations"]),
            "sources_used": result["sources_used"],
            "timestamp": datetime.now().isoformat(),
        }

    def health_check(self) -> dict[str, Any]:
        """Test xAI connection (no tools, just a simple chat)."""
        try:
            client = self._get_client()
            chat = client.chat.create(model=self.default_model)
            chat.append(user("Hello"))
            chat.sample()
            return {"status": "ok", "model": self.default_model}
        except Exception as e:
            logger.error(f"xAI health check failed: {e}")
            return {"status": "error", "message": str(e)}


sentiment_manager = SentimentManager()
