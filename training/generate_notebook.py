#!/usr/bin/env python3
"""Generate SmartDrobe Colab training notebook with multi-account checkpoint/resume support."""
import json

cells = []

def md(cell_id, text):
    text = text.lstrip('\n')
    cells.append({
        "cell_type": "markdown", "id": cell_id, "metadata": {},
        "source": [line + '\n' for line in text.split('\n')]
    })

def code(cell_id, text):
    text = text.lstrip('\n')
    cells.append({
        "cell_type": "code", "execution_count": None, "id": cell_id,
        "metadata": {}, "outputs": [],
        "source": [line + '\n' for line in text.split('\n')]
    })


# ══════════════════════════════════════════════════════════════════════════════
# TITLE & INSTRUCTIONS
# ══════════════════════════════════════════════════════════════════════════════

md("title", """# 🧠 SmartDrobe — Full ML Training Pipeline (Multi-Account Support)

**This notebook trains all 3 ML models and exports them as ONNX files ready for the backend.**

| Step | Model | Time (T4) | Output |
|------|-------|-----------|--------|
| 1 | YOLOv8n Garment Detector | ~2h | `garment_detector.onnx` |
| 2 | EfficientNet-B0 Attribute Classifier | ~1.5h | `attribute_classifier.onnx` |
| 3 | MobileNetV3 Compatibility Scorer | ~2h | `compatibility_model.onnx` |

**Total: ~5.5h** — Split across two Colab accounts to avoid GPU quota limits!

---
### 🔄 Multi-Account Training Workflow

You can split training across **two Google accounts** to work around Colab GPU time limits:

| Step | What To Do |
|------|-----------|
| 1 | **Account 1**: Run all setup cells → Start training → When done or quota expires, run the "💾 Save to Drive" cell |
| 2 | **Share Drive**: Go to Google Drive → Right-click `smartdrobe_training` → Share → Add your 2nd account as Editor |
| 3 | **Account 2**: Run all setup cells → Set `RESUME = True` in the training cell → Run training (it continues from checkpoint) |
| 4 | Repeat until all 3 models are fully trained and exported |

### ⚡ Before You Start
1. `Runtime → Change runtime type → T4 GPU`
2. **Always run ALL setup cells first** (GPU check, install, mount drive, setup dirs, write YAML)
3. When switching accounts, change `RESUME = False` to `RESUME = True` in the training cell
4. Data prep (Step 1) must be re-run on each new runtime — it downloads from HuggingFace""")


# ══════════════════════════════════════════════════════════════════════════════
# SETUP CELLS
# ══════════════════════════════════════════════════════════════════════════════

md("setup-header", """## 🔧 Setup — Install Dependencies & Mount Drive
> ⚠️ **Run ALL setup cells on EVERY new runtime (both accounts)**""")

code("check-gpu", """# Verify GPU is available
import subprocess
result = subprocess.run(['nvidia-smi'], capture_output=True, text=True)
if result.returncode == 0:
    print('✅ GPU available')
    print(result.stdout[:500])
else:
    print('❌ No GPU detected! Go to Runtime → Change runtime type → T4 GPU')
    raise RuntimeError('GPU required')""")

code("install-deps", """# Install all dependencies
!pip install -q ultralytics datasets timm torch torchvision pillow tqdm
print('✅ Dependencies installed')""")

code("mount-drive", """# Mount Google Drive to persist outputs (checkpoints & final models)
from google.colab import drive
drive.mount('/content/drive')

import os
DRIVE_OUTPUT = '/content/drive/MyDrive/smartdrobe_training'
os.makedirs(DRIVE_OUTPUT, exist_ok=True)
print(f'✅ Drive mounted — outputs saved to: {DRIVE_OUTPUT}')""")

md("multi-account-setup", """## ⚠️ Multi-Account Drive Sharing (One-Time Setup)

**On Account 1** (after your first training run):
1. Go to [Google Drive](https://drive.google.com)
2. Right-click the `smartdrobe_training` folder → **Share**
3. Add `gahlautmimanshu@gmail.com` as **Editor**
4. Click **Send**

**On Account 2** (before resuming):
1. Go to [Google Drive](https://drive.google.com) → **Shared with me**
2. Right-click `smartdrobe_training` → **Add shortcut to Drive** → Select **My Drive**
3. Now mount Drive in Colab — the path `/content/drive/MyDrive/smartdrobe_training` will work!""")

code("setup-workdir", """import os
os.makedirs('/content/smartdrobe/training/configs', exist_ok=True)
os.makedirs('/content/smartdrobe/training/data_prep', exist_ok=True)
os.makedirs('/content/smartdrobe/data', exist_ok=True)
os.chdir('/content/smartdrobe/training')
print('Working directory:', os.getcwd())""")

code("write-yaml", """%%writefile /content/smartdrobe/training/configs/fashion_dataset.yaml
# YOLOv8 Dataset Configuration — SmartDrobe Garment Detector
# Fashionpedia (CC BY 4.0)

path:  /content/smartdrobe/data
train: fashionpedia/images/train
val:   fashionpedia/images/val

nc: 27

names:
  0: shirt
  1: t-shirt
  2: sweater
  3: jacket
  4: coat
  5: vest
  6: dress
  7: skirt
  8: trousers
  9: jeans
  10: shorts
  11: leggings
  12: jumpsuit
  13: cape
  14: glasses
  15: hat
  16: sock
  17: glove
  18: belt
  19: leg_warmer
  20: tights
  21: shoe
  22: boot
  23: bra
  24: underwear
  25: headband
  26: bag""")


# ══════════════════════════════════════════════════════════════════════════════
# STEP 1: DATA PREPARATION
# ══════════════════════════════════════════════════════════════════════════════

