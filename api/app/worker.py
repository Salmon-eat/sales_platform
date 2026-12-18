"""Background jobs (APScheduler, as in Navtiro).

    python -m app.worker

Stage 2: auto-expire listings. Stage 4 adds seo_pages recount, stage 7 backups/alerts.
"""

import asyncio
import logging

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlalchemy import text

from app.core.config import settings
from app.core.db import SessionLocal, engine
from app.core.redis import redis
from app.search.spelling import refresh as refresh_search_words
from app.seo.counts import recount_seo_pages
from app.services.cache import bump_cache_version
from app.services.chat_notify import notify_unread
from app.services.event_notices import subscriptions_ending
from app.services.expiry_notify import notify_expiring
from app.services.gdpr import anonymize_expired
from app.services.listings import expire_listings
from app.services.outbox import send_due
from app.services.payments import cancel_stale
from app.services.searches import notify_new
from app.services.service_requests import notify_staff
from app.services.synonyms import collect as collect_synonyms

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("worker")

EXPIRE_EVERY_MINUTES = 10
SEO_RECOUNT_EVERY_MINUTES = 60
CHAT_NOTIFY_EVERY_MINUTES = 3
REQUEST_NOTICE_EVERY_MINUTES = 3
# often enough to be useful, rare enough that nobody gets a letter every ten minutes
SAVED_SEARCH_EVERY_MINUTES = 60
# new ads bring new words; often enough to matter, rare enough to be cheap
WORDS_EVERY_MINUTES = 30
STALE_ORDERS_EVERY_MINUTES = 60
# queued event letters (a payment, an ad checked): soon after the event, without a send per request
OUTBOX_EVERY_MINUTES = 1


async def expire_job() -> None:
    try:
        async with SessionLocal() as session:
            count = await expire_listings(session)
    except Exception:
        # e.g. the database is not migrated yet; the next run retries
        logger.exception("expire_listings failed")
        return
    if count:
        await bump_cache_version(redis)
        logger.info("expired %s listings", count)


async def stale_orders_job() -> None:
    """Orders unpaid for a day are given up, so the promo code uses they held come back."""
    try:
        async with SessionLocal() as session:
            count = await cancel_stale(session)
    except Exception:
        logger.exception("cancel_stale failed")
        return
    if count:
        logger.info("cancelled %s unpaid orders", count)


async def seo_recount_job() -> None:
    try:
        async with SessionLocal() as session:
            stats = await recount_seo_pages(session)
        logger.info("seo_pages recounted: %s", stats)
    except Exception:
        logger.exception("seo recount failed")


async def analytics_cleanup_job() -> None:
    """Site events are kept 13 months: enough to compare with the same month last year."""
    try:
        async with SessionLocal() as session:
            result = await session.execute(
                text("DELETE FROM analytics_events WHERE created_at < now() - interval '13 months'")
            )
            await session.commit()
        if result.rowcount:
            logger.info("deleted %s old analytics events", result.rowcount)
    except Exception:
        logger.exception("analytics cleanup failed")


async def chat_notify_job() -> None:
    """Somebody wrote and the other side has not opened it: one letter, a few minutes later."""
    try:
        async with SessionLocal() as session:
            count = await notify_unread(session)
        if count:
            logger.info("told %s people about waiting messages", count)
    except Exception:
        logger.exception("chat notifications failed")


async def request_notice_job() -> None:
    """A request to the team came in (staff, drivers, a home, a vehicle…): the team hears about it by email
    within minutes."""
    try:
        async with SessionLocal() as session:
            count = await notify_staff(session)
        if count:
            logger.info("told the team about %s requests", count)
    except Exception:
        logger.exception("request notices failed")


async def search_words_job() -> None:
    """The site's own vocabulary, rebuilt from the live ads: what a misspelled word is repaired against."""
    try:
        async with SessionLocal() as session:
            count = await refresh_search_words(session)
        logger.info("search vocabulary: %s words", count)
    except Exception:
        logger.exception("search vocabulary refresh failed")


