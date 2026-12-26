"""
Wardrobe Gap Analysis Service (Phase 3 — Feature 4)

Analyses a user's wardrobe to identify:
  - Category imbalances (too many tops, no shoes, etc.)
  - Color dominance and gaps (missing neutrals, lacking variety)
  - Season coverage gaps
  - Formality distribution gaps

Returns structured gap cards + specific shopping recommendations.
"""
from __future__ import annotations

import logging
from collections import Counter
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

# ─── Constants ────────────────────────────────────────────────────────────────

CATEGORY_GROUPS: Dict[str, List[str]] = {
    "tops":       ["shirt", "t-shirt", "sweater", "hoodie", "blouse", "vest", "cardigan"],
    "bottoms":    ["trousers", "jeans", "skirt", "shorts", "leggings", "chinos"],
    "outerwear":  ["jacket", "coat", "blazer"],
    "shoes":      ["shoe", "boot", "sneaker", "sandal", "loafer"],
    "dresses":    ["dress", "jumpsuit"],
    "accessories":["hat", "bag", "belt", "glasses", "glove", "sock"],
}

GROUP_ICONS: Dict[str, str] = {
    "tops":       "👕",
    "bottoms":    "👖",
    "outerwear":  "🧥",
    "shoes":      "👟",
    "dresses":    "👗",
    "accessories":"👜",
}

NEUTRAL_COLORS = {"black", "white", "grey", "beige", "navy", "camel", "charcoal", "cream", "ivory"}
WARM_COLORS    = {"red", "orange", "yellow", "coral", "terracotta", "burgundy", "brown", "tan"}
COOL_COLORS    = {"blue", "green", "purple", "teal", "lavender", "mint", "sage", "pink"}

SEASON_LABELS = {
    "summer":        "Summer",
    "winter":        "Winter",
    "spring_autumn": "Spring/Autumn",
    "all_season":    "All-season",
}

FORMALITY_LABELS = {
    1: "Lounge/Gym",
    2: "Casual",
    3: "Smart Casual",
    4: "Business",
    5: "Formal",
}

# ─── Helpers ──────────────────────────────────────────────────────────────────

def _categorise(item: Dict[str, Any]) -> str:
    cat = (item.get("category") or "").lower()
    for group, keywords in CATEGORY_GROUPS.items():
        if any(k in cat for k in keywords):
            return group
    return "other"


def _colour_names(item: Dict[str, Any]) -> List[str]:
    colors = item.get("colors") or []
    return [c.get("name", "").lower() for c in colors if c.get("name")]


# ─── Service ──────────────────────────────────────────────────────────────────

