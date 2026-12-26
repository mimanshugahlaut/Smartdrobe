"""
/weather — Standalone weather endpoint for the mobile app.
Returns current conditions + clothing advice for given coordinates.
"""
import logging
from fastapi import APIRouter, Query
from pydantic import BaseModel
from typing import Optional
from app.services.weather_service import WeatherService

logger = logging.getLogger(__name__)
router = APIRouter()
weather_service = WeatherService()


class WeatherResponse(BaseModel):
    success: bool = True
    temp_c: float = 0
    feels_like_c: float = 0
    condition: str = ""
    description: str = ""
    humidity: int = 0
    wind_speed_ms: float = 0
    city: str = ""
    season_suggestion: str = ""
    clothing_advice: str = ""
    error: Optional[str] = None


@router.get("", response_model=WeatherResponse, summary="Get current weather + clothing advice")
async def get_weather(
    lat: float = Query(..., description="Latitude"),
    lon: float = Query(..., description="Longitude"),
):
    """
    Fetch current weather for any location and get season-aware clothing advice.
    Uses OpenWeatherMap under the hood.
    """
    try:
        data = await weather_service.get_weather(lat, lon)
        if data:
            return WeatherResponse(success=True, **data)
        return WeatherResponse(success=False, error="Weather data unavailable")
    except Exception as e:
        logger.exception(f"Weather endpoint failed: {e}")
        return WeatherResponse(success=False, error=str(e))
