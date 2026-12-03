"""The languages the coach answers in.

The prompts are written once, in English, and each one says which language to answer in: the language of
the request (its Accept-Language header), so nothing is remembered between requests.
"""

# Language code → its name in the instruction.
LANGUAGES = {"pt": "Brazilian Portuguese", "en": "English"}
DEFAULT_LANGUAGE = "pt"


def answer_language(language: str = DEFAULT_LANGUAGE) -> str:
    """The instruction on the language of the answer, for `language` (the default one when it is not offered)."""
    name = LANGUAGES.get(language, LANGUAGES[DEFAULT_LANGUAGE])
    return (
        f"Language: write your whole answer in {name}. Keep every move exactly as the data writes it, in "
        "PGN notation with English piece letters, whatever the language of the answer."
    )
