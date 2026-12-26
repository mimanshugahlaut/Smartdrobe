"""
Trend service — fetches Google Trends data for fashion keywords via PyTrends.
Results are cached for 6 hours (trends don't change frequently).
"""
import logging
import time
from typing import List, Dict, Any, Optional
from functools import lru_cache

logger = logging.getLogger(__name__)

FASHION_KEYWORDS = {
    "tops":        ["oversized shirt", "crop top", "linen shirt", "polo shirt", "graphic tee"],
    "bottoms":     ["wide leg pants", "cargo pants", "mini skirt", "baggy jeans", "pleated trousers"],
    "outerwear":   ["trench coat", "leather jacket", "puffer jacket", "blazer", "bomber jacket"],
    "footwear":    ["chunky boots", "loafers", "sneakers", "mules", "platform shoes"],
    "accessories": ["bucket hat", "tote bag", "gold chain", "sunglasses", "belt bag"],
    "styles":      ["quiet luxury", "streetwear", "Y2K fashion", "coastal grandmother", "dopamine dressing"],
}

_trends_cache: Dict[str, Any] = {}
CACHE_TTL = 6 * 3600  # 6 hours


class TrendService:
    def __init__(self):
        self.pytrends = None
        self._available = True
        self._initialized = False

    def _ensure_pytrends(self):
        if self._initialized:
            return
        self._initialized = True
        try:
            from pytrends.request import TrendReq
            self.pytrends = TrendReq(hl="en-US", tz=360, timeout=(10, 25))
            self._available = True
        except Exception as e:
            logger.warning(f"pytrends unavailable: {e} — trends will use mock data")
            self.pytrends = None
            self._available = False

    def get_trends(self, category: str = "styles", region: str = "US") -> Dict[str, Any]:
        """Get trending fashion keywords for a category."""
        cache_key = f"{category}_{region}"
        now = time.time()

        # Return cached result if fresh
        if cache_key in _trends_cache:
            cached = _trends_cache[cache_key]
            if now - cached["timestamp"] < CACHE_TTL:
                return cached["data"]

        self._ensure_pytrends()
        if not self._available or not self.pytrends:
            return self._mock_trends(category)

        try:
            keywords = FASHION_KEYWORDS.get(category, FASHION_KEYWORDS["styles"])[:5]
            self.pytrends.build_payload(keywords, cat=0, timeframe="now 7-d", geo=region)
            interest_df = self.pytrends.interest_over_time()

            if interest_df.empty:
                return self._mock_trends(category)

            trends = []
            for kw in keywords:
                if kw in interest_df.columns:
                    scores = interest_df[kw].tolist()
                    avg = sum(scores) / len(scores) if scores else 0
                    trends.append({
                        "keyword": kw,
                        "avg_score": round(avg, 1),
                        "trend": "rising" if scores[-1] > scores[0] else "stable",
                        "weekly_scores": [round(s, 1) for s in scores[-7:]],
                    })

            result = {
                "category": category,
                "region": region,
                "trends": sorted(trends, key=lambda x: x["avg_score"], reverse=True),
            }

            _trends_cache[cache_key] = {"timestamp": now, "data": result}
            return result

        except Exception as e:
            logger.error(f"PyTrends fetch failed: {e}")
            return self._mock_trends(category)

    def _mock_trends(self, category: str) -> Dict[str, Any]:
        keywords = FASHION_KEYWORDS.get(category, FASHION_KEYWORDS["styles"])
        import random
        trends = []
        for kw in keywords:
            base = random.randint(30, 90)
            weekly = [max(0, min(100, base + random.randint(-10, 10))) for _ in range(7)]
            trends.append({
                "keyword": kw,
                "avg_score": round(sum(weekly) / len(weekly), 1),
                "trend": random.choice(["rising", "stable", "falling"]),
                "weekly_scores": weekly,
            })
        return {
            "category": category,
            "region": "MOCK",
            "trends": sorted(trends, key=lambda x: x["avg_score"], reverse=True),
        }
