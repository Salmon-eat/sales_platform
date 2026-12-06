"""The team edits page texts in the admin; a deploy's seed-content no longer undoes the edit (CORE-130)."""

import json

from app.importers.content import seed_content
from app.models import UserRole
from app.models.pages import ContentBlock


async def test_an_edit_shows_at_once_and_survives_the_next_seed(api, db, login, tmp_path):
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
        json.dumps({"blocks": {"test-about": {"es": {"title": "Quiénes somos", "body": "Original"}}}})
    )
    await seed_content(db, seed)
    assert (await api.get("/v1/content/test-about?lang=es")).json()["body"] == "Editado"

    # back to the original: the mark goes, and the seed brings the first text back
    assert (await api.post("/v1/admin/content/test-about/es/original", headers=manager)).status_code == 204
    await seed_content(db, seed)
    assert (await api.get("/v1/content/test-about?lang=es")).json()["body"] == "Original"


async def test_only_staff_and_only_existing_texts(api, db, login):
    db.add(ContentBlock(key="test-faq", lang="es", title="FAQ", body=""))
    await db.flush()
    body = {"title": "x"}
    user = await login.headers(await login.user())
    assert (await api.put("/v1/admin/content/test-faq/es", json=body, headers=user)).status_code == 403
    manager = await login.headers(await login.user(UserRole.MANAGER))
    assert (await api.put("/v1/admin/content/no-such-page/es", json=body, headers=manager)).status_code == 404
    assert (await api.put("/v1/admin/content/test-faq/xx", json=body, headers=manager)).status_code == 404
    # a language the seed did not have yet is added
    added = await api.put("/v1/admin/content/test-faq/uk", json={"title": "Питання"}, headers=manager)
    assert added.status_code == 200