md("step1-header", """---
## 📦 Step 1 — Prepare Fashionpedia Data
Downloads ~3.5 GB from HuggingFace and converts to YOLO format.
**Expected time: 25–40 min** (most of that is downloading).

> ⚠️ Must be re-run on every new Colab runtime (both accounts) — the data lives in the runtime, not on Drive.""")

code("prepare-data", """from pathlib import Path
from PIL import Image
from tqdm import tqdm
import csv

OUTPUT_DIR = Path('/content/smartdrobe/data/fashionpedia')

FASHIONPEDIA_ID_TO_NAME = {
    1: 'shirt, blouse', 2: 'top, t-shirt, sweatshirt', 3: 'sweater',
    4: 'cardigan', 5: 'jacket', 6: 'vest', 7: 'pants', 8: 'shorts',
    9: 'skirt', 10: 'coat', 11: 'dress', 12: 'jumpsuit', 13: 'cape',
    14: 'glasses', 15: 'hat', 16: 'headband, head covering, hair accessory',
    17: 'tie', 18: 'glove', 19: 'watch', 20: 'belt', 21: 'leg warmer',
    22: 'tights, stockings', 23: 'sock', 24: 'shoe', 25: 'bag, wallet',
    26: 'scarf', 27: 'umbrella', 28: 'hood', 29: 'collar', 30: 'lapel',
    31: 'epaulette', 32: 'sleeve', 33: 'pocket', 34: 'neckline', 35: 'buckle',
    36: 'zipper', 37: 'applique', 38: 'bead', 39: 'bow', 40: 'flower',
    41: 'fringe', 42: 'ribbon', 43: 'rivet', 44: 'ruffle', 45: 'sequin', 46: 'tassel',
}

CATEGORY_MAP = {
    'shirt, blouse': 0, 'top, t-shirt, sweatshirt': 1, 'sweater': 2,
    'cardigan': 2, 'jacket': 3, 'vest': 5, 'pants': 8, 'jeans': 9,
    'shorts': 10, 'skirt': 7, 'coat': 4, 'dress': 6, 'jumpsuit': 12,
    'cape': 13, 'glasses': 14, 'hat': 15,
    'headband, head covering, hair accessory': 25,
    'tie': 18, 'glove': 17, 'watch': 18, 'belt': 18, 'leg warmer': 19,
    'tights, stockings': 20, 'sock': 16, 'shoe': 21, 'bag, wallet': 26,
    'scarf': 18, 'umbrella': 26, 'hood': 3, 'collar': 0, 'lapel': 3,
    'epaulette': 3, 'sleeve': 0, 'pocket': 0, 'neckline': 0, 'buckle': 18,
    'zipper': 18, 'applique': 18, 'bead': 18, 'bow': 18, 'flower': 18,
    'fringe': 18, 'ribbon': 18, 'rivet': 18, 'ruffle': 18, 'sequin': 18, 'tassel': 18,
}

def coco_to_yolo(bbox, img_w, img_h):
    x, y, w, h = bbox
    cx = max(0, min(1, (x + w/2) / img_w))
    cy = max(0, min(1, (y + h/2) / img_h))
    wn = max(0, min(1, w / img_w))
    hn = max(0, min(1, h / img_h))
    return cx, cy, wn, hn

def prepare_split(dataset_split, split_name):
    images_dir = OUTPUT_DIR / 'images' / split_name
    labels_dir = OUTPUT_DIR / 'labels' / split_name
    attrs_dir  = OUTPUT_DIR / 'attributes' / split_name
    for d in [images_dir, labels_dir, attrs_dir]:
        d.mkdir(parents=True, exist_ok=True)

    skipped, unmapped = 0, set()
    for idx, sample in enumerate(tqdm(dataset_split, desc=f'Processing {split_name}')):
        img_id  = sample.get('image_id', idx)
        image   = sample['image']
        objects = sample.get('objects', {})
        img_w, img_h = image.size

        img_path = images_dir / f'{img_id:08d}.jpg'
        if not img_path.exists():
            image.convert('RGB').save(img_path, quality=90)

        raw_cats  = objects.get('category', [])
        bboxes    = objects.get('bbox', [])
        attr_ids  = objects.get('attribute_ids', [[] for _ in raw_cats])

        lines, attr_rows = [], []
        for i, (raw_cat, bbox) in enumerate(zip(raw_cats, bboxes)):
            cat_name = FASHIONPEDIA_ID_TO_NAME.get(raw_cat) if isinstance(raw_cat, int) else str(raw_cat)
            if cat_name is None:
                unmapped.add(raw_cat); continue
            cls_idx = CATEGORY_MAP.get(cat_name)
            if cls_idx is None:
                continue
            cx, cy, w, h = coco_to_yolo(bbox, img_w, img_h)
            if w > 0 and h > 0:
                lines.append(f'{cls_idx} {cx:.6f} {cy:.6f} {w:.6f} {h:.6f}')
                ann_attr = attr_ids[i] if i < len(attr_ids) else []
                attr_rows.append([cls_idx] + (ann_attr or []))

        if lines:
            (labels_dir / f'{img_id:08d}.txt').write_text('\\n'.join(lines))
            with open(attrs_dir / f'{img_id:08d}.csv', 'w', newline='') as af:
                csv.writer(af).writerows(attr_rows)
        else:
            skipped += 1

    if unmapped:
        print(f'  ⚠️  Unmapped IDs: {sorted(unmapped)}')
    print(f'  {split_name}: {len(dataset_split)-skipped} annotated, {skipped} skipped')

from datasets import load_dataset
print('Downloading Fashionpedia (~3.5 GB)...')
dataset = load_dataset('detection-datasets/fashionpedia')
print(f'Splits: {list(dataset.keys())}')

for split in ['train', 'val']:
    if split in dataset:
        prepare_split(dataset[split], split)

print('\\n✅ Fashionpedia ready at /content/smartdrobe/data/fashionpedia/')""")

