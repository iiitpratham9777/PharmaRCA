import io
import re
from email import message_from_string

from pypdf import PdfReader

from . import config


class IngestError(Exception):
    pass


def from_pdf(data: bytes) -> tuple[str, list[str]]:
    warnings = []
    try:
        reader = PdfReader(io.BytesIO(data))
        text = "\n".join((p.extract_text() or "") for p in reader.pages).strip()
    except Exception as e:
        raise IngestError(f"Could not read this PDF ({e}). Check that the file is not corrupted or password-protected.")
    if len(text) < 20:  # likely scanned
        text = _ocr(data)
        if len(text) < 20:
            raise IngestError("No readable text found. This looks like a scanned PDF; install pytesseract + pdf2image "
                              "for OCR, or paste the text instead.")
        warnings.append("Text was recovered with OCR. Check it for recognition errors.")
    return text, warnings


def _ocr(data: bytes) -> str:
    try:
        import pytesseract
        from pdf2image import convert_from_bytes

        return "\n".join(pytesseract.image_to_string(img) for img in convert_from_bytes(data)).strip()
    except Exception:
        return ""


def from_email(raw: str) -> str:
    """Keep Subject/Date/body of a pasted email; drop quoted replies and signatures."""
    if not re.search(r"^(subject|from|to|date):", raw, re.I | re.M):
        return raw.strip()
    msg = message_from_string(raw)
    body = msg.get_payload() if isinstance(msg.get_payload(), str) else raw
    body = re.split(r"\n-- ?\n|\nOn .+ wrote:", body)[0]
    head = [f"{k}: {msg[k]}" for k in ("Subject", "Date", "From") if msg[k]]
    return ("\n".join(head) + "\n\n" + body.strip()).strip()


def clamp(text: str) -> tuple[str, list[str]]:
    if len(text) > config.MAX_INPUT_CHARS:
        return text[: config.MAX_INPUT_CHARS], [f"Input truncated to {config.MAX_INPUT_CHARS} characters."]
    return text, []
