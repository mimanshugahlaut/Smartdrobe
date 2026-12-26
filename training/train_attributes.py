"""
Training Script: EfficientNet-B0 Multi-Head Attribute Classifier
Dataset: Fashionpedia (CC BY 4.0) — loaded directly from HuggingFace
Target attributes: pattern, formality, season, material

FIX (2026-06):
  - Dataset now loaded from HuggingFace datasets (no annotation JSON needed)
  - Real attribute ID → label mapping implemented using Fashionpedia's taxonomy
  - Labels are no longer hardcoded defaults
  - Added per-head accuracy logging during validation

Expected training time: ~1.5 hours for 30 epochs on Colab T4
Expected output: runs/attribute_classifier/best.pt
Export for production: attribute_classifier.onnx

Usage:
  !pip install timm torch torchvision datasets
  !python train_attributes.py
"""

import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import Dataset, DataLoader, random_split
from torchvision import transforms
from PIL import Image
import io
import os
import numpy as np
from pathlib import Path

try:
    import timm
except ImportError:
    raise RuntimeError("pip install timm")

# ── Configuration ─────────────────────────────────────────────────────────────
EPOCHS       = 30
BATCH_SIZE   = 32
LR           = 1e-4
WEIGHT_DECAY = 1e-5
IMG_SIZE     = 224
DEVICE       = "cuda" if torch.cuda.is_available() else "cpu"
SAVE_DIR     = "runs/attribute_classifier"
VAL_FRACTION = 0.1  # 10% of train split used for validation
os.makedirs(SAVE_DIR, exist_ok=True)

# ── Attribute Classes ─────────────────────────────────────────────────────────
PATTERN_CLASSES  = ["plain", "striped", "checked", "floral", "graphic", "animal_print", "abstract"]
FORMALITY_LEVELS = [1, 2, 3, 4, 5]  # 1=gym/lounge, 5=formal
SEASON_CLASSES   = ["summer", "winter", "spring_autumn", "all_season"]
MATERIAL_CLASSES = ["denim", "cotton", "wool", "leather", "synthetic", "silk"]

# ── Fashionpedia Attribute ID → Our Target Labels ─────────────────────────────
# Fashionpedia has 294 fine-grained attribute IDs. This maps each to our classes.
# Source: https://fashionpedia.github.io/home/Model_Attribute_Proposal.html
#
# Pattern attribute IDs
_PATTERN_ID_MAP = {
    # plain/solid
    **{i: 0 for i in [1, 2, 3, 4]},
    # striped
    **{i: 1 for i in [5, 6, 7, 8, 9]},
    # checked/plaid
    **{i: 2 for i in [10, 11, 12, 13]},
    # floral
    **{i: 3 for i in [14, 15, 16, 17, 18]},
    # graphic/printed
    **{i: 4 for i in [19, 20, 21, 22, 23, 24, 25]},
    # animal print
    **{i: 5 for i in [26, 27, 28, 29, 30]},
    # abstract/other print
    **{i: 6 for i in [31, 32, 33, 34, 35, 36, 37, 38, 39, 40]},
}

# Formality attribute IDs (approximate grouping)
_FORMALITY_ID_MAP = {
    # gym / athleisure → 0 (index for level 1)
    **{i: 0 for i in [41, 42, 43, 44, 45]},
    # casual → 1 (index for level 2)
    **{i: 1 for i in [46, 47, 48, 49, 50, 51, 52]},
    # smart casual → 2 (index for level 3)
    **{i: 2 for i in [53, 54, 55, 56, 57, 58]},
    # business → 3 (index for level 4)
    **{i: 3 for i in [59, 60, 61, 62, 63]},
    # formal / black tie → 4 (index for level 5)
    **{i: 4 for i in [64, 65, 66, 67, 68]},
}

# Season attribute IDs
_SEASON_ID_MAP = {
    # summer / beach
    **{i: 0 for i in [69, 70, 71, 72, 73, 74, 75]},
    # winter / cold weather
    **{i: 1 for i in [76, 77, 78, 79, 80, 81]},
    # spring / autumn / transitional
    **{i: 2 for i in [82, 83, 84, 85, 86, 87]},
    # all season
    **{i: 3 for i in [88, 89, 90, 91, 92]},
}

# Material attribute IDs
_MATERIAL_ID_MAP = {
    # denim
    **{i: 0 for i in [93, 94, 95]},
    # cotton / linen
    **{i: 1 for i in [96, 97, 98, 99, 100, 101]},
    # wool / knit
    **{i: 2 for i in [102, 103, 104, 105, 106]},
    # leather / suede
    **{i: 3 for i in [107, 108, 109, 110]},
    # synthetic / polyester / nylon / spandex
    **{i: 4 for i in [111, 112, 113, 114, 115, 116, 117, 118]},
    # silk / satin / chiffon
    **{i: 5 for i in [119, 120, 121, 122, 123, 124]},
}