async def synonyms_job() -> None:
    """What people searched for in vain, and where they went instead: synonyms learned from it."""
    try:
        async with SessionLocal() as session:
            written, applied = await collect_synonyms(session)
        if written or applied:
            await bump_cache_version(redis, taxonomy=True)
            logger.info("search words learned: %s applied, %s waiting for a decision", applied, written)
    except Exception:
        logger.exception("synonym proposals failed")


async def saved_searches_job() -> None:
    """A saved search tells its owner when something new turns up, once an hour at most."""
    try:
        async with SessionLocal() as session:
            count = await notify_new(session, redis, settings.public_site_url.rstrip("/"))
        if count:
            logger.info("told %s people about new ads in their searches", count)
    except Exception:
        logger.exception("saved search notifications failed")


async def expiry_notify_job() -> None:
    """Ads ending in the next days: their authors hear about it once, in the morning."""
    try:
        async with SessionLocal() as session:
            count = await notify_expiring(session)
        if count:
            logger.info("told %s people that their ads end soon", count)
    except Exception:
        logger.exception("expiry reminders failed")


async def gdpr_job() -> None:
    """Closed applications older than the retention period lose their personal data (admin spec §9)."""
    try:
        async with SessionLocal() as session:
            count = await anonymize_expired(session)
        if count:
            logger.info("anonymized %s old applications", count)
    except Exception:
        logger.exception("gdpr anonymization failed")


async def outbox_job() -> None:
    """Send the event letters that are due."""
    try:
        async with SessionLocal() as session:
            count = await send_due(session)
        if count:
            logger.info("sent %s queued letters", count)
    except Exception:
        logger.exception("sending queued letters failed")


async def subscriptions_ending_job() -> None:
    """Remind people that a plan ends in a few days."""
    try:
        async with SessionLocal() as session:
            count = await subscriptions_ending(session)
        if count:
            logger.info("%s plans end soon: reminders queued", count)
    except Exception:
        logger.exception("plan reminders failed")


async def main() -> None:
    scheduler = AsyncIOScheduler(timezone="Europe/Madrid")
    scheduler.add_job(
        expire_job, "interval", minutes=EXPIRE_EVERY_MINUTES, id="expire_listings", coalesce=True
    )
    scheduler.add_job(
        seo_recount_job, "interval", minutes=SEO_RECOUNT_EVERY_MINUTES, id="seo_recount", coalesce=True
    )
    scheduler.add_job(
        chat_notify_job, "interval", minutes=CHAT_NOTIFY_EVERY_MINUTES, id="chat_notify", coalesce=True
    )
    scheduler.add_job(
        request_notice_job,
        "interval",
        minutes=REQUEST_NOTICE_EVERY_MINUTES,
        id="request_notice",
        coalesce=True,
    )
    scheduler.add_job(
        saved_searches_job, "interval", minutes=SAVED_SEARCH_EVERY_MINUTES, id="saved_searches", coalesce=True
    )
    scheduler.add_job(
        search_words_job, "interval", minutes=WORDS_EVERY_MINUTES, id="search_words", coalesce=True
    )
    scheduler.add_job(
        stale_orders_job, "interval", minutes=STALE_ORDERS_EVERY_MINUTES, id="stale_orders", coalesce=True
    )
    scheduler.add_job(synonyms_job, "cron", hour=3, minute=20, id="synonym_proposals", coalesce=True)
    scheduler.add_job(analytics_cleanup_job, "cron", hour=4, id="analytics_cleanup", coalesce=True)
    scheduler.add_job(gdpr_job, "cron", hour=4, minute=30, id="gdpr_anonymize", coalesce=True)
    scheduler.add_job(expiry_notify_job, "cron", hour=10, id="expiry_notify", coalesce=True)
    scheduler.add_job(outbox_job, "interval", minutes=OUTBOX_EVERY_MINUTES, id="outbox", coalesce=True)
    scheduler.add_job(
        subscriptions_ending_job, "cron", hour=10, minute=15, id="subscriptions_ending", coalesce=True
    )
    scheduler.start()
    logger.info("worker started")
    await expire_job()  # catch up right after a restart
    await seo_recount_job()
    await search_words_job()
    try:
        await asyncio.Event().wait()
    finally:
        scheduler.shutdown(wait=False)
        await redis.aclose()
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
