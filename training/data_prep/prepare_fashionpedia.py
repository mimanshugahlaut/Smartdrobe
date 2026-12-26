"""
Data Preparation: Fashionpedia Dataset
Downloads from HuggingFace and converts to YOLO format.

Usage (in Google Colab):
  !pip install datasets pillow tqdm
  !python prepare_fashionpedia.py

FIX (2026-06): The HuggingFace dataset returns integer category IDs, not
               string names. Added FASHIONPEDIA_ID_TO_NAME lookup table and
               fixed prepare_split() to resolve IDs → names → our class index.
               Also saves attribute IDs as a companion .attr file for the
               attribute classifier.
"""
import os
import csv
import shutil
from pathlib import Path
from PIL import Image
from tqdm import tqdm

OUTPUT_DIR = Path("data/fashionpedia")

# ── Fashionpedia category ID → human-readable name ────────────────────────────
# Source: https://fashionpedia.github.io/  (46 super/fine categories)
FASHIONPEDIA_ID_TO_NAME = {
    1:  "shirt, blouse",
    2:  "top, t-shirt, sweatshirt",
    3:  "sweater",
    4:  "cardigan",
    5:  "jacket",
    6:  "vest",
    7:  "pants",
    8:  "shorts",
    9:  "skirt",
    10: "coat",
    11: "dress",
    12: "jumpsuit",
    13: "cape",
    14: "glasses",
    15: "hat",
    16: "headband, head covering, hair accessory",
    17: "tie",
    18: "glove",
    19: "watch",
    20: "belt",
    21: "leg warmer",
    22: "tights, stockings",
    23: "sock",
    24: "shoe",
    25: "bag, wallet",
    26: "scarf",
    27: "umbrella",
    28: "hood",
    29: "collar",
    30: "lapel",
    31: "epaulette",
    32: "sleeve",
    33: "pocket",
    34: "neckline",
    35: "buckle",
    36: "zipper",
    37: "applique",
    38: "bead",
    39: "bow",
    40: "flower",
    41: "fringe",
    42: "ribbon",
    43: "rivet",
    44: "ruffle",
    45: "sequin",
    46: "tassel",
}

# ── Fashionpedia category name → our 27-class YOLO index ─────────────────────
CATEGORY_MAP = {
    "shirt, blouse":                          0,
    "top, t-shirt, sweatshirt":               1,
    "sweater":                                2,
    "cardigan":                               2,
    "jacket":                                 3,
    "vest":                                   5,
    "pants":                                  8,
    "jeans":                                  9,
    "shorts":                                10,
    "skirt":                                  7,
    "coat":                                   4,
    "dress":                                  6,
    "jumpsuit":                              12,
    "cape":                                  13,
    "glasses":                               14,
    "hat":                                   15,
    "headband, head covering, hair accessory": 25,
    "tie":                                   18,
    "glove":                                 17,
    "watch":                                 18,
    "belt":                                  18,
    "leg warmer":                            19,
    "tights, stockings":                     20,
    "sock":                                  16,
    "shoe":                                  21,
    "bag, wallet":                           26,
    "scarf":                                 18,
    "umbrella":                              26,
    "hood":                                   3,
    "collar":                                 0,
    "lapel":                                  3,
    "epaulette":                              3,
    "sleeve":                                 0,
    "pocket":                                 0,
    "neckline":                               0,
    "buckle":                                18,
    "zipper":                                18,
    "applique":                              18,
    "bead":                                  18,
    "bow":                                   18,
    "flower":                                18,
    "fringe":                                18,
    "ribbon":                                18,
    "rivet":                                 18,
    "ruffle":                                18,
    "sequin":                                18,
    "tassel":                                18,
}


def download_fashionpedia():
    """Download from HuggingFace datasets."""
    try:
        from datasets import load_dataset
    except ImportError:
        print("Run: pip install datasets")
        return None

    print("Downloading Fashionpedia from HuggingFace (~3.5 GB)...")
    dataset = load_dataset("detection-datasets/fashionpedia")
    print("✅ Download complete")
    print(f"   Splits: {list(dataset.keys())}")
    # Show schema so we can debug
    sample = dataset["train"][0]
    print(f"   Sample keys: {list(sample.keys())}")
    print(f"   objects keys: {list(sample.get('objects', {}).keys())}")
    return dataset


