import asyncio
import os
import sys

# Ensure backend path is in sys.path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from app.config import settings
from app.services.compatibility_scorer import CompatibilityScorerService

async def test_compatibility_scorer():
    print("Testing Compatibility Scorer...")
    scorer = CompatibilityScorerService(mock=False)
    
    # Create dummy images (red and blue squares) for testing
    from PIL import Image
    import io

    def create_dummy_image_bytes(color):
        img = Image.new('RGB', (224, 224), color=color)
        buf = io.BytesIO()
        img.save(buf, format='JPEG')
        return buf.getvalue()

    red_img = create_dummy_image_bytes('red')
    blue_img = create_dummy_image_bytes('blue')

    print("Running inference...")
    result = scorer.score([red_img, blue_img], ["top", "bottom"], [["red"], ["blue"]])
    print("Result:", result)
    print("✅ Compatibility Scorer test passed.")

if __name__ == "__main__":
    asyncio.run(test_compatibility_scorer())
