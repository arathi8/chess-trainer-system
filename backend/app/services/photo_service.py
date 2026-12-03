from typing import Optional

# The client shrinks photos to a few tens of KB; this only bounds what the server accepts.
MAX_PHOTO_BYTES = 1_000_000


def detect_image_type(data: bytes) -> Optional[str]:
    """The MIME type of a JPEG, PNG or WebP, judged by its bytes, or None for anything else.

    SVG is deliberately not accepted: it can carry scripts.
    """
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None
