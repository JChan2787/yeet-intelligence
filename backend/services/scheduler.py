import logging
from datetime import datetime

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.interval import IntervalTrigger

from config import settings
from database import async_session
from services.pipeline_runner import pipeline_runner

logger = logging.getLogger(__name__)


class SchedulerService:
    """Singleton wrapper around APScheduler's AsyncIOScheduler.

    Manages automated discovery pipeline runs on a configurable interval.
    """

    JOB_ID = "discovery_pipeline"

    def __init__(self) -> None:
        self._scheduler: AsyncIOScheduler | None = None
        self._interval_hours: int = settings.scheduler_interval_hours
        self._enabled: bool = False

    @property
    def is_enabled(self) -> bool:
        return self._enabled

    @property
    def interval_hours(self) -> int:
        return self._interval_hours

    @property
    def next_run_time(self) -> datetime | None:
        if not self._scheduler or not self._enabled:
            return None
        job = self._scheduler.get_job(self.JOB_ID)
        return job.next_run_time if job else None

    async def _run_scheduled_pipeline(self) -> None:
        """Job callback. Creates its own DB session (outside FastAPI request cycle)."""
        logger.info("Scheduled pipeline run starting...")
        async with async_session() as session:
            result = await pipeline_runner.run_discovery(session)
            logger.info("Scheduled pipeline result: %s", result.get("status"))

    def initialize(self) -> None:
        """Create the scheduler instance. Called once at app startup."""
        self._scheduler = AsyncIOScheduler(
            job_defaults={"coalesce": True, "max_instances": 1}
        )
        self._scheduler.start()
        logger.info("APScheduler initialized")

        if settings.scheduler_enabled:
            self.start()

    def start(self, interval_hours: int | None = None) -> dict:
        """Add or replace the recurring discovery job."""
        if interval_hours is not None:
            self._interval_hours = interval_hours

        if not self._scheduler:
            return {"status": "error", "reason": "scheduler not initialized"}

        # Remove existing job if any (idempotent replace)
        if self._scheduler.get_job(self.JOB_ID):
            self._scheduler.remove_job(self.JOB_ID)

        self._scheduler.add_job(
            self._run_scheduled_pipeline,
            trigger=IntervalTrigger(hours=self._interval_hours),
            id=self.JOB_ID,
            name="Discovery Pipeline",
            replace_existing=True,
        )
        self._enabled = True
        next_run = self.next_run_time
        logger.info("Scheduler started: every %dh", self._interval_hours)
        return {
            "status": "started",
            "interval_hours": self._interval_hours,
            "next_run": next_run.isoformat() if next_run else None,
        }

    def stop(self) -> dict:
        """Remove the recurring job. Scheduler stays alive for restart."""
        if self._scheduler and self._scheduler.get_job(self.JOB_ID):
            self._scheduler.remove_job(self.JOB_ID)
        self._enabled = False
        logger.info("Scheduler stopped")
        return {"status": "stopped"}

    def configure(self, interval_hours: int) -> dict:
        """Update interval. If running, restart with new interval."""
        self._interval_hours = interval_hours
        if self._enabled:
            return self.start(interval_hours=interval_hours)
        return {
            "status": "configured",
            "interval_hours": self._interval_hours,
            "enabled": False,
        }

    def shutdown(self) -> None:
        """Full shutdown. Called at app teardown."""
        if self._scheduler:
            self._scheduler.shutdown(wait=False)
            logger.info("APScheduler shut down")


scheduler_service = SchedulerService()
