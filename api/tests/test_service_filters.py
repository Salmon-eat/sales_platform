"""Services filter by the seller's rating (4+ from visible reviews) and by urgent jobs; other sections
do not offer these filters at all."""

from sqlalchemy import select

from app.core.sections import SERVICES_SECTION
from app.models import Category, Section, SellerReview
from app.search.params import SectionRules, canonical_query, parse_filters
from tests.factories import everywhere


def test_service_switches_only_in_services() -> None:
    raw = {"rated": ["1"], "urgent": ["1"]}
    services = SectionRules.for_section(SERVICES_SECTION)
    assert canonical_query(parse_filters(raw, rules=services)) == "rated=1&urgent=1"
    for other in ("motor", "empleo", None):
        assert canonical_query(parse_filters(raw, rules=SectionRules.for_section(other))) == ""


async def _services_category(db) -> Category:
    section = await db.scalar(select(Section).where(Section.key == SERVICES_SECTION))
    if section is None:
        section = Section(key=SERVICES_SECTION, slug=everywhere("test-services"), name=everywhere("Services"))
        db.add(section)
        await db.flush()
    category = Category(section_id=section.id, slug=everywhere("test-lawyers"), name=everywhere("Lawyers"))
    db.add(category)
    await db.flush()
    return category


async def test_rated_and_urgent_find_their_ads_and_count_them(api, db, make, login):
    category = await _services_category(db)
    good, poor, unrated, hidden_only, almost = [await login.user() for _ in range(5)]
    authors = [await login.user() for _ in range(75)]
    db.add_all(
        [
            # 5 and 3: an average of 4 is enough
            SellerReview(seller_id=good.id, author_id=authors[0].id, rating=5),
            SellerReview(seller_id=good.id, author_id=authors[1].id, rating=3),
            SellerReview(seller_id=poor.id, author_id=authors[0].id, rating=3),
            # a review the team took down does not count
            SellerReview(seller_id=hidden_only.id, author_id=authors[2].id, rating=5, is_hidden=True),
            # 71 fours and 4 threes: 3.9467, which the seller's page shows as 3.95, then "4.0"
            *(
                SellerReview(seller_id=almost.id, author_id=a.id, rating=3 if i < 4 else 4)
                for i, a in enumerate(authors)
            ),
        ]
    )
    ads = {}
    for name, owner, urgent in [
        ("good", good, False),
        ("poor", poor, True),
        ("unrated", unrated, True),
        ("hidden", hidden_only, False),
        ("almost", almost, False),
    ]:
        ad = await make.listing(owner, is_urgent=urgent)
        ad.section_id, ad.category_id = category.section_id, category.id
        ads[ad.id] = name
    await db.commit()

    async def found(query: str) -> tuple[set[str], dict[str, int]]:
        page = (await api.get(f"/v1/listings?lang=es&section={SERVICES_SECTION}&{query}")).json()
        switches = {
            g["key"]: g["values"][0]["count"] for g in page["facets"] if g["key"] in {"rated", "urgent"}
        }
        return {ads[item["id"]] for item in page["items"] if item["id"] in ads}, switches

    everything, counts = await found("")
    assert everything == {"good", "poor", "unrated", "hidden", "almost"}
    assert counts == {"rated": 2, "urgent": 2}
    assert (await found("rated=1"))[0] == {"good", "almost"}
    assert (await found("urgent=1"))[0] == {"poor", "unrated"}
    # a switch's own count ignores itself, the other one narrows it
    assert (await found("rated=1&urgent=1"))[1] == {"rated": 0, "urgent": 0}
