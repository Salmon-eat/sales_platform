"""Blocking the other side of a conversation, and reporting one of their messages to the team."""

from sqlalchemy import select

from app.models import ConversationMessage, Listing, UserRole


async def conversation(login, make):
    seller, buyer = await login.user(), await login.user()
    chat = await make.chat(buyer, await make.listing(seller), text="Hello, still for sale?")
    return seller, buyer, chat


async def write(api, login, who, chat, text="hi"):
    return await api.post(
        f"/v1/my/chats/{chat.id}/messages", json={"text": text}, headers=await login.headers(who)
    )


async def test_after_a_block_neither_side_can_write_until_it_is_lifted(api, login, make):
    seller, buyer, chat = await conversation(login, make)
    seller_headers = await login.headers(seller)

    assert (await api.post(f"/v1/my/chats/{chat.id}/block", headers=seller_headers)).status_code == 204
    for who in (buyer, seller):
        response = await write(api, login, who, chat)
        assert (response.status_code, response.json()["detail"]) == (403, "blocked")

    seen_by_seller = (await api.get(f"/v1/my/chats/{chat.id}", headers=seller_headers)).json()
    seen_by_buyer = (await api.get(f"/v1/my/chats/{chat.id}", headers=await login.headers(buyer))).json()
    assert (seen_by_seller["i_blocked"], seen_by_seller["can_write"]) == (True, False)
    assert (seen_by_buyer["i_blocked"], seen_by_buyer["can_write"]) == (False, False)

    # only the one who blocked can lift it
    buyer_lifts = await api.delete(f"/v1/my/chats/{chat.id}/block", headers=await login.headers(buyer))
    assert buyer_lifts.status_code == 204
    assert (await write(api, login, buyer, chat)).status_code == 403
    assert (await api.delete(f"/v1/my/chats/{chat.id}/block", headers=seller_headers)).status_code == 204
    assert (await write(api, login, buyer, chat)).status_code == 200


async def test_a_block_also_stops_a_new_conversation_about_another_ad(api, login, make):
    seller, buyer, chat = await conversation(login, make)
    await api.post(f"/v1/my/chats/{chat.id}/block", headers=await login.headers(seller))
    other_ad = await make.listing(seller)
    response = await api.post(
        "/v1/my/chats",
        json={"listing_id": other_ad.id, "text": "me again"},
        headers=await login.headers(buyer),
    )
    assert (response.status_code, response.json()["detail"]) == (403, "blocked")


async def test_an_outsider_cannot_block_or_report_in_somebody_elses_chat(api, db, login, make):
    _, _, chat = await conversation(login, make)
    outsider = await login.headers(await login.user())
    first = await db.scalar(select(ConversationMessage).where(ConversationMessage.conversation_id == chat.id))
    assert (await api.post(f"/v1/my/chats/{chat.id}/block", headers=outsider)).status_code == 404
    report = await api.post(
        f"/v1/my/chats/{chat.id}/messages/{first.id}/report", json={"reason": "spam"}, headers=outsider
    )
    assert report.status_code == 404


async def test_a_reported_message_reaches_the_team_with_its_text_and_can_get_the_sender_blocked(
    api, db, login, make
):
    seller, buyer, chat = await conversation(login, make)
    [message] = list(
        await db.scalars(select(ConversationMessage).where(ConversationMessage.conversation_id == chat.id))
    )
    seller_headers = await login.headers(seller)

    # nobody reports their own message
    own = await api.post(
        f"/v1/my/chats/{chat.id}/messages/{message.id}/report",
        json={"reason": "spam"},
        headers=await login.headers(buyer),
    )
    assert own.status_code == 404
    for _ in range(2):  # a second report from the same person changes nothing
        response = await api.post(
            f"/v1/my/chats/{chat.id}/messages/{message.id}/report",
            json={"reason": "offensive"},
            headers=seller_headers,
        )
        assert response.status_code == 202

    manager = await login.headers(await login.user(UserRole.MANAGER))
    [queued] = (await api.get("/v1/admin/reports/messages", headers=manager)).json()
    assert (queued["message_text"], queued["sender_id"], queued["reason"]) == (
        "Hello, still for sale?",
        buyer.id,
        "offensive",
    )

    resolved = await api.post(
        f"/v1/admin/reports/messages/{queued['id']}/resolve",
        json={"action": "accept", "block_reason": "abuse in chat"},
        headers=manager,
    )
    assert resolved.status_code == 204
    await db.refresh(buyer)
    assert buyer.is_active is False
    assert (await api.get("/v1/admin/reports/messages", headers=manager)).json() == []


async def test_the_report_keeps_its_copy_when_the_ad_and_its_chat_are_deleted(api, db, login, make):
    seller, buyer, chat = await conversation(login, make)
    reply = await write(api, login, seller, chat, text="(threats)")
    message_id = reply.json()["messages"][-1]["id"]
    report = await api.post(
        f"/v1/my/chats/{chat.id}/messages/{message_id}/report",
        json={"reason": "offensive"},
        headers=await login.headers(buyer),
    )
    assert report.status_code == 202

    # the seller deletes the ad, and the conversation with its messages goes with it
    await db.delete(await db.get(Listing, chat.listing_id))
    await db.flush()

    manager = await login.headers(await login.user(UserRole.MANAGER))
    [queued] = (await api.get("/v1/admin/reports/messages", headers=manager)).json()
    assert (queued["message_text"], queued["sender_id"]) == ("(threats)", seller.id)