code("verify-data", """# Quick sanity check
import os
base = '/content/smartdrobe/data/fashionpedia'
for split in ['train', 'val']:
    n_imgs   = len(os.listdir(f'{base}/images/{split}'))
    n_labels = len(os.listdir(f'{base}/labels/{split}'))
    print(f'{split}: {n_imgs} images, {n_labels} label files')

# Show a sample label
import random
sample_label = random.choice(os.listdir(f'{base}/labels/train'))
print(f'\\nSample label ({sample_label}):')
print(open(f'{base}/labels/train/{sample_label}').read()[:200])""")


# ══════════════════════════════════════════════════════════════════════════════
# STEP 2: YOLO DETECTOR
# ══════════════════════════════════════════════════════════════════════════════

md("step2-header", """---
## 🔍 Step 2 — Train YOLOv8n Garment Detector
**Expected time: ~2 hours** on T4 GPU for 50 epochs.
Target: **mAP50 > 0.50**

> 🔄 **Resuming on Account 2?** Set `RESUME = True` in the cell below. The checkpoint will be loaded from Google Drive automatically.""")

code("train-detector", """# ═══════════════════════════════════════════════════════════════
# 🔧 TOGGLE THIS FLAG:
#   False = Training from scratch (Account 1, first time)
#   True  = Resuming from Drive checkpoint (Account 2 or after disconnect)
RESUME = False
# ═══════════════════════════════════════════════════════════════

from ultralytics import YOLO
import shutil, os

DRIVE_OUTPUT = '/content/drive/MyDrive/smartdrobe_training'
DATASET_YAML = '/content/smartdrobe/training/configs/fashion_dataset.yaml'
EPOCHS       = 50
BATCH_SIZE   = 16
IMG_SIZE     = 640
PROJECT      = '/content/smartdrobe/runs'
NAME         = 'wardrobe_detector_v1'

if RESUME:
    ckpt_src = f'{DRIVE_OUTPUT}/detector_last.pt'
    if os.path.exists(ckpt_src):
        # Copy checkpoint to expected location
        ckpt_dst = f'{PROJECT}/{NAME}/weights/last.pt'
        os.makedirs(os.path.dirname(ckpt_dst), exist_ok=True)
        shutil.copy(ckpt_src, ckpt_dst)
        model = YOLO(ckpt_dst)
        print(f'🔄 Resuming detector from Drive checkpoint')
    else:
        raise FileNotFoundError(f'❌ No checkpoint found at {ckpt_src}! Train from scratch first.')
else:
    model = YOLO('yolov8n.pt')
    print('✅ Starting fresh with YOLOv8n pretrained weights')

results = model.train(
    data=DATASET_YAML,
    epochs=EPOCHS,
    imgsz=IMG_SIZE,
    batch=BATCH_SIZE,
    device=0,
    project=PROJECT,
    name=NAME,
    patience=10,
    save=True,
    exist_ok=True,
    resume=RESUME,
    augment=True,
    degrees=10.0,
    flipud=0.0,
    fliplr=0.5,
    mosaic=1.0,
    verbose=True,
)

print('\\n' + '='*60)
mAP50    = results.results_dict.get('metrics/mAP50(B)', 'N/A')
mAP5095  = results.results_dict.get('metrics/mAP50-95(B)', 'N/A')
print(f'mAP50:    {mAP50}')
print(f'mAP50-95: {mAP5095}')
print('='*60)""")

code("save-detector-ckpt", """# 💾 Save detector checkpoint to Drive
# Run this BEFORE switching to Account 2!
import shutil, os

DRIVE_OUTPUT = '/content/drive/MyDrive/smartdrobe_training'
os.makedirs(DRIVE_OUTPUT, exist_ok=True)

for name in ['last.pt', 'best.pt']:
    src = f'/content/smartdrobe/runs/wardrobe_detector_v1/weights/{name}'
    if os.path.exists(src):
        shutil.copy(src, f'{DRIVE_OUTPUT}/detector_{name}')
        size = os.path.getsize(src) / 1e6
        print(f'✅ Saved detector_{name} to Drive ({size:.1f} MB)')
    else:
        print(f'⚠️  {name} not found — training may not have completed this far')""")

code("export-detector", """# Export to ONNX (only run after training is FULLY complete — all 50 epochs)
from ultralytics import YOLO
import shutil

DRIVE_OUTPUT = '/content/drive/MyDrive/smartdrobe_training'
PROJECT      = '/content/smartdrobe/runs'
NAME         = 'wardrobe_detector_v1'

best_pt = f'{PROJECT}/{NAME}/weights/best.pt'
model   = YOLO(best_pt)
export_path = model.export(format='onnx', opset=12, simplify=True, imgsz=640)
print(f'✅ ONNX exported: {export_path}')

# Copy to Drive for safe-keeping
shutil.copy(export_path, f'{DRIVE_OUTPUT}/garment_detector.onnx')
print(f'✅ Saved to Drive: {DRIVE_OUTPUT}/garment_detector.onnx')""")


# ══════════════════════════════════════════════════════════════════════════════
# STEP 3: ATTRIBUTE CLASSIFIER
# ══════════════════════════════════════════════════════════════════════════════

