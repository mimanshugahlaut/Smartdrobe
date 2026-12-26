"""
/outfits — Outfit suggestion and scoring endpoints.
Now with Supabase wardrobe fetching for real suggestions.
"""
import asyncio
import logging
import httpx
from fastapi import APIRouter, Request, HTTPException
from app.config import settings
from app.models.outfit import SuggestOutfitRequest, SuggestOutfitResponse, ScoreOutfitRequest, ScoreOutfitResponse
from app.services.outfit_suggester import OutfitSuggesterService
from app.services.weather_service import WeatherService

logger = logging.getLogger(__name__)
router = APIRouter()

weather_service = WeatherService()

SUPABASE_HEADERS = {
    "apikey": settings.SUPABASE_SERVICE_ROLE_KEY or "",
    "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY or ''}",
    "Content-Type": "application/json",
}


async def fetch_wardrobe_items(user_id: str) -> list:
    """Fetch wardrobe items from Supabase for a user."""
    if not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_ROLE_KEY:
        logger.warning("Supabase credentials not configured — using empty wardrobe")
        return []

    url = f"{settings.SUPABASE_URL}/rest/v1/wardrobe_items"
    params = {
        "user_id": f"eq.{user_id}",
        "is_archived": "eq.false",
        "select": "id,category,subcategory,colors,pattern,material,formality,season,image_url,clean_image_url",
    }
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(url, params=params, headers=SUPABASE_HEADERS)
            resp.raise_for_status()
            return resp.json()
    except Exception as e:
        logger.error(f"Supabase wardrobe fetch failed: {e}")
        return []


async def fetch_user_preferences(user_id: str) -> dict:
    """Fetch user style preferences from Supabase."""
    if not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_ROLE_KEY:
        return {}
    url = f"{settings.SUPABASE_URL}/rest/v1/user_preferences"
    params = {
        "user_id": f"eq.{user_id}",
        "select": "preferred_styles,avoided_styles,preferred_colors,avoided_colors,preferred_fit,body_type",
        "limit": "1",
    }
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(url, params=params, headers=SUPABASE_HEADERS)
            resp.raise_for_status()
            results = resp.json()
            return results[0] if results else {}
    except Exception as e:
        logger.warning(f"Preferences fetch failed: {e}")
        return {}


@router.post("/suggest", response_model=SuggestOutfitResponse, summary="Get outfit suggestions")
async def suggest_outfit(request: Request, body: SuggestOutfitRequest):
    """
    Generate outfit suggestions from your wardrobe, filtered by:
    - Current weather (via lat/lon → OpenWeatherMap)
    - Occasion (casual, work, date, gym, formal)
    - Compatibility score (ML model or rule-based)

    Pass your user_id to fetch your wardrobe from Supabase.
    """
    try:
        # Fetch weather if coordinates provided
        weather = None
        if body.latitude and body.longitude:
            weather = await weather_service.get_weather(body.latitude, body.longitude)

        # Fetch user's wardrobe and preferences from Supabase (in parallel)
        wardrobe, user_preferences = await asyncio.gather(
            fetch_wardrobe_items(body.user_id),
            fetch_user_preferences(body.user_id),
        )
        if not wardrobe:
            return SuggestOutfitResponse(
                success=True,
                suggestions=[],
                weather_context=weather,
                error="No wardrobe items found — add items first",
            )

        # Generate suggestions
        suggester = OutfitSuggesterService(compatibility_scorer=request.app.state.scorer)
        suggestions = suggester.suggest(
            wardrobe_items=wardrobe,
            weather=weather,
            occasion=body.occasion or "casual",
            top_k=3,
            user_preferences=user_preferences or None,
        )

        return SuggestOutfitResponse(
            success=True,
            suggestions=suggestions,
            weather_context=weather,
        )

    except Exception as e:
        logger.exception(f"Outfit suggestion failed: {e}")
        return SuggestOutfitResponse(success=False, error=str(e))


@router.post("/score", response_model=ScoreOutfitResponse, summary="Score outfit compatibility")
async def score_outfit(request: Request, body: ScoreOutfitRequest):
    """
    Score the compatibility of a set of clothing items.
    Provide image URLs of 2–5 items from your wardrobe.
    Returns a compatibility score 0.0–1.0.
    """
    try:
        if len(body.item_image_urls) < 2:
            raise HTTPException(status_code=400, detail="Provide at least 2 item image URLs to score")
        if len(body.item_image_urls) > 5:
            raise HTTPException(status_code=400, detail="Maximum 5 items per outfit score")

        # Download item images
        image_bytes_list = []
        async with httpx.AsyncClient(timeout=15.0) as client:
            for url in body.item_image_urls:
                resp = await client.get(url)
                resp.raise_for_status()
                image_bytes_list.append(resp.content)

        scorer = request.app.state.scorer
        result = scorer.score(image_bytes_list)

        return ScoreOutfitResponse(
            success=True,
            compatibility_score=result["compatibility_score"],
            breakdown=result.get("breakdown"),
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.exception(f"Outfit scoring failed: {e}")
        return ScoreOutfitResponse(success=False, error=str(e))
