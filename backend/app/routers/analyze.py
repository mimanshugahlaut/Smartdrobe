"""
/analyze — Garment analysis pipeline:
  1. Receive uploaded image
  2. Remove background (rembg)
  3. Detect garment category (YOLOv8n)
  4. Classify attributes (EfficientNet-B0)
  5. Extract dominant colors (K-Means)
  6. Return unified JSON response
"""
import base64
import logging
from fastapi import APIRouter, UploadFile, File, Request, HTTPException
from app.models.garment import AnalyzeResponse, GarmentAnalysis, ColorInfo, BoundingBox
from app.services.background_remover import BackgroundRemoverService
from app.services.color_extractor import ColorExtractorService

logger = logging.getLogger(__name__)
router = APIRouter()

bg_remover = BackgroundRemoverService()
color_extractor = ColorExtractorService(n_colors=3)


@router.post("", response_model=AnalyzeResponse, summary="Analyze a garment image")
async def analyze_garment(
    request: Request,
    file: UploadFile = File(..., description="Garment photo (JPEG or PNG)"),
):
    """
    Upload a clothing photo and receive full AI analysis:
    - Garment category and subcategory
    - Dominant colors with hex codes and fashion names
    - Pattern (plain, striped, floral, etc.)
    - Material estimate
    - Formality score (1-5)
    - Season recommendation
    - Background-removed clean image (base64 PNG)
    """
    try:
        # Read image bytes
        image_bytes = await file.read()
        if len(image_bytes) > 20 * 1024 * 1024:  # 20 MB limit
            raise HTTPException(status_code=413, detail="Image too large (max 20MB)")

        # Step 1: Remove background
        logger.info("Step 1: Removing background")
        clean_bytes = bg_remover.remove_background(image_bytes)
        clean_b64 = base64.b64encode(clean_bytes).decode("utf-8")

        # Step 2: Detect garment (use clean image for better accuracy)
        logger.info("Step 2: Detecting garment")
        detector = request.app.state.detector
        detection = detector.detect(clean_bytes)
        category = detection.get("category", "unknown")
        subcategory = detection.get("subcategory")
        confidence = detection.get("confidence", 0.0)
        bbox_data = detection.get("bounding_box")

        # Step 3: Classify attributes
        logger.info("Step 3: Classifying attributes")
        classifier = request.app.state.classifier
        attributes = classifier.classify(clean_bytes, category=category)

        # Step 4: Extract colors
        logger.info("Step 4: Extracting colors")
        raw_colors = color_extractor.extract_colors(clean_bytes)
        colors = [
            ColorInfo(hex=c["hex"], name=c["name"], rgb=c["rgb"])
            for c in raw_colors
        ]
        if not colors:
            colors = [ColorInfo(hex="#808080", name="grey", rgb=[128, 128, 128])]

        # Build response
        bbox = None
        if bbox_data:
            bbox = BoundingBox(
                x1=bbox_data["x1"],
                y1=bbox_data["y1"],
                x2=bbox_data["x2"],
                y2=bbox_data["y2"],
                confidence=bbox_data["confidence"],
            )

        analysis = GarmentAnalysis(
            category=category,
            subcategory=subcategory,
            colors=colors,
            pattern=attributes.get("pattern", "plain"),
            material=attributes.get("material", "unknown"),
            formality=attributes.get("formality", 3),
            season=attributes.get("season", "all_season"),
            bounding_box=bbox,
            clean_image_base64=clean_b64,
            confidence=confidence,
        )

        logger.info(f"✅ Analysis complete: {category} ({confidence:.2f} confidence)")
        return AnalyzeResponse(success=True, analysis=analysis)

    except HTTPException:
        raise
    except Exception as e:
        logger.exception(f"Analysis pipeline failed: {e}")
        return AnalyzeResponse(success=False, error=str(e))