md("step3-header", """---
## 🎨 Step 3 — Train Attribute Classifier (EfficientNet-B0)
**Expected time: ~1.5 hours** on T4 GPU for 30 epochs.
Target: val accuracy > 60% per attribute head.

> 🔄 **Resuming on Account 2?** Set `RESUME = True` in the cell below. Checkpoints are saved every 5 epochs.
>
> ⚠️ **Note:** The dataset must be rebuilt from HuggingFace on each new runtime (~5 min). This is normal.""")

code("train-attributes", """# ═══════════════════════════════════════════════════════════════
# 🔧 TOGGLE THIS FLAG:
#   False = Training from scratch (Account 1, first time)
#   True  = Resuming from Drive checkpoint (Account 2)
RESUME = False
# ═══════════════════════════════════════════════════════════════

import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import Dataset, DataLoader, random_split
from torchvision import transforms
from PIL import Image
import timm, os, shutil, numpy as np

DEVICE = 'cuda' if torch.cuda.is_available() else 'cpu'
print(f'Device: {DEVICE}')

EPOCHS      = 30
BATCH_SIZE  = 32
LR          = 1e-4
IMG_SIZE    = 224
SAVE_DIR    = '/content/smartdrobe/runs/attribute_classifier'
DRIVE_OUTPUT = '/content/drive/MyDrive/smartdrobe_training'
CHECKPOINT_EVERY = 5  # Save checkpoint every N epochs
os.makedirs(SAVE_DIR, exist_ok=True)

PATTERN_CLASSES  = ['plain','striped','checked','floral','graphic','animal_print','abstract']
FORMALITY_LEVELS = [1, 2, 3, 4, 5]
SEASON_CLASSES   = ['summer','winter','spring_autumn','all_season']
MATERIAL_CLASSES = ['denim','cotton','wool','leather','synthetic','silk']

_PATTERN_ID_MAP  = {**{i:0 for i in range(1,5)}, **{i:1 for i in range(5,10)}, **{i:2 for i in range(10,14)}, **{i:3 for i in range(14,19)}, **{i:4 for i in range(19,26)}, **{i:5 for i in range(26,31)}, **{i:6 for i in range(31,41)}}
_FORMALITY_MAP   = {**{i:0 for i in range(41,46)}, **{i:1 for i in range(46,53)}, **{i:2 for i in range(53,59)}, **{i:3 for i in range(59,64)}, **{i:4 for i in range(64,69)}}
_SEASON_MAP      = {**{i:0 for i in range(69,76)}, **{i:1 for i in range(76,82)}, **{i:2 for i in range(82,88)}, **{i:3 for i in range(88,93)}}
_MATERIAL_MAP    = {**{i:0 for i in range(93,96)}, **{i:1 for i in range(96,102)}, **{i:2 for i in range(102,107)}, **{i:3 for i in range(107,111)}, **{i:4 for i in range(111,119)}, **{i:5 for i in range(119,125)}}

def _resolve(attr_ids):
    p, f, s, m = 0, 1, 3, 1
    for a in (attr_ids or []):
        if a in _PATTERN_ID_MAP and p == 0:  p = _PATTERN_ID_MAP[a]
        if a in _FORMALITY_MAP  and f == 1:  f = _FORMALITY_MAP[a]
        if a in _SEASON_MAP     and s == 3:  s = _SEASON_MAP[a]
        if a in _MATERIAL_MAP   and m == 1:  m = _MATERIAL_MAP[a]
    return p, f, s, m

class GarmentAttributeClassifier(nn.Module):
    def __init__(self):
        super().__init__()
        self.backbone = timm.create_model('efficientnet_b0', pretrained=True, num_classes=0)
        d = self.backbone.num_features
        self.pattern_head   = nn.Linear(d, len(PATTERN_CLASSES))
        self.formality_head = nn.Linear(d, len(FORMALITY_LEVELS))
        self.season_head    = nn.Linear(d, len(SEASON_CLASSES))
        self.material_head  = nn.Linear(d, len(MATERIAL_CLASSES))
    def forward(self, x):
        f = self.backbone(x)
        return {'pattern': self.pattern_head(f), 'formality': self.formality_head(f),
                'season': self.season_head(f), 'material': self.material_head(f)}

class FashionpediaAttrDS(Dataset):
    def __init__(self, hf_split, transform=None):
        self.transform = transform
        self.items = []
        for sample in tqdm(hf_split, desc='Building attribute dataset'):
            img = sample['image']; W, H = img.size
            objects = sample.get('objects', {})
            for cat, bbox, aids in zip(objects.get('category',[]), objects.get('bbox',[]), objects.get('attribute_ids', [[] for _ in objects.get('category',[])])):
                x,y,w,h = bbox
                x1,y1,x2,y2 = max(0,int(x)),max(0,int(y)),min(W,int(x+w)),min(H,int(y+h))
                if x2>x1+10 and y2>y1+10:
                    self.items.append((img.crop((x1,y1,x2,y2)).convert('RGB'), *_resolve(aids)))
        print(f'  → {len(self.items)} crops')
    def __len__(self): return len(self.items)
    def __getitem__(self, i):
        img, p, f, s, m = self.items[i]
        if self.transform: img = self.transform(img)
        return img, {'pattern': torch.tensor(p), 'formality': torch.tensor(f),
                     'season': torch.tensor(s), 'material': torch.tensor(m)}

from tqdm import tqdm
from datasets import load_dataset
print('Loading Fashionpedia (downloads if not cached)...')
hf = load_dataset('detection-datasets/fashionpedia')

tfm_train = transforms.Compose([transforms.Resize((IMG_SIZE,IMG_SIZE)), transforms.RandomHorizontalFlip(), transforms.ColorJitter(0.2,0.2,0.2), transforms.ToTensor(), transforms.Normalize([0.485,0.456,0.406],[0.229,0.224,0.225])])
tfm_val   = transforms.Compose([transforms.Resize((IMG_SIZE,IMG_SIZE)), transforms.ToTensor(), transforms.Normalize([0.485,0.456,0.406],[0.229,0.224,0.225])])

full_ds = FashionpediaAttrDS(hf['train'], transform=tfm_train)
val_n   = int(len(full_ds)*0.1)
train_ds, val_ds = random_split(full_ds, [len(full_ds)-val_n, val_n], generator=torch.Generator().manual_seed(42))
val_ds.dataset.transform = tfm_val

train_dl = DataLoader(train_ds, BATCH_SIZE, shuffle=True,  num_workers=2, pin_memory=True)
val_dl   = DataLoader(val_ds,   BATCH_SIZE, shuffle=False, num_workers=2, pin_memory=True)

model     = GarmentAttributeClassifier().to(DEVICE)
optimizer = optim.Adam(model.parameters(), lr=LR, weight_decay=1e-5)
scheduler = optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=EPOCHS)
criterion = nn.CrossEntropyLoss()

# ── Resume or start fresh ──
start_epoch = 0
best_val    = float('inf')

if RESUME:
    ckpt_path = f'{DRIVE_OUTPUT}/attr_checkpoint.pt'
    if os.path.exists(ckpt_path):
        ckpt = torch.load(ckpt_path, map_location=DEVICE)
        model.load_state_dict(ckpt['model_state_dict'])
        optimizer.load_state_dict(ckpt['optimizer_state_dict'])
        scheduler.load_state_dict(ckpt['scheduler_state_dict'])
        start_epoch = ckpt['epoch'] + 1
        best_val    = ckpt['best_val_loss']
        # Also restore best.pt if it exists on Drive
        best_src = f'{DRIVE_OUTPUT}/attr_best.pt'
        if os.path.exists(best_src):
            shutil.copy(best_src, f'{SAVE_DIR}/best.pt')
        print(f'🔄 Resumed from epoch {start_epoch}/{EPOCHS} (best val loss: {best_val:.4f})')
    else:
        raise FileNotFoundError(f'❌ No checkpoint found at {ckpt_path}! Train from scratch first.')

if start_epoch >= EPOCHS:
    print(f'✅ Already completed all {EPOCHS} epochs! Skip to export.')
else:
    print(f'\\n🚀 Training epochs {start_epoch+1} → {EPOCHS}...')
    for epoch in range(start_epoch, EPOCHS):
        model.train(); t_loss = 0
        for imgs, labels in train_dl:
            imgs = imgs.to(DEVICE); labels = {k:v.to(DEVICE) for k,v in labels.items()}
            optimizer.zero_grad()
            out = model(imgs)
            loss = sum(criterion(out[k], labels[k]) for k in ['pattern','formality','season','material'])
            loss.backward(); optimizer.step(); t_loss += loss.item()
        scheduler.step()

        model.eval(); v_loss=0; correct={k:0 for k in ['pattern','formality','season','material']}; tot=0
        with torch.no_grad():
            for imgs, labels in val_dl:
                imgs = imgs.to(DEVICE); labels = {k:v.to(DEVICE) for k,v in labels.items()}
                out  = model(imgs)
                v_loss += sum(criterion(out[k], labels[k]) for k in correct).item()
                tot   += imgs.size(0)
                for k in correct: correct[k] += (out[k].argmax(1)==labels[k]).sum().item()

        v_avg = v_loss/len(val_dl)
        accs  = {k: correct[k]/tot for k in correct}
        print(f'Epoch {epoch+1}/{EPOCHS} | val_loss={v_avg:.4f} | ' + ' | '.join(f'{k}={accs[k]:.1%}' for k in accs))

        if v_avg < best_val:
            best_val = v_avg
            torch.save(model.state_dict(), f'{SAVE_DIR}/best.pt')
            print(f'  💾 Best saved (val loss: {best_val:.4f})')

        # Save checkpoint every N epochs (for multi-account resume)
        if (epoch + 1) % CHECKPOINT_EVERY == 0 or epoch == EPOCHS - 1:
            torch.save({
                'epoch': epoch,
                'model_state_dict': model.state_dict(),
                'optimizer_state_dict': optimizer.state_dict(),
                'scheduler_state_dict': scheduler.state_dict(),
                'best_val_loss': best_val,
            }, f'{SAVE_DIR}/checkpoint.pt')
            print(f'  💾 Checkpoint saved (epoch {epoch+1}) — safe to switch accounts now')

    print('\\n✅ Attribute classifier training complete!')""")

