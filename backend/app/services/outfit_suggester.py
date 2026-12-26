"""
Outfit suggester — combines weather, compatibility, and wardrobe filtering
to generate ranked outfit recommendations.
"""
import logging
from typing import List, Dict, Any, Optional
from itertools import combinations

logger = logging.getLogger(__name__)

OCCASION_FORMALITY = {
    "gym":    (1, 1),
    "casual": (1, 3),
    "work":   (3, 4),
    "date":   (3, 5),
    "formal": (4, 5),
}

SEASON_COMPAT = {
    "summer":       ["summer", "all_season"],
    "winter":       ["winter", "all_season"],
    "spring_autumn": ["spring_autumn", "all_season"],
    "all_season":   ["summer", "winter", "spring_autumn", "all_season"],
}

TOP_CATEGORIES = {"shirt", "t-shirt", "sweater", "jacket", "coat", "blazer", "hoodie", "blouse", "vest", "cardigan"}
BOTTOM_CATEGORIES = {"trousers", "jeans", "skirt", "shorts", "leggings", "chinos"}
SHOE_CATEGORIES = {"shoe", "boot", "sneaker", "sandal", "loafer"}
OUTER_CATEGORIES = {"jacket", "coat", "blazer", "vest"}


class OutfitSuggesterService:
    def __init__(self, compatibility_scorer=None):
        self.scorer = compatibility_scorer

    def suggest(
        self,
        wardrobe_items: List[Dict[str, Any]],
        weather: Optional[Dict[str, Any]] = None,
        occasion: str = "casual",
        top_k: int = 3,
        user_preferences: Optional[Dict[str, Any]] = None,
    ) -> List[Dict[str, Any]]:
        """
        Generate top_k outfit suggestions from wardrobe items.

        wardrobe_items: list of item dicts with keys:
          id, category, colors (list of {name}), pattern, formality, season, image_url

        user_preferences (optional): dict with keys:
          preferred_styles, avoided_styles, preferred_colors, avoided_colors

        Returns list of outfit dicts with items + scores.
        """
        if not wardrobe_items:
            return []

        season_filter = weather.get("season_suggestion", "all_season") if weather else "all_season"
        formality_min, formality_max = OCCASION_FORMALITY.get(occasion, (1, 5))
        allowed_seasons = SEASON_COMPAT.get(season_filter, ["all_season"])

        # Filter items by season and formality
        tops = self._filter(wardrobe_items, TOP_CATEGORIES, allowed_seasons, formality_min, formality_max)
        bottoms = self._filter(wardrobe_items, BOTTOM_CATEGORIES, allowed_seasons, formality_min, formality_max)
        shoes = self._filter(wardrobe_items, SHOE_CATEGORIES, allowed_seasons, formality_min, formality_max)

        # Cold start: if no filtered results, fall back to all items
        if not tops:
            tops = [i for i in wardrobe_items if i.get("category", "").lower() in TOP_CATEGORIES]
        if not bottoms:
            bottoms = [i for i in wardrobe_items if i.get("category", "").lower() in BOTTOM_CATEGORIES]

        # Generate candidate outfits (top + bottom combos, optionally shoes)
        suggestions = []
        for top in tops[:5]:
            for bottom in bottoms[:5]:
                outfit_items = [top, bottom]
                if shoes:
                    outfit_items.append(shoes[0])

                score_result = self._score_outfit(outfit_items)
                weather_score = self._weather_score(outfit_items, season_filter)
                occasion_score = self._occasion_score(outfit_items, formality_min, formality_max)
                pref_score = self._preference_score(outfit_items, user_preferences)

                # Weighted formula: 45% compat, 25% weather, 15% occasion, 15% preference
                overall = round(
                    0.45 * score_result
                    + 0.25 * weather_score
                    + 0.15 * occasion_score
                    + 0.15 * pref_score,
                    3,
                )

                suggestions.append({
                    "items": [self._item_to_outfit_item(i) for i in outfit_items],
                    "compatibility_score": round(score_result, 3),
                    "weather_suitability": round(weather_score, 3),
                    "occasion_match": round(occasion_score, 3),
                    "overall_score": overall,
                    "reasoning": self._generate_reasoning(outfit_items, weather, occasion, overall),
                })

        # Sort by overall score, return top_k
        suggestions.sort(key=lambda x: x["overall_score"], reverse=True)
        return suggestions[:top_k]

    def _filter(self, items, categories, allowed_seasons, f_min, f_max):
        return [
            i for i in items
            if i.get("category", "").lower() in categories
            and i.get("season", "all_season") in allowed_seasons
            and f_min <= i.get("formality", 3) <= f_max
        ]

    def _score_outfit(self, items: List[Dict]) -> float:
        if self.scorer:
            try:
                categories = [i.get("category", "") for i in items]
                colors = [[c.get("name", "") for c in i.get("colors", [])] for i in items]
                result = self.scorer.score([], categories, colors)
                return result.get("compatibility_score", 0.5)
            except Exception:
                pass
        # Rule-based fallback: neutral colors = higher score
        neutral_names = {"black", "white", "grey", "beige", "navy", "charcoal", "camel"}
        score = 0.5
        for item in items:
            colors = [c.get("name", "") for c in item.get("colors", [])]
            if any(c in neutral_names for c in colors):
                score += 0.05
        return min(0.95, score)

    def _preference_score(self, items: List[Dict], prefs: Optional[Dict[str, Any]]) -> float:
        """0–1 score based on how well the outfit matches user style/color preferences."""
        if not prefs:
            return 0.7  # Neutral score when no preferences set

        preferred_colors: List[str] = [c.lower() for c in (prefs.get("preferred_colors") or [])]
        avoided_colors:   List[str] = [c.lower() for c in (prefs.get("avoided_colors") or [])]
        preferred_styles: List[str] = [s.lower() for s in (prefs.get("preferred_styles") or [])]
        avoided_styles:   List[str] = [s.lower() for s in (prefs.get("avoided_styles") or [])]

        score = 0.7  # Neutral baseline

        for item in items:
            item_colors = [c.get("name", "").lower() for c in item.get("colors", [])]
            item_pattern = (item.get("pattern") or "").lower()
            item_material = (item.get("material") or "").lower()

            # Color preferences
            if preferred_colors and any(c in preferred_colors for c in item_colors):
                score = min(1.0, score + 0.07)
            if avoided_colors and any(c in avoided_colors for c in item_colors):
                score = max(0.0, score - 0.12)

        return round(score, 3)

    def _weather_score(self, items: List[Dict], season: str) -> float:
        allowed = SEASON_COMPAT.get(season, ["all_season"])
        matching = sum(1 for i in items if i.get("season", "all_season") in allowed)
        return matching / len(items) if items else 0.5

    def _occasion_score(self, items: List[Dict], f_min: int, f_max: int) -> float:
        in_range = sum(1 for i in items if f_min <= i.get("formality", 3) <= f_max)
        return in_range / len(items) if items else 0.5

    def _item_to_outfit_item(self, item: Dict) -> Dict:
        category = item.get("category", "").lower()
        if category in TOP_CATEGORIES:
            position = "top"
        elif category in BOTTOM_CATEGORIES:
            position = "bottom"
        elif category in SHOE_CATEGORIES:
            position = "shoes"
        elif category in OUTER_CATEGORIES:
            position = "outerwear"
        else:
            position = "accessory"

        return {
            "item_id": item.get("id", ""),
            "image_url": item.get("image_url", ""),
            "category": item.get("category", ""),
            "position": position,
        }

    def _generate_reasoning(self, items, weather, occasion, score):
        parts = []
        if score >= 0.75:
            parts.append("Great match")
        elif score >= 0.55:
            parts.append("Good combination")
        else:
            parts.append("Decent option")

        if weather:
            temp = weather.get("temp_c", 18)
            parts.append(f"suitable for {weather.get('condition', 'today').lower()} weather at {temp}°C")

        if occasion != "casual":
            parts.append(f"appropriate for {occasion}")

        return ", ".join(parts) + "."
