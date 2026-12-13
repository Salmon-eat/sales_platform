"""The six directions a firm can use Citobazar for, and what it may want in each (master spec 1.2, 6.1).

A firm ticks the directions when it writes its page; the manager reads them while checking the firm and
offers the matching tools. Choosing a direction verifies nothing, buys nothing and opens no private
data. The web form has the same list in lib/pro-directions.ts."""

PUBLISH = "publish"  # post ads or vacancies
CATALOGUE = "catalogue"  # keep a catalogue and its stock (parts, vehicles)
ENQUIRIES = "enquiries"  # receive requests from clients
CANDIDATES = "candidates"  # look for candidates
RECRUITMENT = "recruitment"  # ask the team to recruit for it
PROMOTE = "promote"  # promote its ads

# direction -> the needs it offers, in the order the form shows them
DIRECTIONS: dict[str, tuple[str, ...]] = {
    "drivers": (PUBLISH, CANDIDATES, RECRUITMENT, PROMOTE),
    "jobs": (PUBLISH, CANDIDATES, RECRUITMENT, PROMOTE),
    "realestate": (PUBLISH, ENQUIRIES, PROMOTE),
    "motor": (PUBLISH, CATALOGUE, ENQUIRIES, PROMOTE),
    "legal": (PUBLISH, ENQUIRIES, PROMOTE),
    "services": (PUBLISH, ENQUIRIES, PROMOTE),
}


def clean_directions(chosen: dict[str, list[str]]) -> dict[str, list[str]]:
    """The directions in their own order, each with its known needs in theirs; raises ValueError for a
    direction or a need that does not exist there."""
    if unknown := sorted(set(chosen) - set(DIRECTIONS)):
        raise ValueError(f"unknown directions {unknown}")
    out: dict[str, list[str]] = {}
    for direction, needs in DIRECTIONS.items():
        if direction not in chosen:
            continue
        if foreign := sorted(set(chosen[direction]) - set(needs)):
            raise ValueError(f"{direction}: unknown needs {foreign}")
        out[direction] = [need for need in needs if need in chosen[direction]]
    return out