code("save-attr-ckpt", """# 💾 Save attribute classifier checkpoint to Drive
# Run this BEFORE switching to Account 2!
import shutil, os

DRIVE_OUTPUT = '/content/drive/MyDrive/smartdrobe_training'
SAVE_DIR     = '/content/smartdrobe/runs/attribute_classifier'

for src_name, dst_name in [('checkpoint.pt', 'attr_checkpoint.pt'), ('best.pt', 'attr_best.pt')]:
    src = f'{SAVE_DIR}/{src_name}'
    if os.path.exists(src):
        shutil.copy(src, f'{DRIVE_OUTPUT}/{dst_name}')
        size = os.path.getsize(src) / 1e6
        print(f'✅ Saved {dst_name} to Drive ({size:.1f} MB)')
    else:
        print(f'⚠️  {src_name} not found — training may not have saved a checkpoint yet')""")

code("export-attributes", """# Export to ONNX (only run after training is FULLY complete — all 30 epochs)
import torch, shutil

SAVE_DIR     = '/content/smartdrobe/runs/attribute_classifier'
DRIVE_OUTPUT = '/content/drive/MyDrive/smartdrobe_training'

# Re-define model class (needed if resuming in a fresh runtime)
import torch.nn as nn
import timm

PATTERN_CLASSES  = ['plain','striped','checked','floral','graphic','animal_print','abstract']
FORMALITY_LEVELS = [1, 2, 3, 4, 5]
SEASON_CLASSES   = ['summer','winter','spring_autumn','all_season']
MATERIAL_CLASSES = ['denim','cotton','wool','leather','synthetic','silk']

class GarmentAttributeClassifier(nn.Module):
    def __init__(self):
        super().__init__()
        self.backbone = timm.create_model('efficientnet_b0', pretrained=True, num_classes=0)
        d = self.backbone.num_features
        self.pattern_head   = nn.Linear(d, len(PATTERN_CLASSES))
        self.formality_head = nn.Linear(d, len(FORMALITY_LEVELS))
        self.season_head    = nn.Linear(d, len(SEASON_CLASSES))
        self.material_head  = nn.Linear(d, len(MATERIAL_CLASSES))
    def forward(self, x):
        f = self.backbone(x)
        return {'pattern': self.pattern_head(f), 'formality': self.formality_head(f),
                'season': self.season_head(f), 'material': self.material_head(f)}

model = GarmentAttributeClassifier()
model.load_state_dict(torch.load(f'{SAVE_DIR}/best.pt', map_location='cpu'))
model.eval()

dummy = torch.randn(1, 3, 224, 224)
onnx_path = f'{SAVE_DIR}/attribute_classifier.onnx'
torch.onnx.export(model, dummy, onnx_path, opset_version=12,
    input_names=['input'], output_names=['pattern','formality','season','material'],
    dynamic_axes={'input': {0: 'batch'}})

shutil.copy(onnx_path, f'{DRIVE_OUTPUT}/attribute_classifier.onnx')
print(f'✅ Exported and saved to Drive')""")


