# Yeet Intelligence

A Polymarket analytics dashboard with AI-powered sentiment analysis via Grok.

> **Status:** Active Development

![Dashboard](docs/sample-001-half.png)

## Features

- **Market Discovery** — Fetches and tracks high-volume prediction markets from Polymarket
- **Watchlist** — Pin markets you care about with custom alert thresholds
- **AI Sentiment Analysis** — Grok-powered X/Twitter discourse analysis with citations and price divergence detection
- **Automated Briefings** — AI-generated market summaries from collected data
- **Price History & Depth Charts** — CLOB price tracking, volume trends, order book visualization
- **Scheduled Pipeline** — Configurable auto-discovery with APScheduler
- **Docker Deployment** — Single `docker-compose up` for the full stack

## Screenshots

<details>
<summary>Briefing View</summary>

![Briefing](docs/sample-002-half.png)
</details>

<details>
<summary>Market Detail</summary>

![Market Detail](docs/sample-003-half.png)
</details>

<details>
<summary>Sentiment Analysis</summary>

![Sentiment](docs/sample-004-half.png)
</details>

## Architecture

```mermaid
flowchart TB
    subgraph External["External APIs"]
        PM["Polymarket\nGamma + CLOB API"]
        GROK["Grok (xAI)\nX/Twitter Sentiment"]
    end

    subgraph Docker["Docker Compose · port 42069"]
        NGINX["Nginx\nReverse Proxy"]

        subgraph Backend["Backend · FastAPI"]
            ROUTER["API Routers\nmarkets · watchlist · sentiment\nsnapshots · briefings · pipeline"]
            SERVICES["Services"]
            PIPE["PipelineRunner"]
            SCHED["APScheduler"]
            DB[("SQLite\nyeet.db")]
        end

        subgraph Frontend["Frontend · React + Vite"]
            PAGES["Dashboard\nMarket Detail"]
            HOOKS["TanStack Query\nAPI Hooks"]
        end
    end

    NGINX -->|"/api/*"| ROUTER
    NGINX -->|"/*"| PAGES
    PAGES --> HOOKS --> ROUTER
    ROUTER --> SERVICES --> DB
    PIPE --> PM
    PIPE --> GROK
    PIPE --> DB
    SCHED -->|"interval"| PIPE
    SERVICES --> PM
```

### Pipeline Flow

```mermaid
flowchart LR
    A["Trigger\n(Manual / Scheduler)"] --> B["Discover\nFetch markets from\nPolymarket Gamma API"]
    B --> C["Enrich\nOrder book depth\n+ snapshot capture"]
    C --> D["Analyze\nGrok sentiment\n(up to 10/run)"]
    D --> E["Compose\nAI briefing from\ncollected data"]
    E --> F["Store\nSQLite + Dashboard\nrefresh"]
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Python 3.12, FastAPI, SQLAlchemy 2.0 (async), aiosqlite |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS v4, TanStack Query, Recharts |
| Sentiment | xai-sdk (Grok) |
| Scheduling | APScheduler |
| Database | SQLite |
| Proxy | Nginx |
| Deployment | Docker Compose |

## Quickstart

### Local Development

```bash
# Backend
cd backend
pip install -r requirements.txt
cp .env.example .env  # Add your XAI_API_KEY
python run.py

# Frontend (separate terminal)
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`

### Docker

```bash
cp .env.example .env  # Add your XAI_API_KEY
docker-compose up --build
```

Open `http://localhost:42069`

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `XAI_API_KEY` | For sentiment | — | xAI/Grok API key for X/Twitter sentiment analysis |
| `DATABASE_URL` | No | `sqlite+aiosqlite:///./data/yeet.db` | SQLAlchemy database URL |
| `SCHEDULER_ENABLED` | No | `false` | Auto-start discovery scheduler on boot |
| `SCHEDULER_INTERVAL_HOURS` | No | `6` | Hours between scheduled discovery runs |
| `SNAPSHOT_RETENTION_DAYS` | No | `90` | Days to keep snapshot history |
| `CORS_ORIGINS` | No | `http://localhost:5173` | Allowed CORS origins |

## Project Structure

```
polymarket-analytics/
├── backend/
│   ├── routers/          # API route handlers (6 modules)
│   ├── services/         # Business logic (pipeline, sentiment, scheduler, etc.)
│   ├── main.py           # FastAPI app + lifespan
│   ├── models.py         # SQLAlchemy ORM models (6 tables)
│   ├── schemas.py        # Pydantic request/response models
│   ├── config.py         # pydantic-settings configuration
│   ├── database.py       # Async engine + session factory
│   └── run.py            # Entry point (port fallback, signal handling)
├── frontend/
│   └── src/
│       ├── pages/        # Dashboard, MarketDetailPage
│       ├── components/   # MarketCard, WatchlistPanel, BriefingPanel, etc.
│       └── api/          # TanStack Query hooks + fetch client
├── nginx/
│   └── nginx.conf        # Reverse proxy config
├── docs/                 # Screenshots, API reference
├── docker-compose.yml
└── .env.example
```

## API Documentation

See [docs/API.md](docs/API.md) for the full API reference covering all 22 endpoints.

## Database Schema

| Table | Description |
|-------|-------------|
| `markets` | Discovered markets (prices, volume, liquidity, order book data) |
| `watchlist_items` | User-tracked markets with alert thresholds |
| `snapshots` | Time-series price/volume/depth captures |
| `sentiment_results` | Grok analysis output (summary, citations, divergence notes) |
| `briefings` | AI-generated market briefings (markdown + JSON) |
| `pipeline_runs` | Execution logs for discovery/enrichment runs |

## Roadmap

- [ ] Dashboard search bar (pending Polymarket Gamma API key)
- [ ] Snapshot retention controls in GUI
- [ ] Enhanced chart visualizations
- [ ] Pagination improvements
- [ ] Test suite
- [ ] VPS deployment

## Disclaimer

**This project is not financial advice.** Yeet Intelligence is a read-only monitoring and analytics tool. It does not execute trades, manage funds, or interact with any trading API.

Sentiment analysis results and automated briefings are generated from publicly available data and AI interpretation. They are provided for **informational and educational purposes only** and should not be construed as investment recommendations, financial guidance, or trading signals.

Prediction markets are speculative and carry risk. Always conduct your own research and consult a qualified financial advisor before making any trading decisions. Use at your own risk.

This project is not affiliated with or endorsed by Polymarket.

## License

MIT
