from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


# --- Markets ---


class MarketResponse(BaseModel):
    id: str
    slug: str | None = None
    question: str
    category: str | None = None
    volume: float | None = None
    volume_24h: float | None = None
    liquidity: float | None = None
    outcome_prices: dict[str, float] | None = None
    clob_token_ids: dict[str, str] | None = None
    end_date: str | None = None
    image_url: str | None = None
    description: str | None = None
    active: bool = True
    last_updated: datetime | None = None

    model_config = {"from_attributes": True}


# --- Watchlist ---


class WatchlistCreate(BaseModel):
    market_id: str
    notes: str | None = None
    alert_threshold: float = Field(default=0.10, ge=0.0, le=1.0)


class WatchlistUpdate(BaseModel):
    notes: str | None = None
    alert_threshold: float | None = Field(default=None, ge=0.0, le=1.0)


class WatchlistResponse(BaseModel):
    id: int
    market_id: str
    added_at: datetime
    notes: str | None = None
    alert_threshold: float
    last_price: float | None = None
    last_checked: datetime | None = None
    market: MarketResponse | None = None

    model_config = {"from_attributes": True}


# --- Pipeline ---


class PipelineRunResponse(BaseModel):
    id: str
    mode: str
    status: str
    markets_scanned: int | None = None
    sentiment_calls: int | None = None
    briefings_generated: int | None = None
    error_message: str | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None

    model_config = {"from_attributes": True}


class PipelineStatus(BaseModel):
    running: bool
    last_run: PipelineRunResponse | None = None
    scheduler_enabled: bool = False
    interval_hours: int = 6
    next_run: datetime | None = None


class SchedulerConfigRequest(BaseModel):
    interval_hours: int = Field(ge=1, le=168)


class DiscoveryRequest(BaseModel):
    limit: int = Field(default=50, ge=1, le=200)
    volume_min: float = Field(default=100000, ge=0)


class DiscoveryResult(BaseModel):
    run_id: str
    status: str
    markets_scanned: int
    error: str | None = None


# --- Sentiment ---


class SentimentResponse(BaseModel):
    id: int
    market_id: str
    sentiment_summary: str
    divergence_note: str | None = None
    analysis_text: str | None = None
    citations: str | None = None
    sources_used: int | None = None
    timeframe: str | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


# --- Briefings ---


class BriefingResponse(BaseModel):
    id: int
    briefing_type: str
    content_json: Any | None = None
    content_markdown: str | None = None
    run_id: str | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


# --- Snapshots ---


class SnapshotResponse(BaseModel):
    id: int
    market_id: str
    price: float
    volume: float | None = None
    volume_24h: float | None = None
    captured_at: datetime

    model_config = {"from_attributes": True}
