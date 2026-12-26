"""
/wardrobe — Wardrobe analysis endpoints (Phase 3 — Feature 4).

Provides gap analysis for a user's wardrobe: missing categories,
colour variety, season coverage, and formality balance.
"""
import logging
import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional

from app.config import settings
from app.services.wardrobe_analysis import WardrobeAnalysisService

logger = logging.getLogger(__name__)
router = APIRouter()

analysis_service = WardrobeAnalysisService()

SUPABASE_HEADERS = {
    "apikey": settings.SUPABASE_SERVICE_ROLE_KEY or "",
    "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY or ''}",
    "Content-Type": "application/json",
}


async def _fetch_wardrobe(user_id: str) -> list:
    """Fetch active wardrobe items from Supabase."""
    if not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_ROLE_KEY:
        return []
    url = f"{settings.SUPABASE_URL}/rest/v1/wardrobe_items"
    params = {
        "user_id": f"eq.{user_id}",
        "is_archived": "eq.false",
        "select": "id,category,subcategory,colors,pattern,material,formality,season",
    }
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(url, params=params, headers=SUPABASE_HEADERS)
            resp.raise_for_status()
            return resp.json()
    except Exception as e:
        logger.error(f"Wardrobe fetch failed: {e}")
        return []


class AnalysisRequest(BaseModel):
    user_id: str


@router.post("/analysis", summary="Analyse wardrobe gaps")
async def analyse_wardrobe(body: AnalysisRequest):
    """
    Analyse a user's wardrobe for:
    - Category imbalances (too many tops, no shoes, etc.)
    - Colour variety gaps (missing neutrals, low diversity)
    - Season coverage gaps
    - Formality distribution

    Returns structured gap cards, recommendations, and a completeness score.
    """
    try:
        items = await _fetch_wardrobe(body.user_id)
        result = analysis_service.analyse_gaps(items)
        return {"success": True, **result}
    except Exception as e:
        logger.exception(f"Wardrobe analysis failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))
