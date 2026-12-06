"""The team edits page texts in the admin; a deploy's seed-content no longer undoes the edit (CORE-130)."""

import json

from app.api.routes import admin_content
from app.importers.content import seed_content
from app.models import UserRole
from app.models.pages import ContentBlock


async def test_an_edit_shows_at_once_survives_the_seed_and_can_be_undone(
    api, db, login, tmp_path, monkeypatch
):
    db.add(ContentBlock(key="test-about", lang="es", title="Quiénes somos", body="Original"))
    await db.flush()
    manager = await login.headers(await login.user(UserRole.MANAGER))

    saved = await api.put(
        "/v1/admin/content/test-about/es",
        json={"title": "Sobre nosotros", "body": "Editado"},
        headers=manager,
    )
    assert saved.status_code == 200 and saved.json()["edited_at"]
    assert (await api.get("/v1/content/test-about?lang=es")).json()["body"] == "Editado"

    seed = tmp_path / "content.json"
    seed.write_text(
        json.dumps({"blocks": {"test-about": {"es": {"title": "Quiénes somos", "body": "Original"}}}}),
        encoding="utf-8",
    )
    await seed_content(db, seed)
    assert (await api.get("/v1/content/test-about?lang=es")).json()["body"] == "Editado"

    # back to the original: the seed's text at once, no deploy needed
    monkeypatch.setattr(
        admin_content,
        "original_text",
        lambda key, lang: (
            {"title": "Quiénes somos", "body": "Original", "data": {}} if lang == "es" else None
        ),
    )
    assert (await api.post("/v1/admin/content/test-about/es/original", headers=manager)).status_code == 204
    assert (await api.get("/v1/content/test-about?lang=es")).json()["body"] == "Original"

    # a language the team added and then took back: the page falls back to Spanish again
    await api.put(
        "/v1/admin/content/test-about/uk", json={"title": "Про нас", "body": "Додано"}, headers=manager
    )
    assert (await api.get("/v1/content/test-about?lang=uk")).json()["lang"] == "uk"
    assert (await api.post("/v1/admin/content/test-about/uk/original", headers=manager)).status_code == 204
    assert (await api.get("/v1/content/test-about?lang=uk")).json()["lang"] == "es"


async def test_the_structured_part_keeps_its_shape(api, db, login):
    db.add(ContentBlock(key="test-faq", lang="es", title="FAQ", data={"items": [{"q": "¿?", "a": "Sí"}]}))
    await db.flush()
    manager = await login.headers(await login.user(UserRole.MANAGER))
    url = "/v1/admin/content/test-faq/es"

    broken = await api.put(
        url, json={"title": "FAQ", "data": {"items": {"q": "x", "a": "y"}}}, headers=manager
    )
    assert broken.status_code == 422
    renamed = await api.put(
        url, json={"title": "FAQ", "data": {"items": [{"question": "x"}]}}, headers=manager
    )
    assert renamed.status_code == 422
    more = {"items": [{"q": "¿Precio?", "a": "Gratis"}, {"q": "¿Idioma?", "a": "Cualquiera"}]}
    assert (await api.put(url, json={"title": "FAQ", "data": more}, headers=manager)).status_code == 200


async def test_only_staff_and_only_existing_texts(api, db, login):
    db.add(ContentBlock(key="test-terms", lang="es", title="Términos", body=""))
    await db.flush()
    body = {"title": "x"}
    user = await login.headers(await login.user())
    assert (await api.put("/v1/admin/content/test-terms/es", json=body, headers=user)).status_code == 403
    manager = await login.headers(await login.user(UserRole.MANAGER))
    assert (await api.put("/v1/admin/content/no-such-page/es", json=body, headers=manager)).status_code == 404
    assert (await api.put("/v1/admin/content/test-terms/xx", json=body, headers=manager)).status_code == 404


async def test_an_emptied_list_still_takes_only_proper_entries(api, db, login, monkeypatch):
    pattern = {"title": "FAQ", "body": "", "data": {"items": [{"q": "¿?", "a": "Sí"}]}}
    monkeypatch.setattr(admin_content, "original_text", lambda key, lang: pattern)
    db.add(ContentBlock(key="test-help", lang="es", title="FAQ", data={"items": []}))
    await db.flush()
    manager = await login.headers(await login.user(UserRole.MANAGER))
    url = "/v1/admin/content/test-help/es"
    assert (
        await api.put(url, json={"title": "FAQ", "data": {"items": [None]}}, headers=manager)
    ).status_code == 422
    good = {"items": [{"q": "¿Precio?", "a": "Gratis"}]}
    assert (await api.put(url, json={"title": "FAQ", "data": good}, headers=manager)).status_code == 200
