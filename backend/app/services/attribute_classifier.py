"""
Attribute classifier service.
In mock mode: returns plausible fake attributes.
In real mode: runs EfficientNet-B0 ONNX multi-head model.
"""
import logging
import os
from typing import Dict, Any

logger = logging.getLogger(__name__)


class AttributeClassifierService:
    def __init__(self, mock: bool = True):
        self.mock = mock
        if not mock:
            self._load_real_model()
        else:
            logger.info("🎭 AttributeClassifier running in MOCK mode")

    def _load_real_model(self):
        try:
            import onnxruntime as ort
            weights_path = os.path.join(
                os.path.dirname(__file__), "..", "ml", "weights", "attribute_classifier.onnx"
            )
            if not os.path.exists(weights_path):
                raise FileNotFoundError(f"Weights not found: {weights_path}")
            self.session = ort.InferenceSession(weights_path, providers=["CPUExecutionProvider"])
            self.input_name = self.session.get_inputs()[0].name
            logger.info("✅ EfficientNet-B0 ONNX classifier loaded")
        except Exception as e:
            logger.error(f"Failed to load attribute classifier: {e} — falling back to mock")
            self.mock = True

    PATTERN_LABELS = ["plain", "striped", "checked", "floral", "graphic", "animal_print", "abstract"]
    FORMALITY_LABELS = [1, 2, 3, 4, 5]
    SEASON_LABELS = ["summer", "winter", "spring_autumn", "all_season"]
    MATERIAL_LABELS = ["denim", "cotton", "wool", "leather", "synthetic", "silk"]

    def classify(self, image_bytes: bytes, category: str = "") -> Dict[str, Any]:
        """Classify garment attributes from image bytes."""
        if self.mock:
            from app.ml.mock.mock_classifier import mock_classify
            return mock_classify(image_bytes, category)
        return self._real_classify(image_bytes)

    def _real_classify(self, image_bytes: bytes) -> Dict[str, Any]:
        """Run real EfficientNet-B0 ONNX inference."""
        import numpy as np
        from PIL import Image
        import io

        img = Image.open(io.BytesIO(image_bytes)).convert("RGB").resize((224, 224))
        img_array = np.array(img, dtype=np.float32) / 255.0
        # Normalize with ImageNet mean/std
        mean = np.array([0.485, 0.456, 0.406])
        std = np.array([0.229, 0.224, 0.225])
        img_array = (img_array - mean) / std
        img_array = img_array.transpose(2, 0, 1)[np.newaxis].astype(np.float32)

        outputs = self.session.run(None, {self.input_name: img_array})
        # outputs: [pattern_logits, formality_logits, season_logits, material_logits]
        pattern_logits, formality_logits, season_logits, material_logits = outputs

        def softmax(x):
            e = np.exp(x - x.max())
            return e / e.sum()

        pattern_idx = softmax(pattern_logits[0]).argmax()
        formality_idx = softmax(formality_logits[0]).argmax()
        season_idx = softmax(season_logits[0]).argmax()
        material_idx = softmax(material_logits[0]).argmax()

        return {
            "pattern": self.PATTERN_LABELS[pattern_idx],
            "formality": self.FORMALITY_LABELS[formality_idx],
            "season": self.SEASON_LABELS[season_idx],
            "material": self.MATERIAL_LABELS[material_idx],
            "confidence": {
                "pattern": float(softmax(pattern_logits[0]).max()),
                "formality": float(softmax(formality_logits[0]).max()),
                "season": float(softmax(season_logits[0]).max()),
                "material": float(softmax(material_logits[0]).max()),
            },
        }