class WardrobeAnalysisService:

    def analyse_gaps(
        self,
        wardrobe_items: List[Dict[str, Any]],
        user_preferences: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """
        Returns a dict with:
          gaps:            list of gap cards
          recommendations: list of shopping suggestion strings
          summary:         one-line summary
          score:           0–100 wardrobe completeness score
        """
        if not wardrobe_items:
            return {
                "gaps": [],
                "recommendations": ["Add some items to your wardrobe to get gap analysis."],
                "summary": "Your wardrobe is empty. Start adding items!",
                "score": 0,
            }

        total = len(wardrobe_items)
        gaps: List[Dict[str, Any]] = []
        recommendations: List[str] = []
        penalties = 0

        # ── 1. Category distribution ─────────────────────────────────────────
        group_counts: Counter = Counter()
        for item in wardrobe_items:
            group_counts[_categorise(item)] += 1

        # Ideal ratios (approximate)
        ideal = {
            "tops":       max(1, round(total * 0.30)),
            "bottoms":    max(1, round(total * 0.25)),
            "outerwear":  max(1, round(total * 0.10)),
            "shoes":      max(1, round(total * 0.12)),
            "dresses":    0,   # optional
            "accessories":max(1, round(total * 0.08)),
        }

        for group, ideal_count in ideal.items():
            actual = group_counts.get(group, 0)
            icon   = GROUP_ICONS.get(group, "👗")
            if actual == 0:
                gaps.append({
                    "type":        "category_missing",
                    "severity":    "high",
                    "icon":        icon,
                    "title":       f"No {group} in your wardrobe",
                    "description": f"You don't have any {group}. This limits how many outfits you can build.",
                })
                recommendations.append(f"Add at least 1–2 {group}")
                penalties += 15
            elif actual < max(1, ideal_count // 2):
                gaps.append({
                    "type":        "category_low",
                    "severity":    "medium",
                    "icon":        icon,
                    "title":       f"Only {actual} {group}",
                    "description": f"Your wardrobe could use more {group} (you have {actual}, ideal is ~{ideal_count}).",
                })
                recommendations.append(f"Consider adding more {group} ({actual} → {ideal_count})")
                penalties += 7

        tops_count    = group_counts.get("tops", 0)
        bottoms_count = group_counts.get("bottoms", 0)
        if tops_count > 0 and bottoms_count > 0:
            ratio = tops_count / max(bottoms_count, 1)
            if ratio > 3:
                gaps.append({
                    "type":        "ratio_imbalance",
                    "severity":    "medium",
                    "icon":        "⚖️",
                    "title":       "Too many tops, too few bottoms",
                    "description": f"You have {tops_count} tops but only {bottoms_count} bottoms — hard to build balanced outfits.",
                })
                recommendations.append("Add more bottoms to balance your top-heavy wardrobe")
                penalties += 8
            elif ratio < 0.5:
                gaps.append({
                    "type":        "ratio_imbalance",
                    "severity":    "medium",
                    "icon":        "⚖️",
                    "title":       "Too many bottoms, too few tops",
                    "description": f"You have {bottoms_count} bottoms but only {tops_count} tops.",
                })
                recommendations.append("Add more tops to balance your wardrobe")
                penalties += 8

        # ── 2. Color analysis ─────────────────────────────────────────────────
        all_colors: List[str] = []
        for item in wardrobe_items:
            all_colors.extend(_colour_names(item))

        color_counter = Counter(all_colors)
        unique_colors = set(all_colors)
        neutral_count = sum(color_counter[c] for c in NEUTRAL_COLORS if c in color_counter)
        warm_count    = sum(1 for c in unique_colors if c in WARM_COLORS)
        cool_count    = sum(1 for c in unique_colors if c in COOL_COLORS)

        if total >= 5 and neutral_count < 2:
            gaps.append({
                "type":        "color_missing_neutrals",
                "severity":    "medium",
                "icon":        "🎨",
                "title":       "Lacking neutral base colours",
                "description": "Neutrals (black, white, grey, beige, navy) are the backbone of a versatile wardrobe.",
            })
            recommendations.append("Add neutral-coloured basics (black tee, white shirt, grey trousers)")
            penalties += 10

        if total >= 8 and len(unique_colors) < 4:
            gaps.append({
                "type":        "color_low_variety",
                "severity":    "low",
                "icon":        "🌈",
                "title":       "Low colour variety",
                "description": f"You only have {len(unique_colors)} distinct colours. A few accent pieces would add versatility.",
            })
            recommendations.append("Add 1–2 statement pieces in a contrasting colour")
            penalties += 5

        if total >= 10 and warm_count == 0 and cool_count > 2:
            gaps.append({
                "type":        "color_no_warm",
                "severity":    "low",
                "icon":        "🍂",
                "title":       "No warm tones",
                "description": "Your wardrobe skews cool. Earth tones like camel, terracotta, or brown add warmth.",
            })
            recommendations.append("Try a warm-toned piece: camel coat, terracotta shirt, or brown boots")
            penalties += 5

        # ── 3. Season coverage ────────────────────────────────────────────────
        season_counts: Counter = Counter()
        for item in wardrobe_items:
            season_counts[item.get("season", "all_season")] += 1

        seasons_covered = {s for s in season_counts if season_counts[s] > 0}
        # Items with all_season count for every season
        all_season_count = season_counts.get("all_season", 0)

        for season in ["summer", "winter", "spring_autumn"]:
            effective = season_counts.get(season, 0) + all_season_count
            if effective < 2:
                label = SEASON_LABELS[season]
                gaps.append({
                    "type":        f"season_missing_{season}",
                    "severity":    "medium",
                    "icon":        {"summer": "☀️", "winter": "❄️", "spring_autumn": "🍃"}[season],
                    "title":       f"Few {label} items",
                    "description": f"You have only {effective} item(s) suitable for {label.lower()}.",
                })
                recommendations.append(f"Add {label.lower()}-appropriate clothing")
                penalties += 8

        # ── 4. Formality balance ──────────────────────────────────────────────
        formality_vals = [item.get("formality", 3) for item in wardrobe_items if item.get("formality")]
        if formality_vals and total >= 5:
            avg_formality = sum(formality_vals) / len(formality_vals)
            formal_count  = sum(1 for f in formality_vals if f >= 4)
            casual_count  = sum(1 for f in formality_vals if f <= 2)

            if formal_count == 0 and total >= 6:
                gaps.append({
                    "type":        "formality_no_formal",
                    "severity":    "low",
                    "icon":        "🎩",
                    "title":       "No formal options",
                    "description": "You have no formal or business clothing. A blazer or smart shirt goes a long way.",
                })
                recommendations.append("Add at least one formal piece (blazer, dress shirt, or formal trousers)")
                penalties += 6

            if casual_count == 0 and total >= 6:
                gaps.append({
                    "type":        "formality_no_casual",
                    "severity":    "low",
                    "icon":        "👕",
                    "title":       "No casual / relaxed items",
                    "description": "Your wardrobe leans very formal with no casual pieces for weekend wear.",
                })
                recommendations.append("Add casual everyday wear (t-shirt, jeans, or sneakers)")
                penalties += 6

        # ── Completeness score ─────────────────────────────────────────────────
        score = max(0, 100 - penalties)
        if total < 5:
            score = min(score, 40)  # Cap low for small wardrobes

        # ── Summary ───────────────────────────────────────────────────────────
        high_gaps   = [g for g in gaps if g["severity"] == "high"]
        medium_gaps = [g for g in gaps if g["severity"] == "medium"]

        if score >= 80:
            summary = "Your wardrobe is well-balanced and versatile! 🎉"
        elif score >= 60:
            summary = f"Good start! {len(medium_gaps)} area(s) to improve for more outfit variety."
        elif score >= 40:
            summary = f"Your wardrobe has {len(gaps)} gaps. Here's what to focus on:"
        else:
            summary = f"Your wardrobe needs some work — {len(high_gaps)} critical gap(s) found."

        return {
            "gaps":            gaps,
            "recommendations": recommendations[:8],  # Cap at 8
            "summary":         summary,
            "score":           score,
            "stats": {
                "total_items":   total,
                "unique_colors": len(unique_colors),
                "category_breakdown": dict(group_counts),
                "season_breakdown":   dict(season_counts),
            },
        }
