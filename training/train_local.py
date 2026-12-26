"""
SmartDrobe — Local Training Script (CPU, Full Quality)
=======================================================
Trains all 3 ML models locally on CPU with full-quality settings for maximum accuracy.
Supports checkpoint/resume — stop anytime with Ctrl+C, restart to continue.

Models trained:
  1. YOLOv8n Garment Detector     → garment_detector.onnx
  2. EfficientNet-B0 Attributes   → attribute_classifier.onnx
  3. MobileNetV3 Compatibility    → compatibility_model.onnx

Usage:
  cd training
  pip install -r requirements.txt
  python train_local.py              # Train all 3
  python train_local.py --model 1    # Train only detector
  python train_local.py --model 2    # Train only attributes
  python train_local.py --model 3    # Train only compatibility
  python train_local.py --resume     # Resume from last checkpoint (auto-detected)

Resume behavior:
  - Detector (YOLO): Built-in resume via ultralytics (uses last.pt)
  - Attributes: Saves checkpoint every 5 epochs + on Ctrl+C. Resumes epoch, optimizer, scheduler.
  - Compatibility: Same as attributes.

After training, ONNX files are auto-copied to backend/app/ml/weights/
Then set USE_MOCK_MODELS=false in backend/.env
"""

import os
import sys
import csv
import time
import shutil
import random
import argparse
import signal
from pathlib import Path

import numpy as np
from PIL import Image
from tqdm import tqdm

# ── Paths ─────────────────────────────────────────────────────────────────────
SCRIPT_DIR   = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
BACKEND_WEIGHTS = PROJECT_ROOT / "backend" / "app" / "ml" / "weights"
DATA_DIR     = SCRIPT_DIR / "data"
RUNS_DIR     = SCRIPT_DIR / "runs"

# Force CPU — skip all GPU detection
DEVICE = "cpu"

# Checkpoint frequency (save every N epochs)
CHECKPOINT_EVERY = 5


# ══════════════════════════════════════════════════════════════════════════════
# STEP 0: DATA PREPARATION (Fashionpedia from HuggingFace → YOLO format)
# ══════════════════════════════════════════════════════════════════════════════

# Fashionpedia category ID → human-readable name
FASHIONPEDIA_ID_TO_NAME = {
    1:  "shirt, blouse", 2:  "top, t-shirt, sweatshirt", 3:  "sweater",
    4:  "cardigan", 5:  "jacket", 6:  "vest", 7:  "pants", 8:  "shorts",
    9:  "skirt", 10: "coat", 11: "dress", 12: "jumpsuit", 13: "cape",
    14: "glasses", 15: "hat", 16: "headband, head covering, hair accessory",
    17: "tie", 18: "glove", 19: "watch", 20: "belt", 21: "leg warmer",
    22: "tights, stockings", 23: "sock", 24: "shoe", 25: "bag, wallet",
    26: "scarf", 27: "umbrella", 28: "hood", 29: "collar", 30: "lapel",
    31: "epaulette", 32: "sleeve", 33: "pocket", 34: "neckline",
    35: "buckle", 36: "zipper", 37: "applique", 38: "bead", 39: "bow",
    40: "flower", 41: "fringe", 42: "ribbon", 43: "rivet", 44: "ruffle",
    45: "sequin", 46: "tassel",
}

# Fashionpedia category name → our 27-class YOLO index
CATEGORY_MAP = {
    "shirt, blouse": 0, "top, t-shirt, sweatshirt": 1, "sweater": 2,
    "cardigan": 2, "jacket": 3, "vest": 5, "pants": 8, "jeans": 9,
    "shorts": 10, "skirt": 7, "coat": 4, "dress": 6, "jumpsuit": 12,
    "cape": 13, "glasses": 14, "hat": 15,
    "headband, head covering, hair accessory": 25, "tie": 18, "glove": 17,
    "watch": 18, "belt": 18, "leg warmer": 19, "tights, stockings": 20,
    "sock": 16, "shoe": 21, "bag, wallet": 26, "scarf": 18,
    "umbrella": 26, "hood": 3, "collar": 0, "lapel": 3, "epaulette": 3,
    "sleeve": 0, "pocket": 0, "neckline": 0, "buckle": 18, "zipper": 18,
    "applique": 18, "bead": 18, "bow": 18, "flower": 18, "fringe": 18,
    "ribbon": 18, "rivet": 18, "ruffle": 18, "sequin": 18, "tassel": 18,
}

YOLO_CLASS_NAMES = [
    "shirt", "t-shirt", "sweater", "jacket", "coat", "vest",
    "dress", "skirt", "trousers", "jeans", "shorts", "leggings",
    "jumpsuit", "cape", "glasses", "hat", "sock", "glove", "belt",
    "leg_warmer", "tights", "shoe", "boot", "bra", "underwear",
    "headband", "bag",
]


