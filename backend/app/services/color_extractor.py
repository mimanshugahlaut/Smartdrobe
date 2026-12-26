"""
Color extraction service using K-Means clustering.
No ML training required — pure computer vision algorithm.
"""
import io
import logging
import numpy as np
from PIL import Image
from sklearn.cluster import KMeans
from typing import List, Dict

logger = logging.getLogger(__name__)

# Extended fashion color palette
FASHION_COLORS = {
    "black":     (20, 20, 20),
    "white":     (240, 240, 240),
    "grey":      (130, 130, 130),
    "navy":      (15, 30, 90),
    "blue":      (30, 100, 200),
    "light blue": (135, 180, 220),
    "red":       (200, 30, 30),
    "burgundy":  (100, 20, 30),
    "pink":      (230, 150, 170),
    "hot pink":  (220, 50, 120),
    "orange":    (220, 120, 30),
    "rust":      (180, 80, 40),
    "yellow":    (230, 210, 50),
    "mustard":   (200, 160, 20),
    "green":     (40, 130, 60),
    "olive":     (100, 110, 50),
    "forest green": (30, 80, 40),
    "mint":      (160, 220, 190),
    "purple":    (100, 40, 140),
    "lavender":  (180, 160, 220),
    "brown":     (120, 70, 30),
    "camel":     (195, 155, 100),
    "beige":     (230, 210, 180),
    "cream":     (245, 235, 215),
    "charcoal":  (60, 60, 65),
    "off-white": (240, 235, 225),
}


def _closest_fashion_color(rgb: tuple) -> str:
    """Map an RGB tuple to the nearest named fashion color."""
    r, g, b = rgb
    min_dist = float("inf")
    closest = "unknown"
    for name, (cr, cg, cb) in FASHION_COLORS.items():
        dist = ((r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2) ** 0.5
        if dist < min_dist:
            min_dist = dist
            closest = name
    return closest


class ColorExtractorService:
    def __init__(self, n_colors: int = 3):
        self.n_colors = n_colors

    def extract_colors(self, image_bytes: bytes) -> List[Dict]:
        """
        Extract dominant colors from a (background-removed) image.
        Filters out near-white/near-transparent pixels (background artifacts).
        Returns list of {hex, name, rgb} dicts sorted by dominance.
        """
        try:
            img = Image.open(io.BytesIO(image_bytes)).convert("RGBA")
            img_array = np.array(img)

            # Extract RGB, mask transparent and very bright pixels (background)
            alpha = img_array[:, :, 3]
            rgb = img_array[:, :, :3]

            # Only keep pixels with alpha > 128 (foreground) and not near-white
            foreground_mask = alpha > 128
            not_white_mask = rgb.max(axis=2) < 240
            valid_mask = foreground_mask & not_white_mask

            pixels = rgb[valid_mask].astype(float)

            if len(pixels) < 100:
                logger.warning("Too few foreground pixels — returning empty color list")
                return []

            # K-Means clustering
            n = min(self.n_colors, len(pixels))
            kmeans = KMeans(n_clusters=n, n_init=10, random_state=42)
            kmeans.fit(pixels)

            # Sort by cluster size (most dominant first)
            unique, counts = np.unique(kmeans.labels_, return_counts=True)
            sorted_indices = np.argsort(-counts)

            colors = []
            for idx in sorted_indices:
                center = kmeans.cluster_centers_[idx]
                r, g, b = int(center[0]), int(center[1]), int(center[2])
                hex_code = "#{:02x}{:02x}{:02x}".format(r, g, b)
                color_name = _closest_fashion_color((r, g, b))
                colors.append({"hex": hex_code, "name": color_name, "rgb": [r, g, b]})

            return colors

        except Exception as e:
            logger.error(f"Color extraction failed: {e}")
            return []
