import json
import logging
from typing import Any

import httpx

from config import settings

logger = logging.getLogger(__name__)


class PolymarketClient:
    def __init__(self):
        self.gamma_url = settings.polymarket_gamma_url
        self.clob_url = settings.polymarket_clob_url
        self._client: httpx.AsyncClient | None = None

    async def _get_client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(timeout=30.0)
        return self._client

    async def get_markets(
        self,
        limit: int = 50,
        offset: int = 0,
        order: str = "volume24hr",
        ascending: bool = False,
        active: bool = True,
        closed: bool = False,
        volume_num_min: float | None = None,
        tag_id: int | None = None,
    ) -> list[dict[str, Any]]:
        client = await self._get_client()
        params: dict[str, Any] = {
            "limit": limit,
            "offset": offset,
            "order": order,
            "ascending": str(ascending).lower(),
            "active": str(active).lower(),
            "closed": str(closed).lower(),
        }
        if volume_num_min is not None:
            params["volume_num_min"] = volume_num_min
        if tag_id is not None:
            params["tag_id"] = tag_id

        response = await client.get(f"{self.gamma_url}/markets", params=params)
        response.raise_for_status()
        return response.json()

    async def search_markets(
        self, query: str, limit: int = 20
    ) -> list[dict[str, Any]]:
        client = await self._get_client()
        response = await client.get(
            f"{self.gamma_url}/search", params={"query": query, "limit": limit}
        )
        response.raise_for_status()
        return response.json()

    async def get_market(self, market_id: str) -> dict[str, Any]:
        client = await self._get_client()
        response = await client.get(f"{self.gamma_url}/markets/{market_id}")
        response.raise_for_status()
        return response.json()

    async def get_order_books(
        self, token_ids: list[str]
    ) -> list[dict[str, Any]]:
        """Fetch order books for multiple tokens via POST /books (bulk endpoint).

        Each item in the response contains bids/asks arrays with {price, size} strings.
        """
        if not token_ids:
            return []
        client = await self._get_client()
        payload = [{"token_id": tid} for tid in token_ids]
        response = await client.post(f"{self.clob_url}/books", json=payload)
        response.raise_for_status()
        return response.json()

    async def get_price_history(
        self,
        clob_token_id: str,
        interval: str = "1w",
        fidelity: int = 60,
    ) -> dict[str, Any]:
        client = await self._get_client()
        response = await client.get(
            f"{self.clob_url}/prices-history",
            params={
                "market": clob_token_id,
                "interval": interval,
                "fidelity": fidelity,
            },
        )
        response.raise_for_status()
        return response.json()

    async def get_tags(self) -> list[dict[str, Any]]:
        client = await self._get_client()
        response = await client.get(f"{self.gamma_url}/tags")
        response.raise_for_status()
        return response.json()

    async def close(self):
        if self._client and not self._client.is_closed:
            await self._client.aclose()

    @staticmethod
    def parse_outcome_prices(raw: Any) -> dict[str, float]:
        """Parse outcomePrices — GOTCHA: Gamma API returns this as a JSON string."""
        try:
            prices = json.loads(raw) if isinstance(raw, str) else raw
            if isinstance(prices, list) and len(prices) >= 2:
                return {"yes": float(prices[0]), "no": float(prices[1])}
            return {"yes": 0.0, "no": 0.0}
        except (json.JSONDecodeError, ValueError, IndexError, TypeError):
            return {"yes": 0.0, "no": 0.0}

    @staticmethod
    def parse_clob_token_ids(raw: Any) -> dict[str, str]:
        """Parse clobTokenIds — index 0 = YES token, index 1 = NO token."""
        try:
            ids = json.loads(raw) if isinstance(raw, str) else raw
            if isinstance(ids, list) and len(ids) >= 2:
                return {"yes": ids[0], "no": ids[1]}
            return {"yes": "", "no": ""}
        except (json.JSONDecodeError, ValueError, IndexError, TypeError):
            return {"yes": "", "no": ""}


polymarket_client = PolymarketClient()
