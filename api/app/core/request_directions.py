"""The directions of requests to the Citobazar team and what each one's form asks (the client's spec of
2026-12-18): one place for the API, which checks a request, and for the site, which draws the form from
GET /v1/request-directions. Words are the site's (messages specialists.*), keyed by these codes.

Every form also asks who and how to reach them (name, phone, email, messenger), the province and a
comment, and the consent; `company` says whether it asks for a company too. The staff direction keeps its
own form (POST /v1/employer-requests, the PRO page): its fields are columns the team sorts by.
"""

from dataclasses import dataclass, field
from datetime import date
from typing import Any, Literal

FieldType = Literal["text", "number", "choice", "date", "url"]


@dataclass(frozen=True)
class FormField:
    key: str
    type: FieldType
    required: bool = False
    # a choice's values, in the order the form offers them
    options: tuple[str, ...] = ()
    # a number's bounds; a text's or a link's longest length
    min: int = 0
    max: int = 200


@dataclass(frozen=True)
class Direction:
    key: str
    # the site's page whose right column carries the block (a section, or a category page of its own look)
    page: str
    company: Literal["required", "optional", "none"]
    fields: tuple[FormField, ...] = field(default_factory=tuple)
    # the first field's values the block's extra buttons open the form with (real estate: viewing, valuation)
    shortcuts: tuple[str, ...] = ()


# a vehicle's year: from the oldest a buyer might look for to next year's models
FIRST_YEAR, LAST_YEAR = 1950, date.today().year + 1
BUDGET = FormField("budget", "number", min=0, max=10_000_000)

DIRECTIONS: tuple[Direction, ...] = (
    Direction(
        "drivers",
        page="conductores",
        company="required",
        fields=(
            FormField("licence", "choice", required=True, options=("c", "ce", "c1", "d", "de", "b", "other")),
            FormField("speciality", "text", max=120),
            FormField("headcount", "number", required=True, min=1, max=500),
            FormField("route", "choice", options=("local", "regional", "national", "international")),
            FormField("conditions", "text", max=500),
            FormField("start_on", "date"),
        ),
    ),
    Direction("staff", page="empleo", company="required"),
    Direction(
        "realty",
        page="inmobiliaria",
        company="none",
        fields=(
            FormField(
                "need",
                "choice",
                required=True,
                options=("buy", "sell", "rent", "let", "viewing", "valuation", "advice"),
            ),
            FormField("property", "choice", options=("flat", "house", "room", "commercial", "land", "other")),
            BUDGET,
            FormField("rooms", "number", min=0, max=20),
            FormField("link", "url", max=500),
        ),
        shortcuts=("viewing", "valuation", "advice"),
    ),
    Direction(
        "motor",
        page="motor",
        company="optional",
        fields=(
            FormField(
                "need",
                "choice",
                required=True,
                options=("car", "van", "truck", "moto", "trailer", "agri", "industrial", "parts"),
            ),
            FormField("brand", "text", max=60),
            FormField("model", "text", max=60),
            BUDGET,
            FormField("year_from", "number", min=FIRST_YEAR, max=LAST_YEAR),
            FormField("year_to", "number", min=FIRST_YEAR, max=LAST_YEAR),
            FormField("oem", "text", max=60),
        ),
    ),
    Direction(
        "legal",
        page="asesoria",
        company="none",
        fields=(
            FormField(
                "need",
                "choice",
                required=True,
                options=("nie_tie", "residence", "nationality", "autonomo", "taxes", "documents", "other"),
            ),
            FormField("consult_lang", "choice", options=("es", "en", "uk", "ru", "fr", "pt", "other")),
            FormField("mode", "choice", options=("online", "in_person")),
            FormField("call_time", "text", max=120),
        ),
    ),
    Direction(
        "services",
        page="servicios-sec",
        company="none",
        fields=(
            FormField(
                "need",
                "choice",
                required=True,
                options=("building", "cleaning", "moving", "translation", "home", "other"),
            ),
            FormField("wanted_on", "date"),
            BUDGET,
        ),
    ),
)

DIRECTION_KEYS: tuple[str, ...] = tuple(d.key for d in DIRECTIONS)
BY_KEY: dict[str, Direction] = {d.key: d for d in DIRECTIONS}
# the directions whose form is the generic one of this module (POST /v1/service-requests)
FORM_DIRECTIONS: tuple[str, ...] = tuple(d.key for d in DIRECTIONS if d.fields)


class AnswerError(ValueError):
    """An answer the form would not have sent: the field's key is the message."""


def _one(spec: FormField, value: Any) -> Any:
    if spec.type == "number":
        # a bool is an int to Python, not a number a form sends
        if isinstance(value, bool) or not isinstance(value, int) or not spec.min <= value <= spec.max:
            raise AnswerError(spec.key)
        return value
    if not isinstance(value, str):
        raise AnswerError(spec.key)
    value = value.strip()
    if spec.type == "choice":
        if value not in spec.options:
            raise AnswerError(spec.key)
    elif spec.type == "date":
        try:
            date.fromisoformat(value)
        except ValueError as error:
            raise AnswerError(spec.key) from error
    elif spec.type == "url":
        if (
            not value.startswith(("https://", "http://"))
            or len(value) > spec.max
            or any(c.isspace() for c in value)
        ):
            raise AnswerError(spec.key)
    elif len(value) > spec.max:
        raise AnswerError(spec.key)
    return value


def clean_answers(direction: Direction, answers: dict[str, Any]) -> dict[str, Any]:
    """The answers kept: only the direction's own fields, each of its type; empty ones are left out.
    A required field missing, an unknown key or a value of the wrong kind raises AnswerError."""
    specs = {f.key: f for f in direction.fields}
    unknown = set(answers) - set(specs)
    if unknown:
        raise AnswerError(sorted(unknown)[0])
    kept: dict[str, Any] = {}
    for spec in direction.fields:
        value = answers.get(spec.key)
        if value is not None and value != "":
            value = _one(spec, value)
        if value is None or value == "":
            if spec.required:
                raise AnswerError(spec.key)
            continue
        kept[spec.key] = value
    if "year_from" in kept and "year_to" in kept and kept["year_from"] > kept["year_to"]:
        raise AnswerError("year_to")
    return kept


def describe(direction: Direction) -> dict[str, Any]:
    """The form as the site draws it."""
    return {
        "key": direction.key,
        "page": direction.page,
        "company": direction.company,
        "shortcuts": list(direction.shortcuts),
        "fields": [
            {
                "key": f.key,
                "type": f.type,
                "required": f.required,
                "options": list(f.options),
                "min": f.min if f.type == "number" else None,
                "max": f.max,
            }
            for f in direction.fields
        ],
    }