def coco_to_yolo(bbox, img_w, img_h):
    """Convert COCO [x, y, w, h] to YOLO normalized [cx, cy, w, h]."""
    x, y, w, h = bbox
    cx = max(0.0, min(1.0, (x + w / 2) / img_w))
    cy = max(0.0, min(1.0, (y + h / 2) / img_h))
    wn = max(0.0, min(1.0, w / img_w))
    hn = max(0.0, min(1.0, h / img_h))
    return cx, cy, wn, hn


def prepare_data():
    """Download Fashionpedia from HuggingFace and convert to YOLO format."""
    output_base = DATA_DIR / "fashionpedia"
    check_file = output_base / "images" / "train"

    if check_file.exists() and len(list(check_file.glob("*.jpg"))) > 100:
        print("✅ Fashionpedia data already prepared, skipping download.")
        return True

    try:
        from datasets import load_dataset
    except ImportError:
        print("❌ Run: pip install datasets")
        return False

    print("=" * 60)
    print("STEP 0: Downloading & Preparing Fashionpedia Dataset")
    print("This downloads ~3.5 GB from HuggingFace (one-time)")
    print("=" * 60)

    hf_dataset = load_dataset("detection-datasets/fashionpedia")
    print(f"✅ Downloaded. Splits: {list(hf_dataset.keys())}")

    for split in ["train", "val"]:
        if split not in hf_dataset:
            continue

        images_dir = output_base / "images" / split
        labels_dir = output_base / "labels" / split
        attrs_dir  = output_base / "attributes" / split
        images_dir.mkdir(parents=True, exist_ok=True)
        labels_dir.mkdir(parents=True, exist_ok=True)
        attrs_dir.mkdir(parents=True, exist_ok=True)

        skipped = 0
        for idx, sample in enumerate(tqdm(hf_dataset[split], desc=f"Preparing {split}")):
            img_id  = sample.get("image_id", idx)
            image   = sample["image"]
            objects = sample.get("objects", {})
            img_w, img_h = image.size

            img_path = images_dir / f"{img_id:08d}.jpg"
            if not img_path.exists():
                image.convert("RGB").save(img_path, quality=90)

            raw_categories = objects.get("category", [])
            bboxes         = objects.get("bbox", [])
            attr_ids_list  = objects.get("attribute_ids", [[] for _ in raw_categories])

            yolo_lines  = []
            attr_records = []

            for ann_idx, (raw_cat, bbox) in enumerate(zip(raw_categories, bboxes)):
                if isinstance(raw_cat, int):
                    cat_name = FASHIONPEDIA_ID_TO_NAME.get(raw_cat)
                    if cat_name is None:
                        continue
                else:
                    cat_name = str(raw_cat)

                cls_idx = CATEGORY_MAP.get(cat_name)
                if cls_idx is None:
                    continue

                cx, cy, w, h = coco_to_yolo(bbox, img_w, img_h)
                if w > 0 and h > 0:
                    yolo_lines.append(f"{cls_idx} {cx:.6f} {cy:.6f} {w:.6f} {h:.6f}")
                    ann_attr = attr_ids_list[ann_idx] if ann_idx < len(attr_ids_list) else []
                    attr_records.append((cls_idx, ann_attr or []))

            if yolo_lines:
                (labels_dir / f"{img_id:08d}.txt").write_text("\n".join(yolo_lines))
                with open(attrs_dir / f"{img_id:08d}.csv", "w", newline="") as af:
                    writer = csv.writer(af)
                    for cls_idx, attr_ids in attr_records:
                        writer.writerow([cls_idx] + attr_ids)
            else:
                skipped += 1

        print(f"  {split}: {len(hf_dataset[split]) - skipped} images annotated, {skipped} skipped")

    print("✅ Data preparation complete!\n")
    return True


# ══════════════════════════════════════════════════════════════════════════════
# MODEL 1: YOLOv8n Garment Detector
# ══════════════════════════════════════════════════════════════════════════════

