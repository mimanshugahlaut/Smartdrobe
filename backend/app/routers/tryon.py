"""
/tryon — Virtual try-on via IDM-VTON on HuggingFace Spaces.
"""
import logging
from fastapi import APIRouter, UploadFile, File, HTTPException
from pydantic import BaseModel
from typing import Optional
from app.services.tryon_service import TryOnService

logger = logging.getLogger(__name__)
router = APIRouter()

tryon_service = TryOnService()


class TryOnResponse(BaseModel):
    success: bool
    result_image_base64: Optional[str] = None
    error: Optional[str] = None


@router.post("", response_model=TryOnResponse, summary="Virtual try-on")
async def virtual_tryon(
    person_image: UploadFile = File(..., description="Full-body person photo"),
    garment_image: UploadFile = File(..., description="Garment to try on"),
):
    """
    Upload a person photo and a garment image.
    Returns the person virtually wearing the garment (via IDM-VTON).

    ⚠️  Requires HUGGINGFACE_TOKEN in .env.
    ⏱️  May take 15–30 seconds due to HuggingFace Spaces queue.
    """
    try:
        person_bytes = await person_image.read()
        garment_bytes = await garment_image.read()

        if len(person_bytes) > 20 * 1024 * 1024 or len(garment_bytes) > 20 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Image too large (max 20MB each)")

        result = await tryon_service.try_on(person_bytes, garment_bytes)
        return TryOnResponse(**result)

    except HTTPException:
        raise
    except Exception as e:
        logger.exception(f"Try-on failed: {e}")
        return TryOnResponse(success=False, error=str(e))
