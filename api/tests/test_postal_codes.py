import zipfile
from pathlib import Path

from httpx import ASGITransport, AsyncClient

from app.importers.postal_codes import (
    Municipalities,
    PostalReport,
    PostalRow,
    match_postal_rows,
    read_postal_rows,
)
from app.main import app

MADRID, ALMERIA, VERA, ROQUETAS, TREMP, AREN = 1, 2, 3, 4, 5, 6

TOWNS = Municipalities(
    by_ine={
        "28079": MADRID,
        "04013": ALMERIA,
        "04100": VERA,
        "04079": ROQUETAS,
        "25234": TREMP,
        "22035": AREN,
    },
    by_name={
        ("04", "almeria"): {ALMERIA},
        ("04", "las marinas"): {ROQUETAS},  # a hamlet name that two towns of the province share
        ("04", "puerto rey"): {VERA},
        ("04", "el alquian"): {ALMERIA, ROQUETAS},  # ambiguous name: never guessed
    },
)


def _match(rows: list[PostalRow]) -> tuple[dict[str, set[int]], PostalReport]:
    report = PostalReport()
    return match_postal_rows(rows, TOWNS, report), report


def test_read_keeps_the_leading_zero_and_skips_broken_rows(tmp_path: Path) -> None:
    lines = [
        "ES\t28001\tMadrid\tMadrid\tMD\tMadrid\tM\tMadrid\t28079\t40.4\t-3.7\t4",
        "ES\t04070\tAlmeria\tAndalucia\tAN\tAlmeria\tAL\t\t\t36.8\t-2.4\t4",
        "ES\t4001\tTooShort\tx\tx\tx\tx\tx\t04013\t0\t0\t1",
        "ES\t08001",
    ]
    path = tmp_path / "ES_postal.zip"
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("ES.txt", "\n".join(lines) + "\n")

    assert read_postal_rows(path) == [
        PostalRow("28001", "Madrid", "28079"),
        PostalRow("04070", "Almeria", ""),
    ]


def test_the_ine_code_decides() -> None:
    result, report = _match([PostalRow("28001", "Madrid", "28079")])
    assert result == {"28001": {MADRID}}
    assert report.matched_by_name == [] and report.unmatched == []


def test_a_po_box_without_ine_code_is_found_by_name_in_its_province() -> None:
    result, report = _match([PostalRow("04070", "Almeria", "")])
    assert result == {"04070": {ALMERIA}}
    assert report.matched_by_name == ["04070 Almeria"]


def test_a_name_from_another_province_does_not_match() -> None:
    result, report = _match([PostalRow("28070", "Almeria", "")])
    assert result == {}
    assert report.unmatched == ["28070 Almeria"]


def test_an_ambiguous_name_is_skipped_not_guessed() -> None:
    result, report = _match([PostalRow("04130", "El Alquian", "")])
    assert result == {}
    assert report.unmatched == ["04130 El Alquian"]


def test_names_do_not_add_towns_to_a_code_known_by_ine() -> None:
    result, _ = _match([PostalRow("04620", "Vera", "04100"), PostalRow("04620", "Las Marinas", "")])
    assert result == {"04620": {VERA}}


def test_conflicting_names_are_settled_by_the_neighbouring_codes() -> None:
    rows = [
        PostalRow("04620", "Vera", "04100"),
        PostalRow("04621", "Las Marinas", ""),  # Roquetas has a Las Marinas too, but far from 0462x
        PostalRow("04621", "Puerto Rey", ""),
    ]
    result, report = _match(rows)
    assert result["04621"] == {VERA}
    assert report.shared == []


def test_a_code_shared_by_two_towns_keeps_both() -> None:
    result, report = _match([PostalRow("22583", "Arén", "22035"), PostalRow("22583", "Tremp", "25234")])
    assert result == {"22583": {AREN, TREMP}}
    assert report.shared == ["22583"]


async def test_a_code_must_be_five_digits() -> None:
    """The format is checked before any database access."""
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        for code in ("2800", "280011", "28 01", "abcde"):
            response = await client.get(f"/v1/locations/postal/{code}")
            assert response.status_code in (404, 422), (code, response.status_code)