def train_detector(resume=False):
    """Train YOLOv8n garment detector on CPU. YOLO has built-in resume via last.pt."""
    import yaml
    from ultralytics import YOLO

    # ── Full-quality config (CPU) ──
    EPOCHS     = 50
    BATCH_SIZE = 16
    IMG_SIZE   = 640
    NAME       = "wardrobe_detector_v1"

    # Update dataset YAML with absolute path
    dataset_yaml = SCRIPT_DIR / "configs" / "fashion_dataset.yaml"
    with open(dataset_yaml, "r") as f:
        config = yaml.safe_load(f)

    config["path"] = str(DATA_DIR / "fashionpedia")
    config["train"] = "images/train"
    config["val"]   = "images/val"

    # Write updated YAML
    local_yaml = RUNS_DIR / "dataset_local.yaml"
    local_yaml.parent.mkdir(parents=True, exist_ok=True)
    with open(local_yaml, "w") as f:
        yaml.dump(config, f, default_flow_style=False)

    print("=" * 60)
    print("MODEL 1/3: YOLOv8n Garment Detector")
    print(f"Epochs: {EPOCHS} | Batch: {BATCH_SIZE} | ImgSize: {IMG_SIZE} | Device: CPU")

    # Check for resume
    last_pt = RUNS_DIR / NAME / "weights" / "last.pt"
    if resume and last_pt.exists():
        print(f"🔄 RESUMING from {last_pt}")
        model = YOLO(str(last_pt))
    else:
        if resume:
            print("⚠️  No checkpoint found, starting fresh")
        model = YOLO("yolov8n.pt")
        print("✅ Loaded YOLOv8n pretrained weights")

    print("=" * 60)

    results = model.train(
        data=str(local_yaml),
        epochs=EPOCHS,
        imgsz=IMG_SIZE,
        batch=BATCH_SIZE,
        device="cpu",
        project=str(RUNS_DIR),
        name=NAME,
        patience=10,
        save=True,
        save_period=CHECKPOINT_EVERY,   # Save checkpoint every N epochs
        exist_ok=True,
        resume=resume and last_pt.exists(),
        augment=True,
        degrees=10.0,
        flipud=0.0,
        fliplr=0.5,
        mosaic=1.0,
        verbose=True,
        workers=0,           # Windows compatibility
    )

    print(f"\n✅ Detector training complete!")
    best_pt = RUNS_DIR / NAME / "weights" / "best.pt"

    if best_pt.exists():
        # Export to ONNX
        best_model = YOLO(str(best_pt))
        export_path = best_model.export(
            format="onnx",
            opset=12,
            simplify=True,
            imgsz=IMG_SIZE,
        )
        print(f"✅ ONNX exported: {export_path}")

        # Copy to backend
        dest = BACKEND_WEIGHTS / "garment_detector.onnx"
        shutil.copy2(export_path, dest)
        print(f"✅ Copied to {dest}")
    else:
        print(f"⚠️  best.pt not found at {best_pt}")

    return results


# ══════════════════════════════════════════════════════════════════════════════
# MODEL 2: EfficientNet-B0 Attribute Classifier
# ══════════════════════════════════════════════════════════════════════════════

# Attribute ID mappings (from train_attributes.py)
_PATTERN_ID_MAP = {
    **{i: 0 for i in [1, 2, 3, 4]},
    **{i: 1 for i in [5, 6, 7, 8, 9]},
    **{i: 2 for i in [10, 11, 12, 13]},
    **{i: 3 for i in [14, 15, 16, 17, 18]},
    **{i: 4 for i in [19, 20, 21, 22, 23, 24, 25]},
    **{i: 5 for i in [26, 27, 28, 29, 30]},
    **{i: 6 for i in [31, 32, 33, 34, 35, 36, 37, 38, 39, 40]},
}
_FORMALITY_ID_MAP = {
    **{i: 0 for i in [41, 42, 43, 44, 45]},
    **{i: 1 for i in [46, 47, 48, 49, 50, 51, 52]},
    **{i: 2 for i in [53, 54, 55, 56, 57, 58]},
    **{i: 3 for i in [59, 60, 61, 62, 63]},
    **{i: 4 for i in [64, 65, 66, 67, 68]},
}
_SEASON_ID_MAP = {
    **{i: 0 for i in [69, 70, 71, 72, 73, 74, 75]},
    **{i: 1 for i in [76, 77, 78, 79, 80, 81]},
    **{i: 2 for i in [82, 83, 84, 85, 86, 87]},
    **{i: 3 for i in [88, 89, 90, 91, 92]},
}
_MATERIAL_ID_MAP = {
    **{i: 0 for i in [93, 94, 95]},
    **{i: 1 for i in [96, 97, 98, 99, 100, 101]},
    **{i: 2 for i in [102, 103, 104, 105, 106]},
    **{i: 3 for i in [107, 108, 109, 110]},
    **{i: 4 for i in [111, 112, 113, 114, 115, 116, 117, 118]},
    **{i: 5 for i in [119, 120, 121, 122, 123, 124]},
}

PATTERN_CLASSES  = ["plain", "striped", "checked", "floral", "graphic", "animal_print", "abstract"]
FORMALITY_LEVELS = [1, 2, 3, 4, 5]
SEASON_CLASSES   = ["summer", "winter", "spring_autumn", "all_season"]
MATERIAL_CLASSES = ["denim", "cotton", "wool", "leather", "synthetic", "silk"]


def _resolve_labels(attribute_ids):
    pattern, formality, season, material = 0, 1, 3, 1  # defaults
    for aid in attribute_ids:
        if aid in _PATTERN_ID_MAP and pattern == 0:
            pattern = _PATTERN_ID_MAP[aid]
        if aid in _FORMALITY_ID_MAP and formality == 1:
            formality = _FORMALITY_ID_MAP[aid]
        if aid in _SEASON_ID_MAP and season == 3:
            season = _SEASON_ID_MAP[aid]
        if aid in _MATERIAL_ID_MAP and material == 1:
            material = _MATERIAL_ID_MAP[aid]
    return pattern, formality, season, material


