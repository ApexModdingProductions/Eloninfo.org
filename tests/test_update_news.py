import os
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
# feedparser is installed in GitHub Actions from requirements.txt. The tests below
# exercise pure parsing and batching logic, so provide a tiny import stub locally.
sys.modules.setdefault('feedparser', SimpleNamespace(parse=lambda *_args, **_kwargs: None))
import update_news  # noqa: E402


class FakeResponse:
    def __init__(self, content, finish_reason='stop'):
        self._content = content
        self._finish_reason = finish_reason

    def raise_for_status(self):
        return None

    def json(self):
        return {
            'choices': [{
                'finish_reason': self._finish_reason,
                'message': {'content': self._content},
            }]
        }


class ExtractJSONTests(unittest.TestCase):
    def test_extracts_fenced_json_and_ignores_trailing_text(self):
        parsed = update_news.extract_json('```json\n{"stories": []}\n```\nDone.')
        self.assertEqual(parsed, {'stories': []})

    def test_malformed_json_raises_a_clear_value_error(self):
        with self.assertRaisesRegex(ValueError, 'malformed or incomplete JSON'):
            update_news.extract_json('{"stories": [{"title": "missing comma" "summary": "x"}]}')

    def test_empty_or_non_object_json_is_rejected(self):
        with self.assertRaises(ValueError):
            update_news.extract_json('')
        with self.assertRaisesRegex(ValueError, 'did not contain a JSON object'):
            update_news.extract_json('[1, 2, 3]')


class AIRecoveryTests(unittest.TestCase):
    def test_malformed_first_response_gets_one_repair_attempt(self):
        update_news.API_KEY = 'test-key'
        responses = [
            FakeResponse('{"stories": [{"title": "Missing comma" "summary": "x"}]}'),
            FakeResponse('{"stories": []}'),
        ]
        with patch.object(update_news.requests, 'post', side_effect=responses) as post:
            result = update_news._request_packages([{'candidate_id': 'a1', 'title': 'Example'}])
        self.assertEqual(result, {'stories': []})
        self.assertEqual(post.call_count, 2)

    def test_truncated_output_is_marked_for_batch_split(self):
        update_news.API_KEY = 'test-key'
        with patch.object(update_news.requests, 'post', return_value=FakeResponse('{', 'length')):
            with self.assertRaises(update_news.AIResponseFormatError):
                update_news._request_packages([{'candidate_id': 'a1'}])

    def test_candidates_are_processed_sequentially(self):
        candidates = [
            {'candidate_id': 'a1', 'title': 'Story one', 'url': 'https://one.example/a'},
            {'candidate_id': 'a2', 'title': 'Story two', 'url': 'https://two.example/b'},
        ]
        calls = []

        def fake_request(batch):
            calls.append([item['candidate_id'] for item in batch])
            if len(batch) > 1:
                raise update_news.AIResponseFormatError('bad JSON')
            return {'stories': []}

        with patch.object(update_news, 'API_KEY', 'test-key'), \
             patch.dict(os.environ, {'AI_BATCH_SIZE': '2'}), \
             patch.object(update_news, '_request_packages', side_effect=fake_request):
            packages = update_news.make_packages(candidates)
        self.assertEqual(packages, [])
        self.assertEqual(calls, [['a1'], ['a2']])


