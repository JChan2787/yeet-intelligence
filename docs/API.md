# API Reference

Base URL: `http://localhost:8000/api`

All endpoints return JSON. Dates are ISO 8601 strings.

---

## Markets

### `GET /api/markets/`

List markets from the local database or live from Polymarket.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `limit` | int | 50 | Results per page (1–200) |
| `offset` | int | 0 | Pagination offset |
| `volume_min` | float | — | Minimum volume filter |
| `source` | string | `"db"` | `"db"` for local, `"live"` for Polymarket API |

**Response (`source=db`):**
```json
{
  "items": [{ "id": "...", "question": "...", "volume": 1234.56, ... }],
  "total": 150
}
```

### `GET /api/markets/search`

> **Disabled.** Polymarket Gamma API now requires authentication (401). Frontend search bar is disabled pending a Gamma API key.

| Param | Type | Description |
|-------|------|-------------|
| `query` | string | Search keyword (min 2 chars) |

### `GET /api/markets/tags`

Get available Polymarket categories/tags. No parameters.

### `GET /api/markets/price-history/{clob_token_id}`

Get CLOB token price history for charting.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `interval` | string | `"1w"` | Time range |
| `fidelity` | int | 60 | Data point granularity |

### `GET /api/markets/{market_id}`

Get a single market by ID.

**Response:** Full market object with parsed prices, order book data, and metadata.

**Errors:** `404` if market not found.

---

## Watchlist

### `GET /api/watchlist/`

List all watched markets with their associated market data. Ordered by most recently added.

**Response:** Array of watchlist entries, each containing watchlist metadata and a nested `market` object.

### `POST /api/watchlist/`

Add a market to the watchlist.

**Body:**
```json
{
  "market_id": "0x...",
  "notes": "Tracking for election cycle",
  "alert_threshold": 0.10
}
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `market_id` | string | required | Market ID (must exist in DB) |
| `notes` | string | null | User notes |
| `alert_threshold` | float | 0.10 | Price change alert threshold (0.0–1.0) |

**Errors:** `404` if market not in DB. `409` if already on watchlist.

### `DELETE /api/watchlist/{item_id}`

Remove a watchlist entry by its watchlist item ID.

**Errors:** `404` if item not found.

### `PATCH /api/watchlist/{item_id}`

Update notes or alert threshold on a watchlist item.

**Body:**
```json
{
  "notes": "Updated notes",
  "alert_threshold": 0.15
}
```

Both fields are optional — only provided fields are updated.

**Errors:** `404` if item not found.

---

## Sentiment

Requires `XAI_API_KEY` in environment. Uses Grok for real-time X/Twitter sentiment analysis.

### `GET /api/sentiment/health`

Check xAI/Grok connection status.

**Response:**
```json
{ "status": "unconfigured", "message": "XAI_API_KEY not set" }
```
or health check result from the Grok API.

### `POST /api/sentiment/analyze/{market_id}`

Run sentiment analysis on a market. Queries Grok for X/Twitter discourse, persists the result.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `timeframe` | string | `"1d"` | Analysis window: `1d`, `today`, `3d`, `1w` |

**Response:**
```json
{
  "id": 1,
  "market_id": "0x...",
  "sentiment_summary": "Bullish — 73% positive mentions...",
  "divergence_note": "Price at 45¢ but sentiment strongly bullish",
  "analysis_text": "Full analysis paragraph...",
  "citations": "[@user1: ..., @user2: ...]",
  "sources_used": 12,
  "timeframe": "1d",
  "created_at": "2026-02-26T05:00:00"
}
```

**Errors:** `422` if `XAI_API_KEY` not configured.

### `GET /api/sentiment/market/{market_id}`

Get the most recent sentiment result for a market.

**Response:** Sentiment object or `null`.

### `GET /api/sentiment/market/{market_id}/history`

Get all sentiment results for a market, newest first.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `limit` | int | 50 | Max results (1–200) |

### `GET /api/sentiment/batch`

Get latest sentiment for multiple markets in one call.

| Param | Type | Description |
|-------|------|-------------|
| `market_ids` | string | Comma-separated market IDs |

**Response:** Object keyed by market ID, each value is a sentiment summary.

---

## Snapshots

### `GET /api/snapshots/{market_id}`

Get price/volume snapshot history for a market. Chronological order (oldest first) for charting.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `limit` | int | 200 | Max snapshots (1–1000) |
| `offset` | int | 0 | Pagination offset |

**Response:**
```json
[
  {
    "id": 1,
    "market_id": "0x...",
    "price": 0.45,
    "volume": 150000.0,
    "volume_24h": 12000.0,
    "liquidity": 50000.0,
    "spread": 0.02,
    "best_bid": 0.44,
    "best_ask": 0.46,
    "depth_bid_10pct": 5000.0,
    "depth_ask_10pct": 4500.0,
    "book_imbalance": 0.05,
    "captured_at": "2026-02-26T05:00:00"
  }
]
```

---

## Briefings

AI-generated market briefings composed from collected data and sentiment.

### `GET /api/briefings/`

List recent briefings.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `limit` | int | 10 | Max results (1–50) |
| `briefing_type` | string | — | Filter by type |

### `GET /api/briefings/latest`

Get the most recent briefing.

**Response:** Briefing object with `content_markdown` and `content_json`, or `null`.

### `POST /api/briefings/compose`

Manually trigger briefing composition from existing data. No request body.

**Response:** The newly composed briefing, or `{ "status": "no_data" }` if insufficient data.

---

## Pipeline

Discovery, enrichment, and scheduler management.

### `POST /api/pipeline/discover`

Trigger a market discovery run. Fetches markets from Polymarket and stores them locally.

**Body (optional):**
```json
{
  "limit": 50,
  "volume_min": 100000
}
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `limit` | int | 50 | Markets to fetch (1–200) |
| `volume_min` | float | 100000 | Minimum volume filter |

### `POST /api/pipeline/enrich/{market_id}`

Run depth + snapshot enrichment for a single watched market.

**Errors:** `404` if market not found. `400` on enrichment failure.

### `GET /api/pipeline/status`

Get current pipeline and scheduler status.

**Response:**
```json
{
  "running": false,
  "scheduler_enabled": true,
  "interval_hours": 6,
  "next_run": "2026-02-26T11:00:00",
  "last_run": {
    "id": "abc-123",
    "mode": "discovery",
    "status": "completed",
    "markets_scanned": 50,
    "started_at": "2026-02-26T05:00:00",
    "completed_at": "2026-02-26T05:01:30"
  }
}
```

### `POST /api/pipeline/scheduler/start`

Start the background scheduler.

**Body (optional):**
```json
{ "interval_hours": 6 }
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `interval_hours` | int | — | Run interval in hours (1–168) |

### `POST /api/pipeline/scheduler/stop`

Stop the background scheduler. No request body.

### `POST /api/pipeline/scheduler/configure`

Update scheduler interval. If already running, restarts with the new interval.

**Body:**
```json
{ "interval_hours": 12 }
```

### `POST /api/pipeline/kill`

Force kill the server process tree. Used for clean shutdown from the dashboard.
