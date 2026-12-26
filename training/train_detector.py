"""
Training Script: YOLOv8n Garment Detector
Dataset: Fashionpedia (CC BY 4.0) + Open Images V7 Fashion Subset (CC BY 4.0)

Run this in Google Colab with T4 GPU:
  Runtime → Change runtime type → T4 GPU

Expected training time: ~2 hours for 50 epochs on Colab T4
Expected output: runs/wardrobe_detector_v1/weights/best.pt
Export for production: garment_detector.onnx

Usage:
  !pip install ultralytics datasets fiftyone
  !python train_detector.py
"""

# ── Step 0: Install dependencies ──────────────────────────────────────────────
# Run in Colab cell:
# !pip install ultralytics datasets fiftyone

from ultralytics import YOLO
import os
import json
import yaml
from pathlib import Path

# ── Configuration ─────────────────────────────────────────────────────────────
# Resolve YAML path relative to this script (works in Colab regardless of CWD)
_SCRIPT_DIR  = Path(__file__).resolve().parent
DATASET_YAML = str(_SCRIPT_DIR / "configs" / "fashion_dataset.yaml")
MODEL_SIZE   = "yolov8n.pt"   # Nano for fast training; use yolov8s.pt for better accuracy
EPOCHS       = 50
BATCH_SIZE   = 16             # Reduce to 8 if OOM on Colab T4
IMG_SIZE     = 640
PROJECT      = "runs"
NAME         = "wardrobe_detector_v1"
DEVICE       = 0              # GPU; use 'cpu' if no GPU

# Fashionpedia class names (27 categories)
FASHIONPEDIA_CLASSES = [
    "shirt", "t-shirt", "sweater", "jacket", "coat", "vest",
    "dress", "skirt", "trousers", "jeans", "shorts", "leggings",
    "jumpsuit", "cape", "glasses", "hat", "sock", "glove", "belt",
    "leg_warmer", "tights", "shoe", "boot", "bra", "underwear",
    "headband", "bag",
]


def create_dataset_yaml(train_path: str, val_path: str, output_path: str):
    """Create YOLO dataset YAML config."""
    config = {
        "path":  str(Path(train_path).parent.parent.resolve()),
        "train": train_path,
        "val":   val_path,
        "nc":    len(FASHIONPEDIA_CLASSES),
        "names": FASHIONPEDIA_CLASSES,
    }
    with open(output_path, "w") as f:
        yaml.dump(config, f, default_flow_style=False)
    print(f"✅ Dataset YAML created at {output_path}")


def train():
    """Main training function."""
    print("=" * 60)
    print("SmartDrobe Garment Detector Training")
    print("Model: YOLOv8n | Dataset: Fashionpedia + Open Images")
    print("=" * 60)

    # Load the pretrained YOLOv8n model
    model = YOLO(MODEL_SIZE)
    print(f"✅ Loaded {MODEL_SIZE} pretrained weights")

    # Train
    results = model.train(
        data=DATASET_YAML,
        epochs=EPOCHS,
        imgsz=IMG_SIZE,
        batch=BATCH_SIZE,
        device=DEVICE,
        project=PROJECT,
        name=NAME,
        patience=10,         # Early stopping
        save=True,
        exist_ok=True,
        augment=True,        # Mosaic, mixup, HSV augmentation
        degrees=10.0,        # Rotation augmentation
        flipud=0.0,          # Don't flip upside down (clothes have orientation)
        fliplr=0.5,          # Horizontal flip is fine
        mosaic=1.0,
        verbose=True,
    )

    print("\n" + "=" * 60)
    print("Training complete!")
    print(f"Best model: {PROJECT}/{NAME}/weights/best.pt")
    print(f"mAP50: {results.results_dict.get('metrics/mAP50(B)', 'N/A'):.3f}")
    print(f"mAP50-95: {results.results_dict.get('metrics/mAP50-95(B)', 'N/A'):.3f}")
    print("=" * 60)

    return results


def export_to_onnx():
    """Export best.pt to ONNX for production serving."""
    best_pt = f"{PROJECT}/{NAME}/weights/best.pt"
    if not os.path.exists(best_pt):
        print(f"❌ Best model not found at {best_pt}")
        return

    model = YOLO(best_pt)
    export_path = model.export(
        format="onnx",
        opset=12,
        simplify=True,
        imgsz=IMG_SIZE,
    )
    print(f"✅ ONNX model exported to: {export_path}")
    print("→ Copy garment_detector.onnx to backend/app/ml/weights/")


def validate():
    """Quick validation on val set."""
    best_pt = f"{PROJECT}/{NAME}/weights/best.pt"
    model = YOLO(best_pt)
    metrics = model.val(data=DATASET_YAML, device=DEVICE, split="val")
    print(f"Validation mAP50: {metrics.box.map50:.3f}")
    print(f"Validation mAP50-95: {metrics.box.map:.3f}")


if __name__ == "__main__":
    results = train()
    export_to_onnx()
    validate()