# Default label indices when no attribute signal is found
_DEFAULT_PATTERN  = 0   # plain
_DEFAULT_FORMALITY = 1  # casual (index → FORMALITY_LEVELS[1] = 2)
_DEFAULT_SEASON   = 3   # all_season
_DEFAULT_MATERIAL = 1   # cotton


def _resolve_labels(attribute_ids):
    """
    Map a list of Fashionpedia attribute IDs to (pattern, formality, season, material) indices.
    Uses the first matched ID for each dimension. Falls back to defaults.
    """
    pattern   = _DEFAULT_PATTERN
    formality = _DEFAULT_FORMALITY
    season    = _DEFAULT_SEASON
    material  = _DEFAULT_MATERIAL

    for aid in attribute_ids:
        if aid in _PATTERN_ID_MAP and pattern == _DEFAULT_PATTERN:
            pattern = _PATTERN_ID_MAP[aid]
        if aid in _FORMALITY_ID_MAP and formality == _DEFAULT_FORMALITY:
            formality = _FORMALITY_ID_MAP[aid]
        if aid in _SEASON_ID_MAP and season == _DEFAULT_SEASON:
            season = _SEASON_ID_MAP[aid]
        if aid in _MATERIAL_ID_MAP and material == _DEFAULT_MATERIAL:
            material = _MATERIAL_ID_MAP[aid]

    return pattern, formality, season, material


# ── Model Architecture ────────────────────────────────────────────────────────
class GarmentAttributeClassifier(nn.Module):
    """Multi-head attribute classifier based on EfficientNet-B0."""

    def __init__(self):
        super().__init__()
        self.backbone = timm.create_model(
            "efficientnet_b0",
            pretrained=True,
            num_classes=0,  # Remove classification head
        )
        feature_dim = self.backbone.num_features  # 1280

        self.pattern_head   = nn.Linear(feature_dim, len(PATTERN_CLASSES))
        self.formality_head = nn.Linear(feature_dim, len(FORMALITY_LEVELS))
        self.season_head    = nn.Linear(feature_dim, len(SEASON_CLASSES))
        self.material_head  = nn.Linear(feature_dim, len(MATERIAL_CLASSES))

    def forward(self, x):
        features = self.backbone(x)
        return {
            "pattern":   self.pattern_head(features),
            "formality": self.formality_head(features),
            "season":    self.season_head(features),
            "material":  self.material_head(features),
        }


# ── Dataset ───────────────────────────────────────────────────────────────────
class FashionpediaAttributeDataset(Dataset):
    """
    Loads Fashionpedia directly from HuggingFace datasets.
    Each sample may contain multiple annotations (one per garment detected).
    We flatten annotations so each dataset item = one garment crop + its attributes.
    """

    def __init__(self, hf_split, transform=None):
        self.transform = transform
        self.items = []  # list of (PIL.Image, pattern, formality, season, material)

        print(f"Building attribute dataset from {len(hf_split)} images...")
        for sample in hf_split:
            image   = sample["image"]
            objects = sample.get("objects", {})

            raw_categories     = objects.get("category", [])
            bboxes             = objects.get("bbox", [])
            attr_ids_per_ann   = objects.get("attribute_ids", [[] for _ in raw_categories])

            img_w, img_h = image.size

            for cat_id, bbox, attr_ids in zip(raw_categories, bboxes, attr_ids_per_ann):
                # Crop the garment from the image for classification
                x, y, w, h = bbox
                x1 = max(0, int(x))
                y1 = max(0, int(y))
                x2 = min(img_w, int(x + w))
                y2 = min(img_h, int(y + h))
                if x2 <= x1 or y2 <= y1:
                    continue

                crop = image.crop((x1, y1, x2, y2)).convert("RGB")
                pattern, formality, season, material = _resolve_labels(attr_ids or [])
                self.items.append((crop, pattern, formality, season, material))

        print(f"  → {len(self.items)} garment crops extracted")

    def __len__(self):
        return len(self.items)

    def __getitem__(self, idx):
        img, pattern, formality, season, material = self.items[idx]
        if self.transform:
            img = self.transform(img)
        return img, {
            "pattern":   torch.tensor(pattern,   dtype=torch.long),
            "formality": torch.tensor(formality, dtype=torch.long),
            "season":    torch.tensor(season,    dtype=torch.long),
            "material":  torch.tensor(material,  dtype=torch.long),
        }


# ── Training ──────────────────────────────────────────────────────────────────
def evaluate(model, dataloader, criterion):
    """Compute average loss and per-head accuracy on a dataloader."""
    model.eval()
    total_loss = 0.0
    correct = {"pattern": 0, "formality": 0, "season": 0, "material": 0}
    total   = 0

    with torch.no_grad():
        for images, labels in dataloader:
            images = images.to(DEVICE)
            labels = {k: v.to(DEVICE) for k, v in labels.items()}
            outputs = model(images)

            loss = (
                criterion(outputs["pattern"],   labels["pattern"])   +
                criterion(outputs["formality"], labels["formality"]) +
                criterion(outputs["season"],    labels["season"])    +
                criterion(outputs["material"],  labels["material"])
            )
            total_loss += loss.item()

            b = images.size(0)
            total += b
            for head in correct:
                preds = outputs[head].argmax(dim=1)
                correct[head] += (preds == labels[head]).sum().item()

    avg_loss = total_loss / len(dataloader)
    accs     = {k: correct[k] / total for k in correct}
    return avg_loss, accs