# ══════════════════════════════════════════════════════════════════════════════
# STEP 4: COMPATIBILITY MODEL
# ══════════════════════════════════════════════════════════════════════════════

md("step4-header", """---
## 👔 Step 4 — Train Compatibility Model (MobileNetV3 Siamese)
**Expected time: ~2 hours** on T4 GPU for 30 epochs.
Target: val accuracy > 70%.

> Uses **synthetic pairs from Fashionpedia** — no Polyvore download needed!
>
> 🔄 **Resuming on Account 2?** Set `RESUME = True` in the cell below. Checkpoints are saved every 5 epochs.
>
> ⚠️ **Note:** The dataset must be rebuilt from HuggingFace on each new runtime (~10 min). This is normal.""")

code("train-compatibility", """# ═══════════════════════════════════════════════════════════════
# 🔧 TOGGLE THIS FLAG:
#   False = Training from scratch (Account 1, first time)
#   True  = Resuming from Drive checkpoint (Account 2)
RESUME = False
# ═══════════════════════════════════════════════════════════════

import torch, torch.nn as nn, torch.nn.functional as F
import torch.optim as optim
from torch.utils.data import Dataset, DataLoader
from torchvision import transforms
import timm, os, shutil, random, numpy as np
from tqdm import tqdm

DEVICE   = 'cuda' if torch.cuda.is_available() else 'cpu'
EPOCHS   = 30
BATCH    = 32
LR       = 1e-4
IMG_SIZE = 224
MAX_ITEMS = 4
NEG_RATIO = 3
MAX_IMAGES = 15000
SAVE_DIR  = '/content/smartdrobe/runs/compatibility_model'
DRIVE_OUTPUT = '/content/drive/MyDrive/smartdrobe_training'
CHECKPOINT_EVERY = 5  # Save checkpoint every N epochs
os.makedirs(SAVE_DIR, exist_ok=True)

class ItemEncoder(nn.Module):
    def __init__(self):
        super().__init__()
        self.backbone   = timm.create_model('mobilenetv3_small_100', pretrained=True, num_classes=0)
        self.projection = nn.Sequential(nn.Linear(self.backbone.num_features,256), nn.ReLU(True), nn.Dropout(0.3), nn.Linear(256,128))
    def forward(self, x):
        return F.normalize(self.projection(self.backbone(x)), dim=-1)

class CompatibilityModel(nn.Module):
    def __init__(self):
        super().__init__()
        self.encoder = ItemEncoder()
        self.scorer  = nn.Sequential(nn.Linear(128,64), nn.ReLU(True), nn.Dropout(0.2), nn.Linear(64,1), nn.Sigmoid())
    def forward(self, outfit):  # [B, MAX_ITEMS, 3, H, W]
        B = outfit.size(0)
        flat = outfit.view(B*MAX_ITEMS, 3, IMG_SIZE, IMG_SIZE)
        embs = self.encoder(flat).view(B, MAX_ITEMS, 128).mean(1)
        return self.scorer(embs).squeeze(-1)

class SyntheticOutfitDS(Dataset):
    def __init__(self, hf_split, transform=None):
        self.transform = transform; self.img_crops = []; self.samples = []
        for sample in tqdm(list(hf_split)[:MAX_IMAGES], desc='Building compatibility dataset'):
            img = sample['image'].convert('RGB'); W, H = img.size
            crops = []
            for bbox in sample.get('objects',{}).get('bbox',[]):
                x,y,w,h = bbox
                x1,y1,x2,y2 = max(0,int(x)),max(0,int(y)),min(W,int(x+w)),min(H,int(y+h))
                if x2-x1>20 and y2-y1>20: crops.append(img.crop((x1,y1,x2,y2)))
            if len(crops) >= 2: self.img_crops.append(crops)
        print(f'  → {len(self.img_crops)} images with crops')
        for crops in self.img_crops:
            pos = crops[:MAX_ITEMS]
            while len(pos) < MAX_ITEMS: pos.append(random.choice(crops))
            self.samples.append((pos, 1.0))
            for _ in range(NEG_RATIO):
                neg = [random.choice(crops)]
                while len(neg) < MAX_ITEMS:
                    oc = random.choice(self.img_crops)
                    if oc is not crops: neg.append(random.choice(oc))
                self.samples.append((neg, 0.0))
        random.shuffle(self.samples)
        print(f'  → {len(self.samples)} samples ({sum(1 for _,l in self.samples if l==1)} pos)')
    def __len__(self): return len(self.samples)
    def __getitem__(self, i):
        crops, label = self.samples[i]
        tensors = [self.transform(c.resize((IMG_SIZE,IMG_SIZE))) if self.transform else transforms.ToTensor()(c.resize((IMG_SIZE,IMG_SIZE))) for c in crops]
        return torch.stack(tensors), torch.tensor(label, dtype=torch.float32)

from datasets import load_dataset
print('Loading Fashionpedia (downloads if not cached)...')
hf = load_dataset('detection-datasets/fashionpedia')

tfm = transforms.Compose([transforms.ToTensor(), transforms.Normalize([0.485,0.456,0.406],[0.229,0.224,0.225]), transforms.RandomHorizontalFlip(), transforms.ColorJitter(0.1,0.1)])
ds  = SyntheticOutfitDS(hf['train'], transform=tfm)
val_n = int(len(ds)*0.1)
train_ds, val_ds = torch.utils.data.random_split(ds, [len(ds)-val_n, val_n], generator=torch.Generator().manual_seed(42))

train_dl = DataLoader(train_ds, BATCH, shuffle=True,  num_workers=2, pin_memory=True)
val_dl   = DataLoader(val_ds,   BATCH, shuffle=False, num_workers=2, pin_memory=True)

model     = CompatibilityModel().to(DEVICE)
optimizer = optim.Adam(model.parameters(), lr=LR, weight_decay=1e-5)
scheduler = optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=EPOCHS)
criterion = nn.BCELoss()

# ── Resume or start fresh ──
start_epoch = 0
best_val    = float('inf')

if RESUME:
    ckpt_path = f'{DRIVE_OUTPUT}/compat_checkpoint.pt'
    if os.path.exists(ckpt_path):
        ckpt = torch.load(ckpt_path, map_location=DEVICE)
        model.load_state_dict(ckpt['model_state_dict'])
        optimizer.load_state_dict(ckpt['optimizer_state_dict'])
        scheduler.load_state_dict(ckpt['scheduler_state_dict'])
        start_epoch = ckpt['epoch'] + 1
        best_val    = ckpt['best_val_loss']
        # Also restore best.pt
        best_src = f'{DRIVE_OUTPUT}/compat_best.pt'
        if os.path.exists(best_src):
            shutil.copy(best_src, f'{SAVE_DIR}/best.pt')
        print(f'🔄 Resumed from epoch {start_epoch}/{EPOCHS} (best val loss: {best_val:.4f})')
    else:
        raise FileNotFoundError(f'❌ No checkpoint found at {ckpt_path}! Train from scratch first.')

if start_epoch >= EPOCHS:
    print(f'✅ Already completed all {EPOCHS} epochs! Skip to export.')
else:
    print(f'\\n🚀 Training epochs {start_epoch+1} → {EPOCHS}...')
    for epoch in range(start_epoch, EPOCHS):
        model.train(); t_loss = 0
        for outfits, labels in train_dl:
            outfits,labels = outfits.to(DEVICE), labels.to(DEVICE)
            optimizer.zero_grad()
            loss = criterion(model(outfits), labels)
            loss.backward(); optimizer.step(); t_loss += loss.item()
        scheduler.step()

        model.eval(); v_loss=0; correct=0; tot=0
        with torch.no_grad():
            for outfits, labels in val_dl:
                outfits,labels = outfits.to(DEVICE), labels.to(DEVICE)
                scores = model(outfits)
                v_loss += criterion(scores, labels).item()
                correct += ((scores>0.5).float()==labels).sum().item(); tot += labels.size(0)
        v_avg = v_loss/len(val_dl)
        print(f'Epoch {epoch+1}/{EPOCHS} | train_loss={t_loss/len(train_dl):.4f} | val_loss={v_avg:.4f} | val_acc={correct/tot:.1%}')

        if v_avg < best_val:
            best_val = v_avg
            torch.save(model.state_dict(), f'{SAVE_DIR}/best.pt')
            print(f'  💾 Best saved (val loss: {best_val:.4f})')

        # Save checkpoint every N epochs (for multi-account resume)
        if (epoch + 1) % CHECKPOINT_EVERY == 0 or epoch == EPOCHS - 1:
            torch.save({
                'epoch': epoch,
                'model_state_dict': model.state_dict(),
                'optimizer_state_dict': optimizer.state_dict(),
                'scheduler_state_dict': scheduler.state_dict(),
                'best_val_loss': best_val,
            }, f'{SAVE_DIR}/checkpoint.pt')
            print(f'  💾 Checkpoint saved (epoch {epoch+1}) — safe to switch accounts now')

    print('\\n✅ Compatibility model training complete!')""")

