"""
Background removal service using rembg (U2-Net, no training required).
"""
import io
import base64
import logging
from PIL import Image

logger = logging.getLogger(__name__)


class BackgroundRemoverService:
    def __init__(self):
        self.session = None
        self._available = True
        self._initialized = False

    def _ensure_session(self):
        if self._initialized:
            return
        self._initialized = True
        try:
            from rembg import new_session
            self.session = new_session("u2net")
            self._available = True
            logger.info("✅ rembg background remover loaded")
        except Exception as e:
            logger.warning(f"⚠️  rembg background remover unavailable: {e} — background removal disabled")
            self.session = None
            self._available = False

    def remove_background(self, image_bytes: bytes) -> bytes:
        """
        Remove background from image bytes.
        Returns PNG bytes with transparent background (RGBA).
        """
        self._ensure_session()
        if not self._available or not self.session:
            return image_bytes  # Return original if rembg not available

        try:
            from rembg import remove
            output_bytes = remove(image_bytes, session=self.session)
            return output_bytes
        except Exception as e:
            logger.warning(f"rembg removal failed: {e}")
            return image_bytes

    def remove_background_to_base64(self, image_bytes: bytes) -> str:
        """Remove background and return as base64-encoded PNG string."""
        result_bytes = self.remove_background(image_bytes)
        return base64.b64encode(result_bytes).decode("utf-8")

    def remove_background_to_pil(self, image_bytes: bytes) -> Image.Image:
        """Remove background and return as PIL Image (RGBA)."""
        result_bytes = self.remove_background(image_bytes)
        return Image.open(io.BytesIO(result_bytes)).convert("RGBA")
