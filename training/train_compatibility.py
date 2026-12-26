"""
Training Script: MobileNetV3 Siamese Outfit Compatibility Model
Dataset: Fashionpedia crops (synthetic positive/negative pairs) — no Polyvore needed

Architecture: MobileNetV3-Small item encoder + compatibility scorer head
Training objective: Binary classification (outfit compatible = 1, not = 0)
Positive:Negative ratio: 1:3 (hard negatives from same garment-type shuffling)

FIX (2026-06):
  - Replaced Polyvore dependency with synthetic pair generation from Fashionpedia
  - Positive pairs: same-image crops (items that appear together naturally)
  - Negative pairs: cross-image random crops (items that don't belong together)
  - ONNX export now covers the FULL model (encoder + scorer head), not just encoder
  - Backend inference updated to match single-forward-pass ONNX

Expected training time: ~2 hours on Colab T4
Expected output: runs/compatibility_model/best.pt
Export for production: compatibility_model.onnx

Usage:
  !pip install timm torch torchvision datasets
  !python train_compatibility.py
"""

import torch
import torch.nn as nn
import torch.nn.functional as F
import torch.optim as optim
from torch.utils.data import Dataset, DataLoader
from torchvision import transforms
from PIL import Image
import os
import random
import numpy as np

try:
    import timm
except ImportError:
    raise RuntimeError("pip install timm")

# ── Configuration ─────────────────────────────────────────────────────────────
EPOCHS       = 30
BATCH_SIZE   = 32
LR           = 1e-4
IMG_SIZE     = 224
MAX_ITEMS    = 4      # Max garments per outfit
NEG_RATIO    = 3      # Negative pairs per positive
MAX_IMAGES   = 15000  # Limit Fashionpedia images loaded (memory vs quality tradeoff)
DEVICE       = "cuda" if torch.cuda.is_available() else "cpu"
SAVE_DIR     = "runs/compatibility_model"
os.makedirs(SAVE_DIR, exist_ok=True)


# ── Model ─────────────────────────────────────────────────────────────────────
class ItemEncoder(nn.Module):
    """Encodes a single clothing item image into a normalized 128-dim embedding."""

    def __init__(self):
        super().__init__()
        self.backbone = timm.create_model(
            "mobilenetv3_small_100",
            pretrained=True,
            num_classes=0,
        )
        feat_dim = self.backbone.num_features  # 576

        self.projection = nn.Sequential(
            nn.Linear(feat_dim, 256),
            nn.ReLU(inplace=True),
            nn.Dropout(0.3),
            nn.Linear(256, 128),
        )

    def forward(self, x):
        features = self.backbone(x)
        embedding = self.projection(features)
        return F.normalize(embedding, dim=-1)


class OutfitCompatibilityModel(nn.Module):
    """
    Scores an outfit (stacked item images) as compatible (1) or not (0).
    Input: [B, MAX_ITEMS, 3, H, W] — batch of outfit item tensors
    Output: [B] compatibility scores in [0, 1]

    NOTE: For ONNX export, we export the full forward pass so the backend
    only needs a single inference call.
    """

    def __init__(self, max_items: int = MAX_ITEMS):
        super().__init__()
        self.max_items = max_items
        self.encoder   = ItemEncoder()
        self.scorer    = nn.Sequential(
            nn.Linear(128, 64),
            nn.ReLU(inplace=True),
            nn.Dropout(0.2),
            nn.Linear(64, 1),
            nn.Sigmoid(),
        )

    def forward(self, outfit_tensor):
        """
        outfit_tensor: [B, max_items, 3, H, W]
        Returns: [B] scores
        """
        B = outfit_tensor.size(0)
        # Reshape to [B * max_items, 3, H, W], encode, reshape back
        flat    = outfit_tensor.view(B * self.max_items, 3, IMG_SIZE, IMG_SIZE)
        embs    = self.encoder(flat)                        # [B*max_items, 128]
        embs    = embs.view(B, self.max_items, 128)         # [B, max_items, 128]
        outfit_emb = embs.mean(dim=1)                       # [B, 128] mean pooling
        scores  = self.scorer(outfit_emb).squeeze(-1)       # [B]
        return scores


# ── Dataset — Synthetic Pairs from Fashionpedia ───────────────────────────────
class SyntheticOutfitDataset(Dataset):
    """
    Generates compatible and incompatible outfit pairs from Fashionpedia images.

    Positive samples: crop groups from the SAME image (items co-occurring = likely compatible)
    Negative samples: crop groups mixing items from DIFFERENT images (random = likely incompatible)
    """

    def __init__(self, hf_split, max_images: int = MAX_IMAGES, transform=None):
        self.transform  = transform
        self.max_items  = MAX_ITEMS
        self.img_crops  = []  # list of lists of PIL crops per image

        print(f"Building compatibility dataset from {min(max_images, len(hf_split))} images...")
        for sample in list(hf_split)[:max_images]:
            image   = sample["image"].convert("RGB")
            objects = sample.get("objects", {})
            bboxes  = objects.get("bbox", [])

            crops = []
            img_w, img_h = image.size
            for bbox in bboxes:
                x, y, w, h = bbox
                x1, y1 = max(0, int(x)), max(0, int(y))
                x2, y2 = min(img_w, int(x + w)), min(img_h, int(y + h))
                if x2 - x1 < 20 or y2 - y1 < 20:
                    continue
                crop = image.crop((x1, y1, x2, y2))
                crops.append(crop)

            if len(crops) >= 2:
                self.img_crops.append(crops)

        # Build (outfit_crops, label) samples
        self.samples = []

        for crops in self.img_crops:
            # Positive: take up to MAX_ITEMS crops from same image
            pos_crops = crops[:self.max_items]
            while len(pos_crops) < self.max_items:
                pos_crops = pos_crops + [random.choice(crops)]
            self.samples.append((pos_crops[:self.max_items], 1.0))

            # Negatives: pick one crop from this image + crops from random OTHER images
            for _ in range(NEG_RATIO):
                neg_crops = [random.choice(crops)]
                while len(neg_crops) < self.max_items:
                    other_img_crops = random.choice(self.img_crops)
                    if other_img_crops is not crops:
                        neg_crops.append(random.choice(other_img_crops))
                self.samples.append((neg_crops[:self.max_items], 0.0))

        random.shuffle(self.samples)
        print(f"  → {len(self.samples)} outfit samples "
              f"({sum(1 for _, l in self.samples if l == 1.0)} positive, "
              f"{sum(1 for _, l in self.samples if l == 0.0)} negative)")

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

        # Stack into [MAX_ITEMS, 3, H, W]
        outfit_tensor = torch.stack(tensors, dim=0)
        return outfit_tensor, torch.tensor(label, dtype=torch.float32)


