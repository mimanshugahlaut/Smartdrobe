"""
/trends — Fashion trend data via PyTrends (Google Trends).
"""
import logging
from fastapi import APIRouter, Query
from pydantic import BaseModel
from typing import List, Optional
from app.services.trend_service import TrendService, FASHION_KEYWORDS

logger = logging.getLogger(__name__)
router = APIRouter()

trend_service = TrendService()


class TrendItem(BaseModel):
    keyword: str
    avg_score: float
    trend: str       # "rising", "stable", "falling"
    weekly_scores: List[float]


class TrendsResponse(BaseModel):
    success: bool
    category: str
    region: str
    trends: List[TrendItem] = []
    error: Optional[str] = None


@router.get("", response_model=TrendsResponse, summary="Get fashion trends")
async def get_trends(
    category: str = Query(
        default="styles",
        description=f"Trend category. Options: {', '.join(FASHION_KEYWORDS.keys())}",
    ),
    region: str = Query(default="US", description="ISO country code (e.g. US, GB, IN)"),
):
    """
    Get trending fashion keywords for a given category and region.
    Data sourced from Google Trends via PyTrends (cached 6 hours).
    """
    try:
        if category not in FASHION_KEYWORDS:
            category = "styles"

        result = trend_service.get_trends(category=category, region=region)
        trends = [TrendItem(**t) for t in result.get("trends", [])]

        return TrendsResponse(
            success=True,
            category=result["category"],
            region=result["region"],
            trends=trends,
        )

    except Exception as e:
        logger.exception(f"Trends fetch failed: {e}")
        return TrendsResponse(success=False, category=category, region=region, error=str(e))


@router.get("/categories", summary="List available trend categories")
async def list_categories():
    return {"categories": list(FASHION_KEYWORDS.keys())}
