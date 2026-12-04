import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"


class CleanRepositoryLayoutTests(unittest.TestCase):
    def test_public_pages_are_in_the_pages_output_directory(self):
        for name in ("index.html", "article.html", "archive.html", "owner-console.html"):
            self.assertTrue((PUBLIC / name).is_file(), name)

    def test_private_worker_code_is_not_inside_public_output(self):
        self.assertTrue((ROOT / "backend/cloudflare/src/index.js").is_file())
        self.assertFalse((PUBLIC / "backend").exists())
        self.assertFalse((PUBLIC / "scripts").exists())

    def test_no_legacy_settings_page_or_root_wrangler_config(self):
        self.assertFalse((PUBLIC / "settings.html").exists())
        self.assertFalse((ROOT / "wrangler.toml").exists())

    def test_public_navigation_has_no_settings_or_owner_link(self):
        html = (PUBLIC / "index.html").read_text(encoding="utf-8").lower()
        self.assertNotIn('href="settings.html"', html)
        self.assertNotIn('href="owner-console.html"', html)
        self.assertIn('href="archive.html"', html)

    def test_clean_start_has_no_old_stories(self):
        data = json.loads((PUBLIC / "data/news.json").read_text(encoding="utf-8"))
        self.assertEqual(data["stories"], [])
        self.assertEqual(data["front_page_minimum"], 7)

    def test_worker_config_points_to_real_worker_entrypoint_and_existing_kv(self):
        config = (ROOT / "backend/cloudflare/wrangler.toml").read_text(encoding="utf-8")
        self.assertIn('main = "src/index.js"', config)
        self.assertIn('id = "d2cb056fc446404c80033842c730887b"', config)
        self.assertTrue((ROOT / "backend/cloudflare/src/index.js").is_file())


if __name__ == "__main__":
    unittest.main()
