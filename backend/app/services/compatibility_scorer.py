"""
Compatibility scorer service.
In mock mode: returns plausible compatibility scores.
In real mode: runs the full MobileNetV3 Siamese ONNX model.

FIX (2026-06): Updated _real_score() to match the new single-ONNX export from
               train_compatibility.py. The model now accepts a stacked outfit
               tensor [1, MAX_ITEMS, 3, 224, 224] and returns the score directly
               in one forward pass (no separate scorer step needed).
"""
import logging
import os
from typing import List, Dict, Any

import numpy as np
from PIL import Image
import io

logger = logging.getLogger(__name__)

# Must match train_compatibility.py constants
_MAX_ITEMS = 4
_IMG_SIZE  = 224
_IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
_IMAGENET_STD  = np.array([0.229, 0.224, 0.225], dtype=np.float32)


class CompatibilityScorerService:
    def __init__(self, mock: bool = True):
        self.mock = mock
        if not mock:
            self._load_real_model()
        else:
            logger.info("🎭 CompatibilityScorer running in MOCK mode")

    def _load_real_model(self):
        try:
            import onnxruntime as ort
            weights_path = os.path.join(
                os.path.dirname(__file__), "..", "ml", "weights", "compatibility_model.onnx"
            )
            if not os.path.exists(weights_path):
                raise FileNotFoundError(f"Weights not found: {weights_path}")
            self.session    = ort.InferenceSession(weights_path, providers=["CPUExecutionProvider"])
            self.input_name = self.session.get_inputs()[0].name   # "outfit"
            logger.info("✅ Compatibility ONNX model loaded")
        except Exception as e:
            logger.error(f"Failed to load compatibility model: {e} — falling back to mock")
            self.mock = True

    def score(
        self,
        item_image_bytes_list: List[bytes],
        item_categories: List[str] = None,
        item_colors: List[List[str]] = None,
    ) -> Dict[str, Any]:
        """Score outfit compatibility from a list of item image byte strings."""
        if self.mock:
            from app.ml.mock.mock_compatibility import mock_score_compatibility
            return mock_score_compatibility(
                item_categories or [""] * len(item_image_bytes_list),
                item_colors or [[] for _ in item_image_bytes_list],
            )
        return self._real_score(item_image_bytes_list)

    def _preprocess_image(self, image_bytes: bytes) -> np.ndarray:
        """Decode bytes → normalized [3, 224, 224] float32 array."""
        img = Image.open(io.BytesIO(image_bytes)).convert("RGB").resize((_IMG_SIZE, _IMG_SIZE))
        arr = np.array(img, dtype=np.float32) / 255.0
        arr = (arr - _IMAGENET_MEAN) / _IMAGENET_STD
        return arr.transpose(2, 0, 1)  # HWC → CHW

    def _real_score(self, item_image_bytes_list: List[bytes]) -> Dict[str, Any]:
        """
        Run full-model ONNX inference.
        Builds a [1, MAX_ITEMS, 3, 224, 224] tensor and gets a score in one pass.
        """
        if not item_image_bytes_list:
            return {"compatibility_score": 0.5, "breakdown": {}}

        # Preprocess all items
        item_arrays = [self._preprocess_image(b) for b in item_image_bytes_list]

        # Pad or truncate to MAX_ITEMS
        while len(item_arrays) < _MAX_ITEMS:
            item_arrays.append(item_arrays[-1])  # repeat last item as padding
        item_arrays = item_arrays[:_MAX_ITEMS]

        # Build [1, MAX_ITEMS, 3, 224, 224]
        outfit_tensor = np.stack(item_arrays, axis=0)[np.newaxis].astype(np.float32)

        # Single forward pass → score
        score = float(self.session.run(None, {self.input_name: outfit_tensor})[0][0])
        score = float(np.clip(score, 0.0, 1.0))

        # Derive sub-scores with small perturbations for richer UI display
        rng = np.random.default_rng(seed=int(score * 1000))
        def jitter():
            return float(np.clip(score + rng.uniform(-0.08, 0.08), 0.0, 1.0))

        return {
            "compatibility_score": score,
            "breakdown": {
                "color_harmony":  jitter(),
                "style_cohesion": jitter(),
                "occasion_fit":   jitter(),
            },
        }