def _save_checkpoint(model, optimizer, scheduler, epoch, best_val_loss, path):
    """Save a full training checkpoint for resume."""
    import torch
    torch.save({
        "epoch": epoch,
        "model_state_dict": model.state_dict(),
        "optimizer_state_dict": optimizer.state_dict(),
        "scheduler_state_dict": scheduler.state_dict(),
        "best_val_loss": best_val_loss,
    }, str(path))
    print(f"  💾 Checkpoint saved → {path.name} (epoch {epoch+1})")


def _load_checkpoint(model, optimizer, scheduler, path):
    """Load a training checkpoint. Returns (start_epoch, best_val_loss)."""
    import torch
    ckpt = torch.load(str(path), map_location="cpu")
    model.load_state_dict(ckpt["model_state_dict"])
    optimizer.load_state_dict(ckpt["optimizer_state_dict"])
    scheduler.load_state_dict(ckpt["scheduler_state_dict"])
    epoch = ckpt["epoch"]
    best_val_loss = ckpt["best_val_loss"]
    print(f"  🔄 Resumed from checkpoint (epoch {epoch+1}, best val loss: {best_val_loss:.4f})")
    return epoch + 1, best_val_loss


def train_attributes(resume=False):
    """Train EfficientNet-B0 multi-head attribute classifier on CPU with checkpoint support."""
    import torch
    import torch.nn as nn
    import torch.optim as optim
    from torch.utils.data import Dataset, DataLoader, random_split
    from torchvision import transforms
    import timm

    # ── Full-quality config (CPU) ──
    EPOCHS     = 30
    BATCH_SIZE = 32
    LR         = 1e-4
    IMG_SIZE   = 224
    SAVE_DIR   = RUNS_DIR / "attribute_classifier"
    SAVE_DIR.mkdir(parents=True, exist_ok=True)
    CKPT_PATH  = SAVE_DIR / "checkpoint.pt"

    print("=" * 60)
    print("MODEL 2/3: EfficientNet-B0 Attribute Classifier")
    print(f"Epochs: {EPOCHS} | Batch: {BATCH_SIZE} | Device: CPU")
    print(f"Checkpoints saved every {CHECKPOINT_EVERY} epochs to {CKPT_PATH.name}")
    print("=" * 60)

    # ── Model ──
    class GarmentAttributeClassifier(nn.Module):
        def __init__(self):
            super().__init__()
            self.backbone = timm.create_model("efficientnet_b0", pretrained=True, num_classes=0)
            feat = self.backbone.num_features
            self.pattern_head   = nn.Linear(feat, len(PATTERN_CLASSES))
            self.formality_head = nn.Linear(feat, len(FORMALITY_LEVELS))
            self.season_head    = nn.Linear(feat, len(SEASON_CLASSES))
            self.material_head  = nn.Linear(feat, len(MATERIAL_CLASSES))

        def forward(self, x):
            f = self.backbone(x)
            return {
                "pattern":   self.pattern_head(f),
                "formality": self.formality_head(f),
                "season":    self.season_head(f),
                "material":  self.material_head(f),
            }

    # ── Dataset ──
    class AttrDataset(Dataset):
        def __init__(self, hf_split, transform=None, max_samples=999999):
            self.transform = transform
            self.items = []
            count = 0
            print(f"  Building attribute dataset (all available crops)...")
            for sample in hf_split:
                if count >= max_samples:
                    break
                image   = sample["image"]
                objects = sample.get("objects", {})
                bboxes  = objects.get("bbox", [])
                cats    = objects.get("category", [])
                attrs   = objects.get("attribute_ids", [[] for _ in cats])
                img_w, img_h = image.size

                for bbox, attr_ids in zip(bboxes, attrs):
                    if count >= max_samples:
                        break
                    x, y, w, h = bbox
                    x1, y1 = max(0, int(x)), max(0, int(y))
                    x2, y2 = min(img_w, int(x + w)), min(img_h, int(y + h))
                    if x2 <= x1 or y2 <= y1:
                        continue
                    crop = image.crop((x1, y1, x2, y2)).convert("RGB")
                    p, fo, s, m = _resolve_labels(attr_ids or [])
                    self.items.append((crop, p, fo, s, m))
                    count += 1

            print(f"  → {len(self.items)} garment crops extracted")

        def __len__(self):
            return len(self.items)

        def __getitem__(self, idx):
            img, p, fo, s, m = self.items[idx]
            if self.transform:
                img = self.transform(img)
            return img, {
                "pattern":   torch.tensor(p, dtype=torch.long),
                "formality": torch.tensor(fo, dtype=torch.long),
                "season":    torch.tensor(s, dtype=torch.long),
                "material":  torch.tensor(m, dtype=torch.long),
            }

    # ── Load data ──
    from datasets import load_dataset
    print("  Loading Fashionpedia from HuggingFace...")
    hf = load_dataset("detection-datasets/fashionpedia")

    transform_train = transforms.Compose([
        transforms.Resize((IMG_SIZE, IMG_SIZE)),
        transforms.RandomHorizontalFlip(),
        transforms.ColorJitter(brightness=0.2, contrast=0.2, saturation=0.2),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])
    transform_val = transforms.Compose([
        transforms.Resize((IMG_SIZE, IMG_SIZE)),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])

    full_ds = AttrDataset(hf["train"], transform=transform_train, max_samples=999999)
    val_size   = max(int(len(full_ds) * 0.1), 1)
    train_size = len(full_ds) - val_size
    train_ds, val_ds = random_split(full_ds, [train_size, val_size],
                                    generator=torch.Generator().manual_seed(42))

    train_loader = DataLoader(train_ds, batch_size=BATCH_SIZE, shuffle=True,  num_workers=0)
    val_loader   = DataLoader(val_ds,   batch_size=BATCH_SIZE, shuffle=False, num_workers=0)

    model     = GarmentAttributeClassifier()
    optimizer = optim.Adam(model.parameters(), lr=LR, weight_decay=1e-5)
    scheduler = optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=EPOCHS)
    criterion = nn.CrossEntropyLoss()

    start_epoch    = 0
    best_val_loss  = float("inf")

    # ── Resume from checkpoint ──
    if resume and CKPT_PATH.exists():
        start_epoch, best_val_loss = _load_checkpoint(model, optimizer, scheduler, CKPT_PATH)
        if start_epoch >= EPOCHS:
            print(f"  ✅ Already completed {EPOCHS} epochs. Skipping to export.")
            _export_attributes(GarmentAttributeClassifier, SAVE_DIR, IMG_SIZE)
            return
    elif resume:
        print("  ⚠️  No checkpoint found, starting fresh")

    # ── Graceful interrupt handler ──
    interrupted = False
    def _signal_handler(sig, frame):
        nonlocal interrupted
        interrupted = True
        print("\n\n  ⚠️  Ctrl+C detected! Saving checkpoint before exit...")

    original_handler = signal.getsignal(signal.SIGINT)
    signal.signal(signal.SIGINT, _signal_handler)

    try:
        for epoch in range(start_epoch, EPOCHS):
            if interrupted:
                _save_checkpoint(model, optimizer, scheduler, epoch - 1, best_val_loss, CKPT_PATH)
                print(f"  Run again with --resume to continue from epoch {epoch}.")
                return

            model.train()
            total_loss = 0.0
            for batch_idx, (images, labels) in enumerate(train_loader):
                if interrupted:
                    break

                optimizer.zero_grad()
                outputs = model(images)
                loss = (
                    criterion(outputs["pattern"],   labels["pattern"]) +
                    criterion(outputs["formality"], labels["formality"]) +
                    criterion(outputs["season"],    labels["season"]) +
                    criterion(outputs["material"],  labels["material"])
                )
                loss.backward()
                optimizer.step()
                total_loss += loss.item()
                if batch_idx % 25 == 0:
                    print(f"  Epoch {epoch+1}/{EPOCHS} | Batch {batch_idx}/{len(train_loader)} | Loss: {loss.item():.4f}")

            if interrupted:
                _save_checkpoint(model, optimizer, scheduler, epoch, best_val_loss, CKPT_PATH)
                print(f"  Run again with --resume to continue from epoch {epoch + 1}.")
                return

            scheduler.step()

            # Validation
            model.eval()
            val_loss = 0.0
            correct = {"pattern": 0, "formality": 0, "season": 0, "material": 0}
            total = 0
            with torch.no_grad():
                for images, labels in val_loader:
                    outputs = model(images)
                    loss = (
                        criterion(outputs["pattern"],   labels["pattern"]) +
                        criterion(outputs["formality"], labels["formality"]) +
                        criterion(outputs["season"],    labels["season"]) +
                        criterion(outputs["material"],  labels["material"])
                    )
                    val_loss += loss.item()
                    total += images.size(0)
                    for h in correct:
                        correct[h] += (outputs[h].argmax(1) == labels[h]).sum().item()

            val_avg = val_loss / len(val_loader)
            accs = {k: correct[k] / total for k in correct}
            print(f"  Epoch {epoch+1} — Val loss: {val_avg:.4f} | "
                  f"pattern: {accs['pattern']:.1%} | formality: {accs['formality']:.1%} | "
                  f"season: {accs['season']:.1%} | material: {accs['material']:.1%}")

            if val_avg < best_val_loss:
                best_val_loss = val_avg
                torch.save(model.state_dict(), str(SAVE_DIR / "best.pt"))
                print(f"  💾 Best model saved (val loss: {best_val_loss:.4f})")

            # Periodic checkpoint
            if (epoch + 1) % CHECKPOINT_EVERY == 0:
                _save_checkpoint(model, optimizer, scheduler, epoch, best_val_loss, CKPT_PATH)

        # Final checkpoint (marks training complete)
        _save_checkpoint(model, optimizer, scheduler, EPOCHS - 1, best_val_loss, CKPT_PATH)

    finally:
        signal.signal(signal.SIGINT, original_handler)

    # ── Export to ONNX ──
    _export_attributes(GarmentAttributeClassifier, SAVE_DIR, IMG_SIZE)


