from pydantic import BaseModel
from typing import List, Optional


class OutfitItem(BaseModel):
    item_id: str
    image_url: str
    category: str
    position: str  # "top", "bottom", "shoes", "accessory", "outerwear", "full_body"


class SuggestOutfitRequest(BaseModel):
    user_id: str
    item_ids: List[str]          # IDs of wardrobe items to consider
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    occasion: Optional[str] = "casual"  # casual, work, date, gym, formal


class OutfitSuggestion(BaseModel):
    items: List[OutfitItem]
    compatibility_score: float   # 0–1
    weather_suitability: float   # 0–1
    occasion_match: float        # 0–1
    overall_score: float         # weighted combination
    reasoning: str               # Human-readable explanation


class SuggestOutfitResponse(BaseModel):
    success: bool
    suggestions: List[OutfitSuggestion] = []
    weather_context: Optional[dict] = None
    error: Optional[str] = None


class ScoreOutfitRequest(BaseModel):
    item_image_urls: List[str]   # Direct URLs to item images


class ScoreOutfitResponse(BaseModel):
    success: bool
    compatibility_score: float = 0.0
    breakdown: Optional[dict] = None
    error: Optional[str] = None
