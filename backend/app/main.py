from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import logging

from app.config import settings
from app.routers import analyze, outfits, tryon, trends, weather, wardrobe_analysis
from app.services.garment_detector import GarmentDetectorService
from app.services.attribute_classifier import AttributeClassifierService
from app.services.compatibility_scorer import CompatibilityScorerService

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Global service instances (loaded at startup)
detector: GarmentDetectorService = None
classifier: AttributeClassifierService = None
scorer: CompatibilityScorerService = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Load ML models at startup, clean up at shutdown."""
    global detector, classifier, scorer

    logger.info(f"Starting SmartDrobe API — USE_MOCK_MODELS={settings.USE_MOCK_MODELS}")

    detector = GarmentDetectorService(mock=settings.USE_MOCK_MODELS)
    classifier = AttributeClassifierService(mock=settings.USE_MOCK_MODELS)
    scorer = CompatibilityScorerService(mock=settings.USE_MOCK_MODELS)

    # Make services available to routers via app.state
    app.state.detector = detector
    app.state.classifier = classifier
    app.state.scorer = scorer

    logger.info("✅ All ML services loaded successfully")
    yield

    logger.info("Shutting down SmartDrobe API")


app = FastAPI(
    title="SmartDrobe API",
    description="AI-powered smart wardrobe backend — garment analysis, outfit suggestions, virtual try-on",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS — allow Expo dev client, deployed frontend, or all origins
is_wildcard = "*" in settings.CORS_ORIGINS or settings.CORS_ORIGINS == ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if is_wildcard else settings.CORS_ORIGINS,
    allow_credentials=not is_wildcard,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Routers
app.include_router(analyze.router, prefix="/analyze", tags=["Garment Analysis"])
app.include_router(outfits.router, prefix="/outfits", tags=["Outfits"])
app.include_router(tryon.router, prefix="/tryon", tags=["Virtual Try-On"])
app.include_router(trends.router, prefix="/trends", tags=["Trends"])
app.include_router(weather.router, prefix="/weather", tags=["Weather"])
app.include_router(wardrobe_analysis.router, prefix="/wardrobe", tags=["Wardrobe Analysis"])


@app.get("/", tags=["Health"])
async def health_check():
    return {
        "status": "ok",
        "service": "SmartDrobe API",
        "version": "1.0.0",
        "mock_mode": settings.USE_MOCK_MODELS,
    }
