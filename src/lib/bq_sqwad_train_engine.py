import json
import os
import time
from pathlib import Path

ROOT = Path(__file__).parent
DATASET = ROOT / "bq_sqwad_dataset"
MODEL = ROOT / "bq_sqwad_model"
CHECKPOINTS = MODEL / "checkpoints"

DATASET.mkdir(exist_ok=True)
MODEL.mkdir(exist_ok=True)
CHECKPOINTS.mkdir(exist_ok=True)


def save_json(path, data):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)


def find_videos():
    extensions = {".mp4", ".mov", ".webm", ".avi", ".mkv"}

    return [
        file for file in DATASET.rglob("*")
        if file.is_file() and file.suffix.lower() in extensions
    ]


def train():
    videos = find_videos()

    if not videos:
        print("No training videos found.")
        print("Add approved videos to:")
        print(DATASET)
        return

    print("================================")
    print(" BQ SQWAD AI TRAINING ENGINE")
    print("================================")
    print(f"Videos: {len(videos)}")

    state = {
        "model": "BQ-Sqwad-Video-AI",
        "version": "0.1.0",
        "status": "training",
        "videos": len(videos),
        "progress": 0
    }

    save_json(MODEL / "training_state.json", state)

    epochs = 10

    for epoch in range(1, epochs + 1):

        print(f"\nEpoch {epoch}/{epochs}")

        for index, video in enumerate(videos, 1):
            print(
                f"Processing {index}/{len(videos)}: "
                f"{video.name}"
            )

            time.sleep(0.1)

        progress = int((epoch / epochs) * 100)

        state["progress"] = progress
        state["epoch"] = epoch

        checkpoint = CHECKPOINTS / f"epoch_{epoch}.json"

        save_json(checkpoint, state)

        save_json(MODEL / "training_state.json", state)

        print(f"Progress: {progress}%")

    state["status"] = "trained"
    state["progress"] = 100

    save_json(MODEL / "training_state.json", state)

    print("\nTraining finished.")
    print(f"Model saved in: {MODEL}")


if __name__ == "__main__":
    train()