def coco_to_yolo(bbox, img_width, img_height):
    """Convert COCO bbox [x, y, w, h] to YOLO format [cx, cy, w, h] (normalized)."""
    x, y, w, h = bbox
    cx = (x + w / 2) / img_width
    cy = (y + h / 2) / img_height
    w_norm = w / img_width
    h_norm = h / img_height
    return cx, cy, w_norm, h_norm


def prepare_split(dataset_split, split_name: str, output_base: Path):
    """Convert a dataset split to YOLO format."""
    images_dir = output_base / "images" / split_name
    labels_dir = output_base / "labels" / split_name
    attrs_dir  = output_base / "attributes" / split_name   # companion attr files
    images_dir.mkdir(parents=True, exist_ok=True)
    labels_dir.mkdir(parents=True, exist_ok=True)
    attrs_dir.mkdir(parents=True, exist_ok=True)

    skipped = 0
    unmapped_ids = set()

    for idx, sample in enumerate(tqdm(dataset_split, desc=f"Processing {split_name}")):
        img_id  = sample.get("image_id", idx)
        image   = sample["image"]
        objects = sample.get("objects", {})
        img_w, img_h = image.size

        # Save image
        img_path = images_dir / f"{img_id:08d}.jpg"
        if not img_path.exists():
            image.convert("RGB").save(img_path, quality=90)

        # Resolve category IDs → names → class indices
        # The HuggingFace dataset stores integer IDs in objects["category"]
        raw_categories = objects.get("category", [])
        bboxes         = objects.get("bbox", [])
        # Some releases may also include attribute_ids per annotation
        attribute_ids_per_ann = objects.get("attribute_ids", [[] for _ in raw_categories])

        yolo_lines  = []
        attr_records = []   # (ann_idx, class_idx, attr_ids)

        for ann_idx, (raw_cat, bbox) in enumerate(zip(raw_categories, bboxes)):
            # raw_cat might be int ID or string name depending on dataset version
            if isinstance(raw_cat, int):
                cat_name = FASHIONPEDIA_ID_TO_NAME.get(raw_cat)
                if cat_name is None:
                    unmapped_ids.add(raw_cat)
                    continue
            else:
                cat_name = str(raw_cat)

            cls_idx = CATEGORY_MAP.get(cat_name)
            if cls_idx is None:
                continue

            cx, cy, w, h = coco_to_yolo(bbox, img_w, img_h)
            # Clamp to [0, 1]
            cx = max(0.0, min(1.0, cx))
            cy = max(0.0, min(1.0, cy))
            w  = max(0.0, min(1.0, w))
            h  = max(0.0, min(1.0, h))
            if w > 0 and h > 0:
                yolo_lines.append(f"{cls_idx} {cx:.6f} {cy:.6f} {w:.6f} {h:.6f}")

                # Save attribute IDs for this annotation (for attribute classifier)
                ann_attr_ids = []
                if ann_idx < len(attribute_ids_per_ann):
                    ann_attr_ids = attribute_ids_per_ann[ann_idx] or []
                attr_records.append((cls_idx, ann_attr_ids))

        if yolo_lines:
            label_path = labels_dir / f"{img_id:08d}.txt"
            label_path.write_text("\n".join(yolo_lines))

            # Write companion attribute file (CSV rows: class_idx,attr_id,attr_id,...)
            attr_path = attrs_dir / f"{img_id:08d}.csv"
            with open(attr_path, "w", newline="") as af:
                writer = csv.writer(af)
                for cls_idx, attr_ids in attr_records:
                    writer.writerow([cls_idx] + attr_ids)
        else:
            skipped += 1

    if unmapped_ids:
        print(f"  ⚠️  Unmapped category IDs (add to FASHIONPEDIA_ID_TO_NAME): {sorted(unmapped_ids)}")
    print(f"  {split_name}: {len(dataset_split) - skipped} annotated, {skipped} skipped (no mapped categories)")


def main():
    dataset = download_fashionpedia()
    if dataset is None:
        return

    print(f"\nAvailable splits: {list(dataset.keys())}")

    for split in ["train", "val"]:
        if split in dataset:
            prepare_split(dataset[split], split, OUTPUT_DIR)

    print("\n✅ Fashionpedia prepared in YOLO format at data/fashionpedia/")
    print("   • images/train/, images/val/ — JPEG images")
    print("   • labels/train/, labels/val/ — YOLO .txt labels")
    print("   • attributes/train/, attributes/val/ — attribute ID .csv files")
    print("Next step: run train_detector.py then train_attributes.py")


if __name__ == "__main__":
    main()
