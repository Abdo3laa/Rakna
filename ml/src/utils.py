# =========================
# Deep Difference
# =========================
def deep_diff(old, new):
    """Compare two dictionaries and return only changed fields."""
    diffs = {}
    for key in new:
        if key not in old:
            diffs[key] = new[key]
        elif isinstance(new[key], dict) and isinstance(old[key], dict):
            nested = deep_diff(old[key], new[key])
            if nested:
                diffs[key] = nested
        elif new[key] != old[key]:
            diffs[key] = new[key]
    # detect deleted keys
    for key in old:
        if key not in new:
            diffs[key] = None
    return diffs


# =========================
# Plate Normalizer
# =========================
# Canonical plate format: "ر و ص ١٢٣"
#   - Arabic letters separated by single spaces, right-to-left order (as on plate)
#   - Arabic-Indic digits (٠-٩), no spaces between digits
#   - One space separating the letter group from the digit group
#   - Letters come first in the string, digits follow

_WESTERN_TO_ARABIC_DIGIT = str.maketrans("0123456789", "٠١٢٣٤٥٦٧٨٩")

_ARABIC_DIGIT_RANGE = set("٠١٢٣٤٥٦٧٨٩")

_VALID_ARABIC_LETTERS = set("أبتثجحخدذرزسشصضطظعغفقكلمنهوي")


def _is_arabic_digit(ch: str) -> bool:
    return ch in _ARABIC_DIGIT_RANGE


def _is_arabic_letter(ch: str) -> bool:
    return ch in _VALID_ARABIC_LETTERS


def normalize_plate(raw: str):
    """
    Normalize a raw plate string into canonical form.

    Accepts:
      - Arabic or Western digits  →  converted to Arabic-Indic
      - Arabic letters in any order with any spacing
      - Mixed formats from the YOLO model output

    Returns:
      Canonical string e.g. "ر و ص ١٢٣"
      or None if the result contains no letters or no digits.
    """
    if not raw:
        return None

    # 1. Convert Western digits to Arabic-Indic
    text = raw.translate(_WESTERN_TO_ARABIC_DIGIT)

    # 2. Extract letters and digits, ignoring everything else
    letters = []
    digits = []

    for ch in text:
        if _is_arabic_letter(ch):
            letters.append(ch)
        elif _is_arabic_digit(ch):
            digits.append(ch)

    if not letters or not digits:
        return None

    # 3. Assemble canonical form
    letter_part = " ".join(letters)  # e.g. "ر و ص"
    digit_part  = "".join(digits)    # e.g. "١٢٣"

    return f"{letter_part} {digit_part}"