def _export_attributes(ModelClass, save_dir, img_size):
    """Export attribute classifier to ONNX and copy to backend."""
    import torch

    best_path = save_dir / "best.pt"
    if not best_path.exists():
        print(f"  ⚠️  No best.pt found at {best_path}, skipping export")
        return

    model = ModelClass()
    model.load_state_dict(torch.load(str(best_path), map_location="cpu"))
    model.eval()

    onnx_path = str(save_dir / "attribute_classifier.onnx")
    torch.onnx.export(
        model, torch.randn(1, 3, img_size, img_size), onnx_path,
        export_params=True, opset_version=12,
        input_names=["input"],
        output_names=["pattern", "formality", "season", "material"],
        dynamic_axes={"input": {0: "batch_size"}},
    )
    print(f"✅ ONNX exported: {onnx_path}")

    dest = BACKEND_WEIGHTS / "attribute_classifier.onnx"
    shutil.copy2(onnx_path, dest)
    print(f"✅ Copied to {dest}")


# ══════════════════════════════════════════════════════════════════════════════
# MODEL 3: MobileNetV3 Outfit Compatibility
# ══════════════════════════════════════════════════════════════════════════════

def train_compatibility(resume=False):
    """Train MobileNetV3 Siamese compatibility model on CPU with checkpoint support."""
    import torch
    import torch.nn as nn
    import torch.nn.functional as F
    import torch.optim as optim
    from torch.utils.data import Dataset, DataLoader
    from torchvision import transforms
    import timm

    # ── Full-quality config (CPU) ──
    EPOCHS     = 30
    BATCH_SIZE = 16
    LR         = 1e-4
    IMG_SIZE   = 224
    MAX_ITEMS  = 4
    NEG_RATIO  = 3
    MAX_IMAGES = 15000
    SAVE_DIR   = RUNS_DIR / "compatibility_model"
    SAVE_DIR.mkdir(parents=True, exist_ok=True)
    CKPT_PATH  = SAVE_DIR / "checkpoint.pt"

    print("=" * 60)
    print("MODEL 3/3: MobileNetV3 Outfit Compatibility")
    print(f"Epochs: {EPOCHS} | Batch: {BATCH_SIZE} | MaxImages: {MAX_IMAGES} | Device: CPU")
    print(f"Checkpoints saved every {CHECKPOINT_EVERY} epochs to {CKPT_PATH.name}")
    print("=" * 60)

    # ── Model ──
    class ItemEncoder(nn.Module):
        def __init__(self):
            super().__init__()
            self.backbone = timm.create_model("mobilenetv3_small_100", pretrained=True, num_classes=0)
            feat = self.backbone.num_features
            self.projection = nn.Sequential(
                nn.Linear(feat, 256), nn.ReLU(inplace=True),
                nn.Dropout(0.3), nn.Linear(256, 128),
            )
        def forward(self, x):
            return F.normalize(self.projection(self.backbone(x)), dim=-1)

    class OutfitCompatibilityModel(nn.Module):
        def __init__(self):
            super().__init__()
            self.max_items = MAX_ITEMS
            self.encoder = ItemEncoder()
            self.scorer = nn.Sequential(
                nn.Linear(128, 64), nn.ReLU(inplace=True),
                nn.Dropout(0.2), nn.Linear(64, 1), nn.Sigmoid(),
            )
        def forward(self, outfit):
            B = outfit.size(0)
            flat = outfit.view(B * self.max_items, 3, IMG_SIZE, IMG_SIZE)
            embs = self.encoder(flat).view(B, self.max_items, 128)
            return self.scorer(embs.mean(dim=1)).squeeze(-1)

    # ── Dataset ──
    class SyntheticOutfitDataset(Dataset):
        def __init__(self, hf_split, max_images, transform=None):
            self.transform = transform
            self.samples = []
            img_crops = []

            print(f"  Building outfit pairs from {max_images} images...")
            for sample in list(hf_split)[:max_images]:
                image  = sample["image"].convert("RGB")
                bboxes = sample.get("objects", {}).get("bbox", [])
                img_w, img_h = image.size
                crops = []
                for bbox in bboxes:
                    x, y, w, h = bbox
                    x1, y1 = max(0, int(x)), max(0, int(y))
                    x2, y2 = min(img_w, int(x + w)), min(img_h, int(y + h))
                    if x2 - x1 >= 20 and y2 - y1 >= 20:
                        crops.append(image.crop((x1, y1, x2, y2)))
                if len(crops) >= 2:
                    img_crops.append(crops)

            for crops in img_crops:
                # Positive: items from same image
                pos = crops[:MAX_ITEMS]
                while len(pos) < MAX_ITEMS:
                    pos.append(random.choice(crops))
                self.samples.append((pos[:MAX_ITEMS], 1.0))
                # Negatives: mix from different images
                for _ in range(NEG_RATIO):
                    neg = [random.choice(crops)]
                    while len(neg) < MAX_ITEMS:
                        other = random.choice(img_crops)
                        if other is not crops:
                            neg.append(random.choice(other))
                    self.samples.append((neg[:MAX_ITEMS], 0.0))

            random.shuffle(self.samples)
            pos_count = sum(1 for _, l in self.samples if l == 1.0)
            print(f"  → {len(self.samples)} samples ({pos_count} pos, {len(self.samples)-pos_count} neg)")

        def __len__(self):
            return len(self.samples)

        def __getitem__(self, idx):
            crops, label = self.samples[idx]
            tensors = []
            for crop in crops:
                img = crop.resize((IMG_SIZE, IMG_SIZE))
                if self.transform:
                    img = self.transform(img)
                tensors.append(img)
            return torch.stack(tensors), torch.tensor(label, dtype=torch.float32)

    # ── Load data ──
    from datasets import load_dataset
    print("  Loading Fashionpedia from HuggingFace...")
    hf = load_dataset("detection-datasets/fashionpedia")

    transform = transforms.Compose([
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
        transforms.RandomHorizontalFlip(),
        transforms.ColorJitter(brightness=0.1, contrast=0.1),
    ])

    dataset = SyntheticOutfitDataset(hf["train"], MAX_IMAGES, transform=transform)
    val_size   = max(int(len(dataset) * 0.1), 1)
    train_size = len(dataset) - val_size
    train_ds, val_ds = torch.utils.data.random_split(
        dataset, [train_size, val_size], generator=torch.Generator().manual_seed(42)
    )

    train_loader = DataLoader(train_ds, batch_size=BATCH_SIZE, shuffle=True,  num_workers=0)
    val_loader   = DataLoader(val_ds,   batch_size=BATCH_SIZE, shuffle=False, num_workers=0)

    model     = OutfitCompatibilityModel()
    optimizer = optim.Adam(model.parameters(), lr=LR, weight_decay=1e-5)
    scheduler = optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=EPOCHS)
    criterion = nn.BCELoss()

    start_epoch   = 0
    best_val_loss = float("inf")

    # ── Resume from checkpoint ──
    if resume and CKPT_PATH.exists():
        start_epoch, best_val_loss = _load_checkpoint(model, optimizer, scheduler, CKPT_PATH)
        if start_epoch >= EPOCHS:
            print(f"  ✅ Already completed {EPOCHS} epochs. Skipping to export.")
            _export_compatibility(OutfitCompatibilityModel, SAVE_DIR, MAX_ITEMS, IMG_SIZE)
            return
    elif resume:
        print("  ⚠️  No checkpoint found, starting fresh")

    # ── Graceful interrupt handler ──
    interrupted = False
    def _signal_handler(sig, frame):
        nonlocal interrupted
        interrupted = True
        print("\n\n  ⚠️  Ctrl+C detected! Saving checkpoint before exit...")

    original_handler = signal.getsignal(signal.SIGINT)
    signal.signal(signal.SIGINT, _signal_handler)

    try:
        for epoch in range(start_epoch, EPOCHS):
            if interrupted:
                _save_checkpoint(model, optimizer, scheduler, epoch - 1, best_val_loss, CKPT_PATH)
                print(f"  Run again with --resume to continue from epoch {epoch}.")
                return

            model.train()
            total_loss = 0.0
            for batch_idx, (outfits, labels) in enumerate(train_loader):
                if interrupted:
                    break

                optimizer.zero_grad()
                scores = model(outfits)
                loss = criterion(scores, labels)
                loss.backward()
                optimizer.step()
                total_loss += loss.item()
                if batch_idx % 50 == 0:
                    print(f"  Epoch {epoch+1}/{EPOCHS} | Batch {batch_idx}/{len(train_loader)} | Loss: {loss.item():.4f}")

            if interrupted:
                _save_checkpoint(model, optimizer, scheduler, epoch, best_val_loss, CKPT_PATH)
                print(f"  Run again with --resume to continue from epoch {epoch + 1}.")
                return

            scheduler.step()

            # Validation
            model.eval()
            val_loss, correct, total = 0.0, 0, 0
            with torch.no_grad():
                for outfits, labels in val_loader:
                    scores = model(outfits)
                    val_loss += criterion(scores, labels).item()
                    correct += ((scores > 0.5).float() == labels).sum().item()
                    total += labels.size(0)

            val_avg = val_loss / len(val_loader)
            val_acc = correct / total
            print(f"  Epoch {epoch+1} — Val loss: {val_avg:.4f} | Val acc: {val_acc:.1%}")

            if val_avg < best_val_loss:
                best_val_loss = val_avg
                torch.save(model.state_dict(), str(SAVE_DIR / "best.pt"))
                print(f"  💾 Best model saved (val loss: {best_val_loss:.4f})")

            # Periodic checkpoint
            if (epoch + 1) % CHECKPOINT_EVERY == 0:
                _save_checkpoint(model, optimizer, scheduler, epoch, best_val_loss, CKPT_PATH)

        # Final checkpoint
        _save_checkpoint(model, optimizer, scheduler, EPOCHS - 1, best_val_loss, CKPT_PATH)

    finally:
        signal.signal(signal.SIGINT, original_handler)

    # ── Export to ONNX ──
    _export_compatibility(OutfitCompatibilityModel, SAVE_DIR, MAX_ITEMS, IMG_SIZE)


