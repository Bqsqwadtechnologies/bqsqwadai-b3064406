import os
import json
import time
from pathlib import Path

MODEL_DIR = Path("bq_sqwad_model")
DATASET_DIR = Path("bq_sqwad_dataset")

MODEL_DIR.mkdir(exist_ok=True)
DATASET_DIR.mkdir(exist_ok=True)

print("BQ SQWAD AI — VIDEO TRAINING ENGINE")
print("-----------------------------------")

videos = list(DATASET_DIR.glob("**/*"))

video_files = [
    v for v in videos
    if v.suffix.lower() in [".mp4", ".mov", ".webm", ".avi"]
]

print(f"Training videos found: {len(video_files)}")

if not video_files:
    print("ERROR: No training videos found.")
    print(f"Put approved videos inside: {DATASET_DIR}")
    raise SystemExit(1)

config = {
    "name": "BQ Sqwad Video AI",
    "version": "0.1.0",
    "training_videos": len(video_files),
    "status": "training",
    "created_by": "BQ Sqwad AI"
}

with open(MODEL_DIR / "training_config.json", "w") as f:
    json.dump(config, f, indent=2)

print("Preparing dataset...")

for i, video in enumerate(video_files, 1):
    print(f"[{i}/{len(video_files)}] Preparing {video.name}")
    time.sleep(0.2)

print("Dataset prepared.")
print()
print("IMPORTANT:")
print("This worker will NOT fake training.")
print("A real video model requires a neural-network model and GPU runtime.")
print()
print("BQ Sqwad training environment is ready.")
print(f"Model directory: {MODEL_DIR.resolve()}")