"""
Virtual try-on service — calls IDM-VTON via HuggingFace Spaces.
"""
import base64
import logging
import httpx
from app.config import settings

logger = logging.getLogger(__name__)


class TryOnService:
    def __init__(self):
        self.space_url = settings.TRYON_SPACE_URL
        self.token = settings.HUGGINGFACE_TOKEN

    async def try_on(
        self,
        person_image_bytes: bytes,
        garment_image_bytes: bytes,
    ) -> dict:
        """
        Send person + garment images to IDM-VTON HuggingFace Space.
        Returns: {"success": bool, "result_image_base64": str, "error": str}
        """
        if not self.token:
            return {
                "success": False,
                "error": "HuggingFace token not configured. Set HUGGINGFACE_TOKEN in .env",
            }

        try:
            person_b64 = base64.b64encode(person_image_bytes).decode("utf-8")
            garment_b64 = base64.b64encode(garment_image_bytes).decode("utf-8")

            payload = {
                "data": [
                    {"name": "person.jpg", "data": f"data:image/jpeg;base64,{person_b64}"},
                    {"name": "garment.jpg", "data": f"data:image/jpeg;base64,{garment_b64}"},
                    True,   # is_checked (crop person)
                    True,   # is_checked_crop
                    30,     # denoise steps
                    42,     # seed
                ]
            }

            headers = {
                "Authorization": f"Bearer {self.token}",
                "Content-Type": "application/json",
            }

            async with httpx.AsyncClient(timeout=120.0) as client:
                resp = await client.post(
                    f"{self.space_url}/run/predict",
                    json=payload,
                    headers=headers,
                )
                resp.raise_for_status()
                result = resp.json()

            # IDM-VTON returns result as base64 image in data[0]
            result_image = result["data"][0]
            if result_image.startswith("data:image"):
                result_image = result_image.split(",", 1)[1]

            return {"success": True, "result_image_base64": result_image}

        except httpx.TimeoutException:
            return {"success": False, "error": "Try-on timed out — HuggingFace queue may be full, try again"}
        except Exception as e:
            logger.error(f"Try-on failed: {e}")
            return {"success": False, "error": str(e)}
