from pydantic import BaseModel
from typing import List, Optional
from enum import IntEnum


class Pattern(str):
    PLAIN = "plain"
    STRIPED = "striped"
    CHECKED = "checked"
    FLORAL = "floral"
    GRAPHIC = "graphic"
    ANIMAL_PRINT = "animal_print"
    ABSTRACT = "abstract"


class Material(str):
    DENIM = "denim"
    COTTON = "cotton"
    WOOL = "wool"
    LEATHER = "leather"
    SYNTHETIC = "synthetic"
    SILK = "silk"
    UNKNOWN = "unknown"


class Season(str):
    SUMMER = "summer"
    WINTER = "winter"
    SPRING_AUTUMN = "spring_autumn"
    ALL_SEASON = "all_season"


class ColorInfo(BaseModel):
    hex: str
    name: str
    rgb: List[int]


class BoundingBox(BaseModel):
    x1: float
    y1: float
    x2: float
    y2: float
    confidence: float


class GarmentAnalysis(BaseModel):
    category: str
    subcategory: Optional[str] = None
    colors: List[ColorInfo]
    pattern: str
    material: str
    formality: int          # 1–5: 1=gym, 2=casual, 3=smart-casual, 4=business, 5=formal
    season: str
    bounding_box: Optional[BoundingBox] = None
    clean_image_base64: Optional[str] = None  # Background-removed image
    confidence: float


class AnalyzeResponse(BaseModel):
    success: bool
    analysis: Optional[GarmentAnalysis] = None
    error: Optional[str] = None
