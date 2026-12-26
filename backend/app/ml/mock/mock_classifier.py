"""
Mock attribute classifier — returns realistic fake attributes for development.
"""
import random
from typing import Dict, Any


PATTERNS = ["plain", "striped", "checked", "floral", "graphic", "animal_print", "abstract"]
MATERIALS = ["denim", "cotton", "wool", "leather", "synthetic", "silk"]
SEASONS = ["summer", "winter", "spring_autumn", "all_season"]

# Realistic attribute combos (not fully random)
CATEGORY_PROFILES = {
    "jeans": {"material": "denim", "formality_range": (1, 3), "season": "all_season"},
    "blazer": {"material": "wool", "formality_range": (3, 5), "season": "spring_autumn"},
    "t-shirt": {"material": "cotton", "formality_range": (1, 2), "season": "summer"},
    "coat": {"material": "wool", "formality_range": (2, 5), "season": "winter"},
    "dress": {"material": "synthetic", "formality_range": (2, 5), "season": "summer"},
    "sweater": {"material": "wool", "formality_range": (2, 3), "season": "winter"},
    "shorts": {"material": "cotton", "formality_range": (1, 2), "season": "summer"},
}


def mock_classify(image_bytes: bytes, category: str = "") -> Dict[str, Any]:
    """Returns mock attribute classification result."""
    profile = CATEGORY_PROFILES.get(category, {})

    material = profile.get("material", random.choice(MATERIALS))
    season = profile.get("season", random.choice(SEASONS))
    formality_range = profile.get("formality_range", (1, 5))
    formality = random.randint(*formality_range)
    pattern = random.choice(PATTERNS)

    return {
        "pattern": pattern,
        "material": material,
        "formality": formality,
        "season": season,
        "confidence": {
            "pattern": round(random.uniform(0.70, 0.95), 2),
            "material": round(random.uniform(0.65, 0.90), 2),
            "formality": round(random.uniform(0.70, 0.92), 2),
            "season": round(random.uniform(0.75, 0.95), 2),
        },
    }
