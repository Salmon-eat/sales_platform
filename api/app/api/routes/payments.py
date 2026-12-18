"""The price lists and Stripe's callback.

The callback is public because Stripe has to reach it; it is protected by the signature it carries,
not by who is calling.
"""

import json
from typing import Any

from fastapi import APIRouter, Request, status

from app.api.deps import SessionDep
from app.schemas.common import Lang
from app.services import payments, pricing

router = APIRouter(tags=["payments"])


@router.get("/services")
async def services(session: SessionDep, lang: Lang = "es") -> dict[str, Any]:
    """The promotions an author can buy for an ad or a firm, and whether a card can pay for them."""
    return {"products": await pricing.price_list(session, lang), "card_payments": payments.configured()}


@router.get("/tariffs")
async def tariffs(session: SessionDep, lang: Lang = "es") -> dict[str, Any]:
    """Both tariffs pages: plans, promotions, the team's services and the free start period."""
    return await pricing.tariffs(session, lang)


@router.post("/payments/webhook", status_code=status.HTTP_200_OK)
async def webhook(request: Request, session: SessionDep) -> dict[str, str]:
    """Stripe tells us the money arrived. Anything unsigned is refused."""
    payload = await request.body()
    payments.check_signature(payload, request.headers.get("stripe-signature"))
    event = json.loads(payload.decode() or "{}")
    return {"result": await payments.handle_event(session, event)}