code("save-compat-ckpt", """# 💾 Save compatibility model checkpoint to Drive
# Run this BEFORE switching to Account 2!
import shutil, os

DRIVE_OUTPUT = '/content/drive/MyDrive/smartdrobe_training'
SAVE_DIR     = '/content/smartdrobe/runs/compatibility_model'

for src_name, dst_name in [('checkpoint.pt', 'compat_checkpoint.pt'), ('best.pt', 'compat_best.pt')]:
    src = f'{SAVE_DIR}/{src_name}'
    if os.path.exists(src):
        shutil.copy(src, f'{DRIVE_OUTPUT}/{dst_name}')
        size = os.path.getsize(src) / 1e6
        print(f'✅ Saved {dst_name} to Drive ({size:.1f} MB)')
    else:
        print(f'⚠️  {src_name} not found — training may not have saved a checkpoint yet')""")

code("export-compatibility", """# Export to ONNX (only run after training is FULLY complete — all 30 epochs)
import torch, torch.nn as nn, torch.nn.functional as F
import timm, shutil

SAVE_DIR     = '/content/smartdrobe/runs/compatibility_model'
DRIVE_OUTPUT = '/content/drive/MyDrive/smartdrobe_training'
MAX_ITEMS = 4
IMG_SIZE  = 224

# Re-define model class (needed if exporting in a fresh runtime)
class ItemEncoder(nn.Module):
    def __init__(self):
        super().__init__()
        self.backbone   = timm.create_model('mobilenetv3_small_100', pretrained=True, num_classes=0)
        self.projection = nn.Sequential(nn.Linear(self.backbone.num_features,256), nn.ReLU(True), nn.Dropout(0.3), nn.Linear(256,128))
    def forward(self, x):
        return F.normalize(self.projection(self.backbone(x)), dim=-1)

class CompatibilityModel(nn.Module):
    def __init__(self):
        super().__init__()
        self.encoder = ItemEncoder()
        self.scorer  = nn.Sequential(nn.Linear(128,64), nn.ReLU(True), nn.Dropout(0.2), nn.Linear(64,1), nn.Sigmoid())
    def forward(self, outfit):
        B = outfit.size(0)
        flat = outfit.view(B*MAX_ITEMS, 3, IMG_SIZE, IMG_SIZE)
        embs = self.encoder(flat).view(B, MAX_ITEMS, 128).mean(1)
        return self.scorer(embs).squeeze(-1)

model = CompatibilityModel()
model.load_state_dict(torch.load(f'{SAVE_DIR}/best.pt', map_location='cpu'))
model.eval()

dummy = torch.randn(1, MAX_ITEMS, 3, IMG_SIZE, IMG_SIZE)
onnx_path = f'{SAVE_DIR}/compatibility_model.onnx'
torch.onnx.export(model, dummy, onnx_path, opset_version=12,
    input_names=['outfit'], output_names=['score'],
    dynamic_axes={'outfit':{0:'batch'}, 'score':{0:'batch'}})

shutil.copy(onnx_path, f'{DRIVE_OUTPUT}/compatibility_model.onnx')
print(f'✅ Exported and saved to Drive')""")