class StoryClusteringTests(unittest.TestCase):
    def test_related_publisher_headlines_are_attached_to_one_story_assignment(self):
        leads = [
            {
                'title': 'FCC approves SpaceX orbital AI data center satellite network',
                'url': 'https://publisher-one.example/story', 'source': 'Publisher One',
                'published_at': '2026-12-03T10:00:00+00:00', 'description': ''
            },
            {
                'title': 'Regulators approve SpaceX AI data-center satellite network plan',
                'url': 'https://publisher-two.example/story', 'source': 'Publisher Two',
                'published_at': '2026-12-03T11:00:00+00:00', 'description': ''
            },
            {
                'title': 'Tesla quarterly vehicle deliveries increase',
                'url': 'https://publisher-three.example/story', 'source': 'Publisher Three',
                'published_at': '2026-12-03T12:00:00+00:00', 'description': ''
            },
        ]
        clusters = update_news.cluster_related_leads(leads)
        self.assertEqual(len(clusters), 2)
        self.assertEqual(len(clusters[0]['related_reports']), 1)
        self.assertEqual(clusters[0]['related_reports'][0]['source'], 'Publisher Two')

    def test_story_package_can_use_multiple_supplied_publishers_for_corroboration(self):
        main_url = 'https://publisher-one.example/story'
        related_url = 'https://publisher-two.example/story'
        candidate = {
            'candidate_id': 'abc123', 'title': 'SpaceX satellite approval', 'url': main_url,
            'source': 'Publisher One', 'published_at': '2026-12-03T10:00:00+00:00',
            'related_reports': [{'url': related_url, 'source': 'Publisher Two', 'title': 'Related approval report', 'image_url': 'https://publisher-two.example/image.jpg'}]
        }
        paragraphs = [' '.join(['Substantive reporting detail'] * 105) for _ in range(6)]
        story = {
            'candidate_id': 'abc123', 'title': 'SpaceX satellite approval', 'dek': 'A detailed report.',
            'summary': 'A summary of the sourced development.', 'category': 'SpaceX', 'confidence': 'Corroborated',
            'source_urls': [main_url, related_url], 'image_url': 'https://publisher-two.example/image.jpg',
            'sections': [{'heading': f'Section {i}', 'paragraphs': [paragraphs[i - 1]]} for i in range(1, 7)]
        }
        with patch.object(update_news, 'API_KEY', 'test-key'), \
             patch.dict(os.environ, {'NEWSROOM_MAX_SECONDS': '60'}), \
             patch.object(update_news, '_request_packages', return_value={'stories': [story]}):
            packages = update_news.make_packages([candidate])
        self.assertEqual(len(packages), 1)
        self.assertEqual(len(packages[0]['sources']), 2)
        self.assertEqual(packages[0]['confidence'], 'Corroborated')
        self.assertEqual(packages[0]['image_url'], 'https://publisher-two.example/image.jpg')


class EditorialTargetTests(unittest.TestCase):
    def test_front_page_target_is_one_lead_plus_six_supporting_cards(self):
        self.assertEqual(update_news.MIN_FRONT_PAGE_STORIES, 7)

    def test_long_form_minimum_is_substantial(self):
        self.assertGreaterEqual(update_news.MIN_ARTICLE_WORDS, 1200)


class ImageQualityTests(unittest.TestCase):
    def test_guardian_thumbnail_urls_are_upgraded(self):
        url = "https://i.guim.co.uk/img/media/x/master/123.jpg?width=140&quality=85&auto=format&fit=max&s=abc"
        upgraded = update_news.upgrade_image_url(url)
        self.assertIn("width=1600", upgraded)
        self.assertIn("quality=88", upgraded)
        self.assertIn("s=abc", upgraded)

    def test_unknown_image_hosts_are_not_given_guessed_query_parameters(self):
        url = "https://cdn.example/photo.jpg?token=123"
        self.assertEqual(update_news.upgrade_image_url(url), url)

    def test_srcset_chooses_the_largest_advertised_candidate(self):
        parser = update_news.PageParser("https://publisher.example/article")
        parser.feed('<picture><source srcset="/small.jpg 320w, /large.jpg 1600w"><img src="/tiny.jpg"></picture>')
        ordered = sorted(parser.image_candidates, key=lambda pair: pair[0], reverse=True)
        self.assertTrue(ordered[0][1].endswith("/large.jpg"))

    def test_cached_photo_is_local_webp_and_preserves_sufficient_resolution(self):
        from PIL import Image
        from io import BytesIO
        import tempfile
        image_buffer = BytesIO()
        Image.new("RGB", (1200, 800), (40, 80, 120)).save(image_buffer, format="JPEG")
        payload = image_buffer.getvalue()

        class FakeStreamResponse:
            headers = {"Content-Type": "image/jpeg", "Content-Length": str(len(payload))}
            def raise_for_status(self):
                return None
            def iter_content(self, chunk_size=65536):
                yield payload

        with tempfile.TemporaryDirectory() as tmp:
            old_root = update_news.ROOT
            old_public = update_news.PUBLIC_DIR
            old_dir = update_news.NEWS_IMAGE_DIR
            try:
                update_news.ROOT = tmp
                update_news.PUBLIC_DIR = os.path.join(tmp, "public")
                update_news.NEWS_IMAGE_DIR = os.path.join(update_news.PUBLIC_DIR, "assets", "news")
                with patch.object(update_news.requests, "get", return_value=FakeStreamResponse()):
                    relative = update_news.cache_image_asset("https://cdn.example/photo.jpg?width=140", "abcdef1234567890")
                self.assertEqual(relative, "assets/news/abcdef1234567890.webp")
                with Image.open(os.path.join(update_news.PUBLIC_DIR, relative)) as cached:
                    self.assertEqual(cached.size, (1200, 800))
                    self.assertEqual(cached.format, "WEBP")
            finally:
                update_news.ROOT = old_root
                update_news.PUBLIC_DIR = old_public
                update_news.NEWS_IMAGE_DIR = old_dir



if __name__ == '__main__':
    unittest.main()
