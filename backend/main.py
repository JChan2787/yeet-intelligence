from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import settings
from database import init_db
from routers import briefings, markets, pipeline, sentiment, snapshots, watchlist
from services.polymarket_client import polymarket_client
from services.scheduler import scheduler_service


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    scheduler_service.initialize()
    yield
    scheduler_service.shutdown()
    await polymarket_client.close()


app = FastAPI(title="Yeet Intelligence", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins.split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(markets.router, prefix="/api/markets", tags=["markets"])
app.include_router(watchlist.router, prefix="/api/watchlist", tags=["watchlist"])
app.include_router(pipeline.router, prefix="/api/pipeline", tags=["pipeline"])
app.include_router(briefings.router, prefix="/api/briefings", tags=["briefings"])
app.include_router(sentiment.router, prefix="/api/sentiment", tags=["sentiment"])
app.include_router(snapshots.router, prefix="/api/snapshots", tags=["snapshots"])


@app.get("/api/health")
async def health():
    return {"status": "ok", "service": "yeet-intelligence"}
