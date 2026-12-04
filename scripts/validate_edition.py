#!/usr/bin/env python3
"""Validate the published edition before the workflow commits it.

Exits non-zero only when publishing would break the site: no index, zero stories, or
stories whose article files are missing. Softer problems are reported as warnings.
"""
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
MINIMUM = 7


def main():
    index_path = PUBLIC / "data" / "news.json"
    if not index_path.is_file():
        print("::error::The newsroom did not create public/data/news.json")
        return 1
    try:
        data = json.loads(index_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        print(f"::error::public/data/news.json is not valid JSON: {exc}")
        return 1
    stories = data.get("stories") if isinstance(data, dict) else None
    if not isinstance(stories, list) or not stories:
        print("::error::The edition contains zero stories. Refusing to publish a blank front page.")
        return 1

    missing = [s["article_path"] for s in stories if s.get("article_path") and not (PUBLIC / s["article_path"]).is_file()]
    if missing:
        print("::error::Missing article JSON files: " + ", ".join(missing[:10]))
        return 1

    with_bias = sum(1 for s in stories if isinstance(s.get("bias"), dict) and isinstance(s.get("coverage"), dict))
    ai_status = data.get("ai_status", "unknown")
    if len(stories) < MINIMUM:
        print(f"::warning::Only {len(stories)} stories are available; the target is a headliner plus at least six cards.")
    if ai_status != "ok":
        print(f"::warning::AI bias analysis status is '{ai_status}'. Affected cards show outlet-rating bias only.")

    lead = stories[0]
    print(f"Validated {len(stories)} stories ({with_bias} with bias data). Headliner: {lead.get('title', '(untitled)')}")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as handle:
            handle.write(
                "## Musk Signal edition\n\n"
                f"- Stories in archive: **{len(stories)}**\n"
                f"- New stories this run: **{data.get('new_packages_this_run', 0)}**\n"
                f"- AI bias analysis: **{ai_status}** ({data.get('ai_stories_this_run', 0)} analysed by AI)\n"
                f"- Headliner: **{lead.get('title', '(untitled)')}**\n"
            )
    return 0


if __name__ == "__main__":
    sys.exit(main())
