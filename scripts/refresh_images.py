#!/usr/bin/env python3
"""Refresh and locally cache images for already-published Musk Signal stories.

This workflow does not call NVIDIA or generate new stories. It only upgrades
publisher thumbnail URLs, fetches/optimizes images, and updates image metadata.
"""
import argparse
import json
import os
import sys
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import update_news  # noqa: E402


def main():
    parser = argparse.ArgumentParser(description="Refresh images in the existing Musk Signal archive.")
    parser.add_argument("--max-stories", type=int, default=int(os.getenv("MAX_IMAGE_ENRICH_STORIES", "12")))
    args = parser.parse_args()
    limit = max(1, min(args.max_stories, 50))

    try:
        with open(update_news.OUT, "r", encoding="utf-8") as handle:
            index = json.load(handle)
    except (FileNotFoundError, json.JSONDecodeError) as exc:
        raise SystemExit(f"Could not read data/news.json: {exc}")

    stories = index.get("stories", []) if isinstance(index, dict) else []
    if not stories:
        print("No published stories are available for image refresh.")
        return

    before = {str(item.get("id")): str(item.get("image_url") or "") for item in stories}
    print(f"Refreshing images for up to {limit} of {len(stories)} published stories.")
    stories = update_news.enrich_story_images(stories, limit)
    index["stories"] = stories
    index["images_refreshed_at"] = datetime.now(timezone.utc).isoformat()

    local_count = sum(
        1 for item in stories
        if str(item.get("image_url", "")).startswith("assets/news/")
        and os.path.isfile(os.path.join(update_news.PUBLIC_DIR, str(item["image_url"]).replace("/", os.sep)))
    )
    changed = sum(1 for item in stories if before.get(str(item.get("id"))) != str(item.get("image_url") or ""))

    os.makedirs(os.path.dirname(update_news.OUT), exist_ok=True)
    with open(update_news.OUT, "w", encoding="utf-8") as handle:
        json.dump(index, handle, ensure_ascii=False, indent=2)
        handle.write("\n")

    print(f"Image refresh finished: {changed} story image references updated; {local_count} stories have local WebP assets.")
    print("Stories without a suitable publisher photo will use the site's category-specific editorial artwork.")


if __name__ == "__main__":
    main()
