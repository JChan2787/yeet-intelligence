import os

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from database import get_db
from models import PipelineRun
from schemas import DiscoveryRequest, SchedulerConfigRequest
from services.pipeline_runner import pipeline_runner
from services.scheduler import scheduler_service

router = APIRouter()


@router.post("/discover")
async def run_discovery(
    body: DiscoveryRequest | None = None,
    db: AsyncSession = Depends(get_db),
):
    """Trigger a discovery pipeline run."""
    if body is None:
        body = DiscoveryRequest()
    result = await pipeline_runner.run_discovery(
        db, limit=body.limit, volume_min=body.volume_min
    )
    return result


@router.post("/enrich/{market_id}")
async def enrich_market(
    market_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Run depth + snapshot enrichment for a single watched market."""
    result = await pipeline_runner.enrich_single_market(db, market_id)
    if result.get("status") == "error":
        reason = result.get("reason", "Unknown error")
        if "not found" in reason.lower():
            raise HTTPException(status_code=404, detail=reason)
        raise HTTPException(status_code=400, detail=reason)
    return result


@router.get("/status")
async def pipeline_status(db: AsyncSession = Depends(get_db)):
    """Get current pipeline status and last run info."""
    result = await db.execute(
        select(PipelineRun).order_by(PipelineRun.started_at.desc()).limit(1)
    )
    last_run = result.scalar_one_or_none()

    next_run = scheduler_service.next_run_time
    return {
        "running": pipeline_runner.is_running,
        "scheduler_enabled": scheduler_service.is_enabled,
        "interval_hours": scheduler_service.interval_hours,
        "next_run": next_run.isoformat() if next_run else None,
        "last_run": (
            {
                "id": last_run.id,
                "mode": last_run.mode,
                "status": last_run.status,
                "markets_scanned": last_run.markets_scanned,
                "started_at": (
                    last_run.started_at.isoformat() if last_run.started_at else None
                ),
                "completed_at": (
                    last_run.completed_at.isoformat()
                    if last_run.completed_at
                    else None
                ),
            }
            if last_run
            else None
        ),
    }


@router.post("/scheduler/start")
async def start_scheduler(body: SchedulerConfigRequest | None = None):
    """Start the scheduler. Optionally set interval."""
    interval = body.interval_hours if body else None
    result = scheduler_service.start(interval_hours=interval)
    if result.get("status") == "error":
        raise HTTPException(status_code=500, detail=result.get("reason"))
    return result


@router.post("/scheduler/stop")
async def stop_scheduler():
    """Stop the scheduler."""
    return scheduler_service.stop()


@router.post("/scheduler/configure")
async def configure_scheduler(body: SchedulerConfigRequest):
    """Update scheduler interval. If running, restarts with new interval."""
    return scheduler_service.configure(interval_hours=body.interval_hours)


@router.post("/kill")
async def kill_server():
    """Force kill the entire process tree (reloader parent + worker)."""
    import signal

    parent_pid = os.getppid()
    try:
        os.kill(parent_pid, signal.SIGTERM)
    except OSError:
        pass
    os._exit(0)
