"""
Mock garment detector — returns realistic fake data for development.
Swap this out when real YOLOv8 ONNX weights are available.
"""
import random
from typing import Dict, Any


GARMENT_CATEGORIES = [
    "shirt", "t-shirt", "sweater", "jacket", "coat", "vest",
    "dress", "skirt", "trousers", "jeans", "shorts", "leggings",
    "jumpsuit", "blazer", "hoodie", "cardigan", "blouse",
]

SUBCATEGORY_MAP = {
    "jacket": ["blazer", "denim jacket", "bomber jacket", "leather jacket"],
    "shirt": ["button-down", "oxford shirt", "dress shirt", "flannel"],
    "trousers": ["chinos", "slacks", "wide-leg", "slim-fit"],
    "dress": ["midi dress", "maxi dress", "mini dress", "wrap dress"],
    "sweater": ["crewneck", "turtleneck", "v-neck", "cable-knit"],
}


def mock_detect(image_bytes: bytes) -> Dict[str, Any]:
    """Returns a mock garment detection result."""
    category = random.choice(GARMENT_CATEGORIES)
    subcategories = SUBCATEGORY_MAP.get(category, [None])
    subcategory = random.choice(subcategories)

    return {
        "category": category,
        "subcategory": subcategory,
        "bounding_box": {
            "x1": random.uniform(0.05, 0.15),
            "y1": random.uniform(0.05, 0.15),
            "x2": random.uniform(0.80, 0.95),
            "y2": random.uniform(0.80, 0.95),
            "confidence": random.uniform(0.82, 0.98),
        },
        "confidence": random.uniform(0.82, 0.98),
    }