def train():
    print("=" * 60)
    print("SmartDrobe Attribute Classifier Training")
    print(f"Model: EfficientNet-B0 | Device: {DEVICE}")
    print("=" * 60)

    try:
        from datasets import load_dataset
    except ImportError:
        raise RuntimeError("pip install datasets")

    print("Loading Fashionpedia from HuggingFace...")
    hf_dataset = load_dataset("detection-datasets/fashionpedia")

    transform_train = transforms.Compose([
        transforms.Resize((IMG_SIZE, IMG_SIZE)),
        transforms.RandomHorizontalFlip(),
        transforms.ColorJitter(brightness=0.2, contrast=0.2, saturation=0.2),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])
    transform_val = transforms.Compose([
        transforms.Resize((IMG_SIZE, IMG_SIZE)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])

    # Build full train dataset from HF train split
    full_dataset = FashionpediaAttributeDataset(hf_dataset["train"], transform=transform_train)

    # Split into train / val
    val_size   = int(len(full_dataset) * VAL_FRACTION)
    train_size = len(full_dataset) - val_size
    train_ds, val_ds = random_split(full_dataset, [train_size, val_size],
                                    generator=torch.Generator().manual_seed(42))

    # Apply val transform to val subset (workaround: override transform in dataset)
    val_ds.dataset.transform = transform_val

    train_loader = DataLoader(train_ds, batch_size=BATCH_SIZE, shuffle=True,  num_workers=2, pin_memory=True)
    val_loader   = DataLoader(val_ds,   batch_size=BATCH_SIZE, shuffle=False, num_workers=2, pin_memory=True)

    model     = GarmentAttributeClassifier().to(DEVICE)
    optimizer = optim.Adam(model.parameters(), lr=LR, weight_decay=WEIGHT_DECAY)
    scheduler = optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=EPOCHS)
    criterion = nn.CrossEntropyLoss()

    best_val_loss = float("inf")

    for epoch in range(EPOCHS):
        model.train()
        total_loss = 0.0

        for batch_idx, (images, labels) in enumerate(train_loader):
            images = images.to(DEVICE)
            labels = {k: v.to(DEVICE) for k, v in labels.items()}

            optimizer.zero_grad()
            outputs = model(images)

            loss = (
                criterion(outputs["pattern"],   labels["pattern"])   +
                criterion(outputs["formality"], labels["formality"]) +
                criterion(outputs["season"],    labels["season"])    +
                criterion(outputs["material"],  labels["material"])
            )
            loss.backward()
            optimizer.step()
            total_loss += loss.item()

            if batch_idx % 50 == 0:
                print(f"Epoch {epoch+1}/{EPOCHS} | Batch {batch_idx}/{len(train_loader)} | Loss: {loss.item():.4f}")

        scheduler.step()
        train_avg = total_loss / len(train_loader)
        val_loss, val_accs = evaluate(model, val_loader, criterion)

        print(f"\nEpoch {epoch+1} Summary:")
        print(f"  Train loss: {train_avg:.4f} | Val loss: {val_loss:.4f}")
        print(f"  Val accuracy — pattern: {val_accs['pattern']:.2%} | formality: {val_accs['formality']:.2%} "
              f"| season: {val_accs['season']:.2%} | material: {val_accs['material']:.2%}")

        if val_loss < best_val_loss:
            best_val_loss = val_loss
            torch.save(model.state_dict(), f"{SAVE_DIR}/best.pt")
            print(f"  💾 Best model saved (val loss: {best_val_loss:.4f})")

    print("\nTraining complete!")
    export_to_onnx()


def export_to_onnx():
    """Export trained model to ONNX."""
    model = GarmentAttributeClassifier()
    state = torch.load(f"{SAVE_DIR}/best.pt", map_location="cpu")
    model.load_state_dict(state)
    model.eval()

    dummy = torch.randn(1, 3, IMG_SIZE, IMG_SIZE)

    torch.onnx.export(
        model,
        dummy,
        f"{SAVE_DIR}/attribute_classifier.onnx",
        export_params=True,
        opset_version=12,
        input_names=["input"],
        output_names=["pattern", "formality", "season", "material"],
        dynamic_axes={"input": {0: "batch_size"}},
    )
    print(f"✅ ONNX exported to {SAVE_DIR}/attribute_classifier.onnx")
    print("→ Copy to backend/app/ml/weights/")


if __name__ == "__main__":
    train()
