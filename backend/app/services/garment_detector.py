"""
Garment detector service.
In mock mode: returns plausible fake detections.
In real mode: runs YOLOv8n ONNX model.
"""
import logging
import os
from typing import Dict, Any

logger = logging.getLogger(__name__)


class GarmentDetectorService:
    def __init__(self, mock: bool = True):
        self.mock = mock
        if not mock:
            self._load_real_model()
        else:
            logger.info("🎭 GarmentDetector running in MOCK mode")

    def _load_real_model(self):
        """Load YOLOv8n ONNX model from weights directory."""
        try:
            import onnxruntime as ort
            weights_path = os.path.join(
                os.path.dirname(__file__), "..", "ml", "weights", "garment_detector.onnx"
            )
            if not os.path.exists(weights_path):
                raise FileNotFoundError(f"Model weights not found at {weights_path}")
            self.session = ort.InferenceSession(
                weights_path,
                providers=["CPUExecutionProvider"]
            )
            self.input_name = self.session.get_inputs()[0].name
            logger.info("✅ YOLOv8n ONNX model loaded")
        except Exception as e:
            logger.error(f"Failed to load real model: {e} — falling back to mock")
            self.mock = True

    def detect(self, image_bytes: bytes) -> Dict[str, Any]:
        """Detect garments in image. Returns detection result dict."""
        if self.mock:
            from app.ml.mock.mock_detector import mock_detect
            return mock_detect(image_bytes)
        return self._real_detect(image_bytes)

    def _real_detect(self, image_bytes: bytes) -> Dict[str, Any]:
        """Run real YOLOv8n ONNX inference."""
        import numpy as np
        from PIL import Image
        import io

        GARMENT_CLASSES = [
            "shirt", "t-shirt", "sweater", "jacket", "coat", "vest",
            "dress", "skirt", "trousers", "jeans", "shorts", "leggings",
            "jumpsuit", "cape", "glasses", "hat", "sock", "glove", "belt",
            "leg_warmer", "tights", "shoe", "boot", "bra", "underwear",
            "headband", "bag",
        ]

        img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        orig_w, orig_h = img.size

        # Preprocess: resize to 640x640, normalize
        img_resized = img.resize((640, 640))
        img_array = np.array(img_resized, dtype=np.float32) / 255.0
        img_array = img_array.transpose(2, 0, 1)[np.newaxis]  # NCHW

        outputs = self.session.run(None, {self.input_name: img_array})
        # outputs[0]: shape [1, 84+27, 8400] — standard YOLOv8 output
        predictions = outputs[0][0].T  # [8400, 84+27]

        # Find best detection
        class_scores = predictions[:, 4:]
        obj_conf = predictions[:, 4].max(axis=0) if False else class_scores.max()
        best_idx = class_scores.max(axis=1).argmax()
        best_class = class_scores[best_idx].argmax()
        best_conf = class_scores[best_idx, best_class]

        # Decode bounding box (xywh → xyxy, normalized)
        x, y, w, h = predictions[best_idx, :4]
        x1 = (x - w / 2) / 640
        y1 = (y - h / 2) / 640
        x2 = (x + w / 2) / 640
        y2 = (y + h / 2) / 640

        category = GARMENT_CLASSES[best_class] if best_class < len(GARMENT_CLASSES) else "unknown"

        return {
            "category": category,
            "subcategory": None,
            "bounding_box": {
                "x1": float(x1), "y1": float(y1),
                "x2": float(x2), "y2": float(y2),
                "confidence": float(best_conf),
            },
            "confidence": float(best_conf),
        }
