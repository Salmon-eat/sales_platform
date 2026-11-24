import re
import unicodedata

# Cyrillic letters that look like Latin ones: people type "се" meaning "CE".
_HOMOGLYPHS = str.maketrans("асеорхкмтвні", "aceopxkmtbhi")
_WORD = re.compile(r"\w+", re.UNICODE)


def normalize(text: str) -> str:
    """Lowercase, Latin accents stripped (á -> a), single spaces.

    Marks are stripped only from Latin letters. In Spanish "sofá" and "sofa" are the same word, but in
    Ukrainian "й"/"и" and "ї"/"і" are separate letters, and an ad with "водій" (driver) is indexed with
    the "й". Don't strip them: queries would stop matching the index, and only fuzzy matching would find
    such ads.

    "ё" is the exception: Russian often writes it as "е", so both become "е".
    """
    text = text.lower().replace("ё", "е")
    out: list[str] = []
    for ch in unicodedata.normalize("NFKD", text):
        if unicodedata.combining(ch) and out and out[-1].isascii():
            continue  # "á" -> "a"
        out.append(ch)
    return " ".join(_WORD.findall(unicodedata.normalize("NFC", "".join(out))))


def tokens(text: str, limit: int = 8) -> list[str]:
    return normalize(text).split()[:limit]


# words that don't narrow the search: every ad in Jobs is "work", every page is a "job offer".
# One list per site language.
STOPWORDS = {
    "в", "у", "на", "з", "із", "по", "робота", "роботу", "вакансія", "вакансії", "вакансия", "вакансии",
    "работа", "работу", "во", "trabajo", "empleo", "oferta", "ofertas", "de", "en", "el", "la",
    "job", "jobs", "work", "in", "at", "spain", "espana", "іспанія", "іспанії", "испания", "испании",
    "emprego", "trabalho", "vaga", "vagas", "em", "na", "no", "do", "da", "espanha",
    "emploi", "travail", "offre", "offres", "a", "au", "du", "le", "les", "espagne",
    "arbeit", "stelle", "stellen", "im", "spanien",
}  # fmt: skip


def meaningful(text: str) -> list[str]:
    """Query words with stopwords removed. "робота водієм" ("driver job") should match drivers, not every
    ad containing "робота" (job). If the query is only stopwords, keep them."""
    words = tokens(text)
    kept = [w for w in words if w not in STOPWORDS]
    return kept or words


def latin_lookalike(token: str) -> str | None:
    """'се' -> 'ce' for short all-homoglyph Cyrillic tokens (licence categories, codes)."""
    if len(token) <= 3 and token and all(ch in "асеорхкмтвні" for ch in token):
        return token.translate(_HOMOGLYPHS)
    return None


_TO_CYRILLIC = str.maketrans("aceopxkmtbhi", "асеорхкмтвні")


def one_alphabet(token: str) -> str | None:
    """"дiван" (sofa) with a Latin "i" in the middle: one word typed on two keyboard layouts.

    Users switch between Spanish and Ukrainian keyboards, and look-alike letters get mixed. Only a
    word that contains both alphabets is changed: "bmw" and "диван" are left as they are.
    """
    has_cyrillic = any("Ѐ" <= ch <= "ӿ" for ch in token)
    has_latin = any("a" <= ch <= "z" for ch in token)
    if not (has_cyrillic and has_latin):
        return None
    together = token.translate(_TO_CYRILLIC)
    return together if together != token else None


# prefix length that stays the same across endings: "Валенсія" and "Валенсії" (locative) share four
STEM = 4


def close_enough(typed: str, known: str) -> bool:
    """Is this the same word in a different case ending, or a small typo?

    People write "у Валенсії" ("in Valencia", locative case), not "Валенсія", and "в Малазі", not
    "Малага"; Ukrainian and Spanish endings change the end of a word and keep the beginning. So: the
    same first letters, a similar length, and at most one or two letters different overall.
    """
    if typed == known:
        return True
    if len(typed) < 5 or len(known) < 5 or typed[:STEM] != known[:STEM]:
        return False
    if abs(len(typed) - len(known)) > 2:
        return False
    # "малазі" / "малага" differ by two letters and are six long, so six already allows two
    allowed = 1 if min(len(typed), len(known)) < 6 else 2
    return _distance(typed, known, allowed) <= allowed


def close_by_edits(typed: str, known: str) -> bool:
    """One typo allowed in a short word, two in a long one (the usual fuzzy-search limit).

    Trigram similarity alone misses the most common typo: "leptop" and "laptop" share only 0.40 of
    their trigrams, below any safe threshold, yet they are one edit apart. Edit distance catches it
    without loosening the trigram threshold.
    """
    allowed = 1 if len(typed) < 8 else 2
    if abs(len(typed) - len(known)) > allowed:
        return False
    return _distance(typed, known, allowed) <= allowed


def _distance(a: str, b: str, limit: int) -> int:
    """Levenshtein, stopped as soon as it is clearly over the limit."""
    previous = list(range(len(b) + 1))
    for i, ch_a in enumerate(a, start=1):
        current = [i]
        for j, ch_b in enumerate(b, start=1):
            current.append(
                min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (ch_a != ch_b))
            )
        if min(current) > limit:
            return limit + 1
        previous = current
    return previous[-1]
