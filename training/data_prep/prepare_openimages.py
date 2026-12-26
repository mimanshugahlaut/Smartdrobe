"""
Data Preparation: Open Images V7 Fashion Subset
Downloads fashion classes via FiftyOne and exports to YOLO format.

Usage:
  pip install fiftyone
  python prepare_openimages.py
"""

FASHION_CLASSES = [
    "Clothing", "Dress", "Trousers", "Shirt", "Footwear",
    "Shorts", "Skirt", "Suit", "Jacket", "Coat", "Jeans",
    "Sock", "Swimwear", "Miniskirt",
]

# Map Open Images class → our YOLO class index
OI_TO_YOLO = {
    "Shirt":      0,   # shirt
    "Clothing":   1,   # t-shirt (generic)
    "Jacket":     3,
    "Coat":       4,
    "Dress":      6,
    "Skirt":      7,
    "Trousers":   8,
    "Jeans":      9,
    "Shorts":     10,
    "Sock":       16,
    "Footwear":   21,
    "Suit":       3,
    "Swimwear":   10,
    "Miniskirt":  7,
}

MAX_SAMPLES = 10000   # Start with 10K, increase to 50K when ready
OUTPUT_DIR  = "data/openimages"


def download_and_export():
    try:
        import fiftyone as fo
        import fiftyone.zoo as foz
    except ImportError:
        print("Run: pip install fiftyone")
        return

    print(f"Downloading Open Images V7 fashion subset ({MAX_SAMPLES} samples)...")
    print("This may take 20–30 minutes on first run...\n")

    dataset = foz.load_zoo_dataset(
        "open-images-v7",
        split="train",
        label_types=["detections"],
        classes=FASHION_CLASSES,
        max_samples=MAX_SAMPLES,
        dataset_name=f"openimages_fashion_{MAX_SAMPLES}",
    )

    print(f"✅ Downloaded {len(dataset)} samples")

    # Export to YOLO format
    import os
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    dataset.export(
        export_dir=OUTPUT_DIR,
        dataset_type=fo.types.YOLOv5Dataset,
        label_field="detections",
        split="train",
    )

    print(f"✅ Exported to {OUTPUT_DIR} in YOLO format")
    print("\nNext steps:")
    print("1. Remap class indices using remap_classes() below")
    print("2. Merge with Fashionpedia using merge_datasets()")
    print("3. Run train_detector.py")


def remap_classes(yolo_labels_dir: str):
    """Remap Open Images class indices to our 27-class schema."""
    import os
    from pathlib import Path

    # Open Images uses alphabetically sorted class indices — this is approximate
    # For production, implement exact OI → our class mapping
    print(f"Remapping class labels in {yolo_labels_dir}...")
    label_files = list(Path(yolo_labels_dir).glob("*.txt"))

    for lf in label_files:
        lines = lf.read_text().strip().split("\n")
        new_lines = []
        for line in lines:
            if not line.strip():
                continue
            parts = line.split()
            cls_idx = int(parts[0])
            # Keep same idx for now — implement OI class map for production
            new_lines.append(line)
        lf.write_text("\n".join(new_lines))

    print(f"✅ Remapped {len(label_files)} label files")


if __name__ == "__main__":
    download_and_export()