# ── Training ──────────────────────────────────────────────────────────────────
def train():
    print("=" * 60)
    print("SmartDrobe Compatibility Model Training")
    print(f"Model: MobileNetV3 Siamese | Device: {DEVICE}")
    print("Dataset: Synthetic Fashionpedia pairs (no Polyvore needed)")
    print("=" * 60)

    try:
        from datasets import load_dataset
    except ImportError:
        raise RuntimeError("pip install datasets")

    print("Loading Fashionpedia from HuggingFace...")
    hf_dataset = load_dataset("detection-datasets/fashionpedia")

    transform = transforms.Compose([
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
        transforms.RandomHorizontalFlip(),
        transforms.ColorJitter(brightness=0.1, contrast=0.1),
    ])

    dataset    = SyntheticOutfitDataset(hf_dataset["train"], transform=transform)
    val_size   = max(int(len(dataset) * 0.1), 1)
    train_size = len(dataset) - val_size
    train_ds, val_ds = torch.utils.data.random_split(
        dataset, [train_size, val_size],
        generator=torch.Generator().manual_seed(42)
    )

    train_loader = DataLoader(train_ds, batch_size=BATCH_SIZE, shuffle=True,  num_workers=2, pin_memory=True)
    val_loader   = DataLoader(val_ds,   batch_size=BATCH_SIZE, shuffle=False, num_workers=2, pin_memory=True)

    model     = OutfitCompatibilityModel().to(DEVICE)
    optimizer = optim.Adam(model.parameters(), lr=LR, weight_decay=1e-5)
    scheduler = optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=EPOCHS)
    criterion = nn.BCELoss()

    best_val_loss = float("inf")

    for epoch in range(EPOCHS):
        model.train()
        total_loss = 0.0

        for batch_idx, (outfits, labels) in enumerate(train_loader):
            outfits = outfits.to(DEVICE)    # [B, MAX_ITEMS, 3, H, W]
            labels  = labels.to(DEVICE)

            optimizer.zero_grad()
            scores = model(outfits)
            loss   = criterion(scores, labels)
            loss.backward()
            optimizer.step()
            total_loss += loss.item()

            if batch_idx % 100 == 0:
                print(f"Epoch {epoch+1}/{EPOCHS} | Batch {batch_idx}/{len(train_loader)} | Loss: {loss.item():.4f}")

        scheduler.step()
        train_avg = total_loss / len(train_loader)

        # Validation
        model.eval()
        val_loss, correct, total = 0.0, 0, 0
        with torch.no_grad():
            for outfits, labels in val_loader:
                outfits, labels = outfits.to(DEVICE), labels.to(DEVICE)
                scores = model(outfits)
                val_loss += criterion(scores, labels).item()
                preds = (scores > 0.5).float()
                correct += (preds == labels).sum().item()
                total   += labels.size(0)

        val_avg = val_loss / len(val_loader)
        val_acc = correct / total
        print(f"Epoch {epoch+1} — Train loss: {train_avg:.4f} | Val loss: {val_avg:.4f} | Val acc: {val_acc:.2%}")

        if val_avg < best_val_loss:
            best_val_loss = val_avg
            torch.save(model.state_dict(), f"{SAVE_DIR}/best.pt")
            print(f"  💾 Best model saved (val loss: {best_val_loss:.4f})")

    print("\nTraining complete!")
    export_to_onnx()


def export_to_onnx():
    """
    Export FULL model (encoder + scorer) as a single ONNX.
    Input:  [B, MAX_ITEMS, 3, 224, 224]
    Output: [B] compatibility scores
    This allows a single ONNX forward pass in the backend.
    """
    model = OutfitCompatibilityModel()
    model.load_state_dict(torch.load(f"{SAVE_DIR}/best.pt", map_location="cpu"))
    model.eval()

    # Dummy input: batch of 1 outfit with MAX_ITEMS items
    dummy = torch.randn(1, MAX_ITEMS, 3, IMG_SIZE, IMG_SIZE)

    torch.onnx.export(
        model,
        dummy,
        f"{SAVE_DIR}/compatibility_model.onnx",
        opset_version=12,
        input_names=["outfit"],
        output_names=["score"],
        dynamic_axes={
            "outfit": {0: "batch_size"},
            "score":  {0: "batch_size"},
        },
    )
    print(f"✅ Full model ONNX exported to {SAVE_DIR}/compatibility_model.onnx")
    print(f"   Input:  [batch, {MAX_ITEMS}, 3, {IMG_SIZE}, {IMG_SIZE}]")
    print(f"   Output: [batch] scores in [0, 1]")
    print("→ Copy to backend/app/ml/weights/")


if __name__ == "__main__":
    train()
