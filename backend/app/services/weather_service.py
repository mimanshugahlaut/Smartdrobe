"""
Weather service — fetches current conditions from OpenWeatherMap.
Maps weather to clothing season recommendations.
"""
import logging
import httpx
from typing import Dict, Any, Optional
from app.config import settings

logger = logging.getLogger(__name__)

WEATHER_TO_SEASON = {
    "Clear":        "summer",
    "Clouds":       "spring_autumn",
    "Drizzle":      "spring_autumn",
    "Rain":         "spring_autumn",
    "Thunderstorm": "spring_autumn",
    "Snow":         "winter",
    "Mist":         "spring_autumn",
    "Fog":          "spring_autumn",
    "Haze":         "spring_autumn",
}

TEMP_TO_SEASON = {
    # °C thresholds
    (float("-inf"), 5):  "winter",
    (5, 15):             "spring_autumn",
    (15, 25):            "spring_autumn",
    (25, float("inf")): "summer",
}


def _temp_to_season(temp_c: float) -> str:
    if temp_c < 5:
        return "winter"
    elif temp_c < 15:
        return "spring_autumn"
    elif temp_c < 25:
        return "spring_autumn"
    else:
        return "summer"


class WeatherService:
    BASE_URL = "https://api.openweathermap.org/data/2.5/weather"

    async def get_weather(
        self, lat: float, lon: float
    ) -> Optional[Dict[str, Any]]:
        """Fetch current weather for coordinates."""
        if not settings.OPENWEATHER_API_KEY:
            logger.warning("No OpenWeatherMap API key — returning mock weather")
            return self._mock_weather()

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(
                    self.BASE_URL,
                    params={
                        "lat": lat,
                        "lon": lon,
                        "appid": settings.OPENWEATHER_API_KEY,
                        "units": "metric",
                    },
                )
                resp.raise_for_status()
                data = resp.json()

            temp = data["main"]["temp"]
            feels_like = data["main"]["feels_like"]
            condition = data["weather"][0]["main"]
            description = data["weather"][0]["description"]
            humidity = data["main"]["humidity"]
            wind_speed = data["wind"]["speed"]
            city = data.get("name", "")

            season_suggestion = WEATHER_TO_SEASON.get(condition, _temp_to_season(temp))

            return {
                "temp_c": round(temp, 1),
                "feels_like_c": round(feels_like, 1),
                "condition": condition,
                "description": description,
                "humidity": humidity,
                "wind_speed_ms": wind_speed,
                "city": city,
                "season_suggestion": season_suggestion,
                "clothing_advice": self._get_clothing_advice(temp, condition),
            }

        except Exception as e:
            logger.error(f"Weather fetch failed: {e}")
            return self._mock_weather()

    def _get_clothing_advice(self, temp_c: float, condition: str) -> str:
        if temp_c < 0:
            return "Very cold — wear a heavy coat, scarf, and gloves"
        elif temp_c < 10:
            return "Cold — layer up with a warm coat or jacket"
        elif temp_c < 18:
            return "Cool — a light jacket or sweater is recommended"
        elif temp_c < 25:
            return "Mild — comfortable in layers or a light top"
        elif condition == "Rain":
            return "Rainy — waterproof jacket and closed shoes recommended"
        else:
            return "Warm — light breathable fabrics, like cotton or linen"

    def _mock_weather(self) -> Dict[str, Any]:
        return {
            "temp_c": 18.0,
            "feels_like_c": 16.5,
            "condition": "Clouds",
            "description": "overcast clouds",
            "humidity": 65,
            "wind_speed_ms": 3.5,
            "city": "Your City",
            "season_suggestion": "spring_autumn",
            "clothing_advice": "Cool — a light jacket or sweater is recommended",
        }
