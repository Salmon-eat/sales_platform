"""The candidate's CV attached to an application.

The file comes in the same request as the application, so an application that needs a CV is never
saved without one. Only PDF, Word and images, up to 5 MB, recognised by their content, not by the name.
Only staff download it, always as a download (never opened inline).
"""

import re
import unicodedata
from dataclasses import dataclass

from fastapi import HTTPException, status
from sqlalchemy import delete, exists, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ApplicationFile, Listing

MAX_BYTES = 5 * 1024 * 1024

# content signature -> (type, extension); DOCX is a ZIP, old DOC an OLE file
SIGNATURES: tuple[tuple[bytes, str, str], ...] = (
    (b"%PDF-", "application/pdf", "pdf"),
    (b"PK\x03\x04", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"),
    (b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1", "application/msword", "doc"),
    (b"\xff\xd8\xff", "image/jpeg", "jpg"),
    (b"\x89PNG\r\n\x1a\n", "image/png", "png"),
)


@dataclass(frozen=True)
class CvFile:
    """A file checked to be a CV: its safe name, its real type and the bytes."""

    filename: str
    content_type: str
    data: bytes


def require_if_asked(listing: Listing | None, has_file: bool) -> None:
    """The one rule for every way to apply: a vacancy that asks for a CV takes no application without it."""
    if listing is not None and listing.cv_required and not has_file:
        raise HTTPException(status.HTTP_409_CONFLICT, "cv_file_required")


def check(data: bytes, filename: str | None) -> CvFile:
    if not data:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "empty_file")
    if len(data) > MAX_BYTES:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "file_too_large")
    content_type, ext = detect(data)
    return CvFile(filename=safe_name(filename, ext), content_type=content_type, data=data)


async def has_file(session: AsyncSession, application_id: int) -> bool:
    return bool(
        await session.scalar(select(exists().where(ApplicationFile.application_id == application_id)))
    )


async def attach(session: AsyncSession, application_id: int, file: CvFile) -> None:
    """One CV per application: a new one replaces the old. The caller commits, with the application."""
    await session.execute(delete(ApplicationFile).where(ApplicationFile.application_id == application_id))
    session.add(
        ApplicationFile(
            application_id=application_id,
            filename=file.filename,
            content_type=file.content_type,
            size=len(file.data),
            data=file.data,
        )
    )


def detect(data: bytes) -> tuple[str, str]:
    for magic, content_type, ext in SIGNATURES:
        if data.startswith(magic):
            if ext == "docx" and b"word/" not in data[:4096] and b"[Content_Types].xml" not in data[:4096]:
                break  # some other ZIP
            return content_type, ext
    raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "unsupported_file")


def safe_name(raw: str | None, ext: str) -> str:
    """A name safe for a download header: letters, digits, spaces, dots and dashes; our extension."""
    name = unicodedata.normalize("NFC", raw or "").rsplit(".", 1)[0]
    name = re.sub(r"[^\w\s.-]", "", name, flags=re.UNICODE).strip(" .-")[:80] or "cv"
    return f"{name}.{ext}"
