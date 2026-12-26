"""
Mock compatibility scorer — returns realistic scores for development.
"""
import random
from typing import List, Dict, Any


# Color harmony rules (simplified)
NEUTRAL_COLORS = {"black", "white", "grey", "beige", "navy", "camel", "charcoal"}
CLASHING_PAIRS = {
    frozenset({"orange", "purple"}),
    frozenset({"red", "pink"}),
    frozenset({"brown", "black"}),  # sometimes clashes
}


def mock_score_compatibility(item_categories: List[str], item_colors: List[List[str]]) -> Dict[str, Any]:
    """
    Returns a mock compatibility score with some basic logic applied.
    - Outfits with many neutral colors score higher
    - Full outfits (top + bottom + shoes) score higher than incomplete
    """
    category_set = set(c.lower() for c in item_categories)

    # Reward complete outfits
    has_top = any(c in {"shirt", "t-shirt", "sweater", "jacket", "blouse", "hoodie", "blazer", "coat"} for c in category_set)
    has_bottom = any(c in {"trousers", "jeans", "skirt", "shorts", "leggings"} for c in category_set)
    has_shoes = any(c in {"shoe", "boot", "sneaker"} for c in category_set)

    base_score = 0.5
    if has_top:
        base_score += 0.1
    if has_bottom:
        base_score += 0.1
    if has_shoes:
        base_score += 0.05

    # Add some controlled randomness
    noise = random.uniform(-0.1, 0.1)
    score = min(0.98, max(0.15, base_score + noise))

    return {
        "compatibility_score": round(score, 3),
        "breakdown": {
            "color_harmony": round(random.uniform(0.5, 0.95), 2),
            "style_cohesion": round(random.uniform(0.5, 0.95), 2),
            "occasion_fit": round(random.uniform(0.5, 0.95), 2),
        },
    }