# ══════════════════════════════════════════════════════════════════════════════
# STEP 5: DOWNLOAD & DEPLOY
# ══════════════════════════════════════════════════════════════════════════════

md("deploy-header", """---
## 🚀 Step 5 — Download & Deploy
All 3 ONNX models are now saved to your Google Drive.""")

code("verify-outputs", """import os
DRIVE_OUTPUT = '/content/drive/MyDrive/smartdrobe_training'
print('Files in Drive smartdrobe_training folder:')
print('-' * 50)
for f in sorted(os.listdir(DRIVE_OUTPUT)):
    size_mb = os.path.getsize(f'{DRIVE_OUTPUT}/{f}') / 1e6
    icon = '✅' if f.endswith('.onnx') else '📦'
    print(f'  {icon} {f}  ({size_mb:.1f} MB)')""")

code("download-models", """# Download all 3 ONNX files to your local computer
from google.colab import files
import os

DRIVE_OUTPUT = '/content/drive/MyDrive/smartdrobe_training'

for fname in ['garment_detector.onnx', 'attribute_classifier.onnx', 'compatibility_model.onnx']:
    fpath = f'{DRIVE_OUTPUT}/{fname}'
    if os.path.exists(fpath):
        files.download(fpath)
        print(f'⬇️  Downloading {fname}...')
    else:
        print(f'❌ {fname} not found — did the training step complete?')""")

md("next-steps", """---
## 📋 After Download — Deploy to Backend

1. Copy the 3 `.onnx` files to `backend/app/ml/weights/`:
   ```
   backend/app/ml/weights/
   ├── garment_detector.onnx
   ├── attribute_classifier.onnx
   └── compatibility_model.onnx
   ```

2. In `backend/.env`, set:
   ```
   USE_MOCK_MODELS=false
   ```

3. Restart the backend:
   ```bash
   cd backend
   uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
   ```

4. Test at http://localhost:8000/docs — upload a garment photo to `/analyze/garment` and verify real detections appear.""")


# ══════════════════════════════════════════════════════════════════════════════
# GENERATE NOTEBOOK
# ══════════════════════════════════════════════════════════════════════════════

notebook = {
    "cells": cells,
    "metadata": {
        "kernelspec": {
            "display_name": "Python 3",
            "language": "python",
            "name": "python3"
        },
        "language_info": {
            "name": "python",
            "version": "3.10.0"
        }
    },
    "nbformat": 4,
    "nbformat_minor": 5
}

import os
output_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "smartdrobe_training.ipynb")
with open(output_path, "w", encoding="utf-8") as f:
    json.dump(notebook, f, indent=1, ensure_ascii=False)

print(f"✅ Generated: {output_path}")
print(f"   {len(cells)} cells total")
