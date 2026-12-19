"""File storage helper.

Uses Cloudinary when CLOUDINARY_CLOUD_NAME / API_KEY / API_SECRET are set;
otherwise returns None and the caller keeps only extracted text (fine for
local dev). Teammates can swap in the shared storage helper later — the
interface is a single async function.
"""

from __future__ import annotations

import asyncio
import logging
import os
import uuid

logger = logging.getLogger(__name__)


def cloudinary_configured() -> bool:
    return bool(
        os.environ.get("CLOUDINARY_CLOUD_NAME")
        and os.environ.get("CLOUDINARY_API_KEY")
        and os.environ.get("CLOUDINARY_API_SECRET")
    )


async def upload_bytes(
    data: bytes, filename: str, folder: str = "simulearn/materials"
) -> str | None:
    """Return a public URL, or None when Cloudinary isn't configured."""
    if not cloudinary_configured():
        return None

    def _upload() -> str:
        import cloudinary.uploader  # optional dep, imported lazily

        result = cloudinary.uploader.upload(
            data,
            folder=folder,
            public_id=uuid.uuid4().hex,
            resource_type="auto",
            tags=["material"],
            context={"original_filename": filename},
        )
        return result["secure_url"]

    try:
        return await asyncio.to_thread(_upload)
    except Exception as exc:  # noqa: BLE001
        logger.warning("cloudinary upload failed: %s", exc)
        return None