def _export_compatibility(ModelClass, save_dir, max_items, img_size):
    """Export compatibility model to ONNX and copy to backend."""
    import torch

    best_path = save_dir / "best.pt"
    if not best_path.exists():
        print(f"  ⚠️  No best.pt found at {best_path}, skipping export")
        return

    model = ModelClass()
    model.load_state_dict(torch.load(str(best_path), map_location="cpu"))
    model.eval()

    onnx_path = str(save_dir / "compatibility_model.onnx")
    dummy = torch.randn(1, max_items, 3, img_size, img_size)
    torch.onnx.export(
        model, dummy, onnx_path, opset_version=12,
        input_names=["outfit"], output_names=["score"],
        dynamic_axes={"outfit": {0: "batch_size"}, "score": {0: "batch_size"}},
    )
    print(f"✅ ONNX exported: {onnx_path}")

    dest = BACKEND_WEIGHTS / "compatibility_model.onnx"
    shutil.copy2(onnx_path, dest)
    print(f"✅ Copied to {dest}")


# ══════════════════════════════════════════════════════════════════════════════
# MAIN ORCHESTRATOR
# ══════════════════════════════════════════════════════════════════════════════

def main():
    parser = argparse.ArgumentParser(description="SmartDrobe Local Training (CPU)")
    parser.add_argument("--model", type=int, choices=[1, 2, 3], default=None,
                        help="Train a specific model: 1=detector, 2=attributes, 3=compatibility. "
                             "Default: train all 3.")
    parser.add_argument("--resume", action="store_true",
                        help="Resume training from last checkpoint")
    parser.add_argument("--skip-data", action="store_true",
                        help="Skip data preparation (if already done)")
    args = parser.parse_args()

    start = time.time()

    print("\n" + "█" * 60)
    print("  SmartDrobe — Local Model Training (CPU)")
    print("  Full-quality training on CPU. This will take many hours — be patient!")
    if args.resume:
        print("  🔄 RESUME MODE — will continue from last checkpoint")
    print("  💡 Press Ctrl+C to stop safely — progress will be saved!")
    print("█" * 60 + "\n")

    # Ensure backend weights dir exists
    BACKEND_WEIGHTS.mkdir(parents=True, exist_ok=True)

    # Step 0: Data prep (needed for detector)
    if not args.skip_data and (args.model is None or args.model == 1):
        if not prepare_data():
            print("❌ Data preparation failed. Aborting.")
            return

    # Train models
    try:
        if args.model is None or args.model == 1:
            t = time.time()
            train_detector(resume=args.resume)
            print(f"⏱️  Detector training took {(time.time()-t)/60:.1f} minutes\n")

        if args.model is None or args.model == 2:
            t = time.time()
            train_attributes(resume=args.resume)
            print(f"⏱️  Attributes training took {(time.time()-t)/60:.1f} minutes\n")

        if args.model is None or args.model == 3:
            t = time.time()
            train_compatibility(resume=args.resume)
            print(f"⏱️  Compatibility training took {(time.time()-t)/60:.1f} minutes\n")

    except KeyboardInterrupt:
        print("\n\n⚠️  Training interrupted. Checkpoints saved in runs/")
        print("  Run again with --resume to continue where you left off.")
        return

    elapsed = (time.time() - start) / 60
    print("\n" + "█" * 60)
    print(f"  ✅ ALL TRAINING COMPLETE — {elapsed:.1f} minutes total")
    print(f"  ONNX models copied to: {BACKEND_WEIGHTS}")
    print(f"")
    print(f"  Next step: Set USE_MOCK_MODELS=false in backend/.env")
    print("█" * 60 + "\n")


if __name__ == "__main__":
    main()
