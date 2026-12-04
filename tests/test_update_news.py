import base64
import json
import os
import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.modules.setdefault('feedparser', SimpleNamespace(parse=lambda *_a, **_k: None))
import media_bias  # noqa: E402
import update_news  # noqa: E402


def iso(hours_ago):
    return (datetime.now(timezone.utc) - timedelta(hours=hours_ago)).isoformat()


def lead(title, source, url, hours_ago=2, description=''):
    info = media_bias.lookup_outlet(source, url)
    return {
        'title': title, 'url': url, 'published_at': iso(hours_ago), 'source': info['publisher'],
        'domain': info['domain'], 'lean': info['lean'], 'rated': info['rated'], 'outlet_note': info['note'],
        'description': description, 'image_url': '', 'via': 'google',
    }


class FakeResponse:
    def __init__(self, status=200, content='{"ok": true}', finish='stop', headers=None, text=None):
        self.status_code = status
        self._content = content
        self._finish = finish
        self.headers = headers or {}
        self.text = text if text is not None else content

    def json(self):
        return {'choices': [{'finish_reason': self._finish, 'message': {'content': self._content}}]}


class ExtractJSONTests(unittest.TestCase):
    def test_fenced_json_and_trailing_text(self):
        self.assertEqual(update_news.extract_json('```json\n{"a": 1}\n```\nDone.'), {'a': 1})

    def test_reasoning_tags_are_ignored(self):
        self.assertEqual(update_news.extract_json('<think>{"x": 0}</think>{"a": 2}'), {'a': 2})

    def test_malformed_and_non_object_json_are_rejected(self):
        with self.assertRaisesRegex(ValueError, 'malformed or incomplete JSON'):
            update_news.extract_json('{"a": "b" "c": 1}')
        with self.assertRaisesRegex(ValueError, 'did not contain a JSON object'):
            update_news.extract_json('[1, 2]')


class MediaBiasTests(unittest.TestCase):
    def test_lookup_by_url_name_and_subdomain(self):
        self.assertEqual(media_bias.lookup_outlet('', 'https://www.foxnews.com/x')['lean'], 'Right')
        self.assertEqual(media_bias.lookup_outlet('The New York Times')['lean'], 'Lean Left')
        self.assertEqual(media_bias.lookup_outlet('', 'https://m.cnn.com/a')['lean'], 'Lean Left')
        self.assertEqual(media_bias.lookup_outlet('Reuters')['lean'], 'Center')

    def test_unknown_outlets_are_unrated_not_guessed(self):
        outlet = media_bias.lookup_outlet('Some Local Blog', 'https://localblog.example/p')
        self.assertEqual(outlet['lean'], 'Unrated')
        self.assertFalse(outlet['rated'])

    def test_enthusiast_sites_carry_a_note(self):
        outlet = media_bias.lookup_outlet('Teslarati', 'https://www.teslarati.com/post')
        self.assertEqual(outlet['lean'], 'Unrated')
        self.assertIn('Tesla', outlet['note'])

    def test_coverage_summary_counts_and_dominant_side(self):
        outlets = [media_bias.lookup_outlet(n) for n in ('CNN', 'The Guardian', 'NBC News', 'Reuters', 'Fox News')]
        summary = media_bias.coverage_summary(outlets)
        self.assertEqual(summary['outlet_count'], 5)
        self.assertEqual(summary['lean_counts']['Lean Left'], 3)
        self.assertEqual(summary['covered_most_by'], 'Left-leaning')
        self.assertEqual(summary['outlet_lean'], 'Balanced')  # left and right outlets both present

    def test_single_side_coverage_leans_that_way(self):
        outlets = [media_bias.lookup_outlet(n) for n in ('Fox News', 'Breitbart', 'New York Post')]
        summary = media_bias.coverage_summary(outlets)
        self.assertIn(summary['outlet_lean'], ('Right', 'Lean Right'))

    def test_duplicate_publishers_are_counted_once(self):
        outlets = [media_bias.lookup_outlet('CNN'), media_bias.lookup_outlet('', 'https://cnn.com/a')]
        self.assertEqual(media_bias.coverage_summary(outlets)['outlet_count'], 1)

    def test_all_unrated_is_reported_as_unrated(self):
        summary = media_bias.coverage_summary([media_bias.lookup_outlet('Nobody Gazette')])
        self.assertEqual(summary['outlet_lean'], 'Unrated')
        self.assertEqual(summary['covered_most_by'], '')


class DiscoveryTests(unittest.TestCase):
    def test_publisher_suffix_is_removed(self):
        self.assertEqual(update_news.strip_publisher_suffix('Tesla recalls cars - CNBC', 'CNBC'), 'Tesla recalls cars')

    def test_google_description_that_only_repeats_the_headline_is_dropped(self):
        self.assertEqual(update_news._clean_description('Tesla recalls cars', 'CNBC', 'Tesla recalls cars CNBC'), '')
        self.assertTrue(update_news._clean_description('Tesla recalls cars', 'CNBC', 'A longer real description of the recall that adds detail.'))

    def test_legacy_google_token_decodes_embedded_url(self):
        token = base64.urlsafe_b64encode(b'\x08\x13"\x20https://www.reuters.com/world/x-123\xd2\x01\x00').decode().rstrip('=')
        url = f'https://news.google.com/rss/articles/{token}?oc=5'
        self.assertEqual(update_news.decode_google_news_token(url), 'https://www.reuters.com/world/x-123')

    def test_opaque_google_token_returns_empty_without_network(self):
        token = base64.urlsafe_b64encode(os.urandom(40)).decode().rstrip('=')
        with patch.object(update_news.requests, 'get', side_effect=RuntimeError('offline')):
            self.assertEqual(update_news.resolve_google_news_url(f'https://news.google.com/rss/articles/{token}'), '')

    def test_google_news_pages_are_never_scraped_as_articles(self):
        with patch.object(update_news.requests, 'get') as get:
            result = update_news.fetch_article({'url': 'https://news.google.com/rss/articles/abc', 'title': 't'})
        get.assert_not_called()
        self.assertEqual(result['article_excerpt'], [])


class ClusteringTests(unittest.TestCase):
    def test_same_event_from_different_outlets_forms_one_cluster(self):
        leads = [
            lead('Tesla recalls 200,000 Cybertruck vehicles over brake software', 'CNN', 'https://cnn.com/a'),
            lead('Tesla recalls 200,000 Cybertruck vehicles over brake software issue', 'Fox News', 'https://foxnews.com/a'),
            lead('SpaceX launches Starship flight 12 from Texas', 'Reuters', 'https://reuters.com/b'),
        ]
        clusters = update_news.cluster_leads(leads)
        self.assertEqual(sorted(len(c['reports']) for c in clusters), [1, 2])

    def test_one_report_per_outlet_in_a_cluster(self):
        leads = [
            lead('Tesla recalls Cybertruck brake software', 'CNN', 'https://cnn.com/a'),
            lead('Tesla recalls Cybertruck brake software again', 'CNN', 'https://cnn.com/b'),
        ]
        clusters = update_news.cluster_leads(leads)
        self.assertEqual(len(clusters), 1)
        self.assertEqual(len(clusters[0]['reports']), 1)

    def test_broader_coverage_ranks_higher(self):
        wide = {'reports': [lead('A big thing happened', n, f'https://{d}/a') for n, d in
                            (('CNN', 'cnn.com'), ('Fox News', 'foxnews.com'), ('Reuters', 'reuters.com'))]}
        narrow = {'reports': [lead('A small thing happened', 'Reuters', 'https://reuters.com/z')]}
        self.assertGreater(update_news.cluster_priority(wide), update_news.cluster_priority(narrow))


class NvidiaClientTests(unittest.TestCase):
    def setUp(self):
        update_news.API_KEY = 'test-key'
        patch.object(update_news.time, 'sleep').start()
        self.addCleanup(patch.stopall)

    def test_success_returns_json_and_model(self):
        with patch.object(update_news.requests, 'post', return_value=FakeResponse(content='{"ok": 1}')):
            data, model = update_news.chat_json([{'role': 'user', 'content': 'x'}])
        self.assertEqual(data, {'ok': 1})
        self.assertEqual(model, update_news.MODEL)

    def test_unavailable_primary_model_falls_back(self):
        responses = [FakeResponse(status=404, text='model not found'), FakeResponse(content='{"ok": 2}')]
        with patch.object(update_news.requests, 'post', side_effect=responses) as post:
            data, model = update_news.chat_json([{'role': 'user', 'content': 'x'}])
        self.assertEqual(data, {'ok': 2})
        self.assertEqual(model, update_news.FALLBACK_MODEL)
        self.assertEqual(post.call_count, 2)

    def test_rejected_key_raises_immediately(self):
        with patch.object(update_news.requests, 'post', return_value=FakeResponse(status=401, text='unauthorized')) as post:
            with self.assertRaises(update_news.NvidiaError) as ctx:
                update_news.chat_json([{'role': 'user', 'content': 'x'}])
        self.assertEqual(ctx.exception.kind, 'auth')
        self.assertEqual(post.call_count, 1)

    def test_unsupported_reasoning_parameter_is_retried_without_it(self):
        responses = [FakeResponse(status=400, text='unknown field reasoning_effort'), FakeResponse(content='{"ok": 3}')]
        with patch.object(update_news.requests, 'post', side_effect=responses) as post:
            data, _model = update_news.chat_json([{'role': 'user', 'content': 'x'}])
        self.assertEqual(data, {'ok': 3})
        self.assertNotIn('reasoning_effort', post.call_args.kwargs['json'])

    def test_empty_body_after_length_stop_retries_with_reasoning_off(self):
        responses = [FakeResponse(content='', finish='length'), FakeResponse(content='{"ok": 4}')]
        with patch.object(update_news.requests, 'post', side_effect=responses) as post:
            data, _model = update_news.chat_json([{'role': 'user', 'content': 'x'}])
        self.assertEqual(data, {'ok': 4})
        self.assertEqual(post.call_args.kwargs['json']['reasoning_effort'], 'none')

    def test_timeouts_and_server_errors_are_retried_then_fall_back(self):
        update_news.NVIDIA_ATTEMPTS = 2
        self.addCleanup(setattr, update_news, 'NVIDIA_ATTEMPTS', 3)
        timeout = update_news.requests.Timeout('slow')
        responses = [timeout, FakeResponse(status=503, text='busy'), FakeResponse(content='{"ok": 5}')]
        with patch.object(update_news.requests, 'post', side_effect=responses):
            data, model = update_news.chat_json([{'role': 'user', 'content': 'x'}])
        self.assertEqual(data, {'ok': 5})
        self.assertEqual(model, update_news.FALLBACK_MODEL)


def sample_cluster():
    reports = [
        lead('Tesla recalls Cybertruck over brake software', 'CNN', 'https://cnn.com/a', description='CNN says the recall covers 200,000 trucks.'),
        lead('Tesla recalls Cybertruck over brake software', 'Fox News', 'https://foxnews.com/a'),
        lead('Tesla issues Cybertruck brake update', 'Reuters', 'https://reuters.com/a'),
    ]
    return {'reports': reports, 'primary': reports[0]}


class AnalysisTests(unittest.TestCase):
    def test_normalisation_clamps_values_and_drops_invented_phrases(self):
        cluster = sample_cluster()
        raw = {
            'title': 'Tesla recalls Cybertruck', 'summary': 'A recall.', 'category': 'Tesla', 'importance_score': 900,
            'sections': [{'heading': 'What happened', 'paragraphs': ['Para one.']}, 'junk'],
            'bias': {
                'overall_lean': 'Lean Left', 'tone_toward_musk': 'Critical', 'confidence': 'High',
                'framing_note': 'Differences.',
                'loaded_language': ['Tesla recalls Cybertruck', 'this phrase was never supplied'],
                'outlet_framing': [
                    {'publisher': 'CNN', 'tone': 'Critical', 'note': 'Leads with the recall.'},
                    {'publisher': 'Made Up Outlet', 'tone': 'Favorable', 'note': 'nope'},
                ],
            },
        }
        result = update_news.normalize_analysis(raw, cluster)
        self.assertEqual(result['importance_score'], 100)
        self.assertEqual(result['bias']['loaded_language'], ['Tesla recalls Cybertruck'])
        self.assertEqual([f['publisher'] for f in result['bias']['outlet_framing']], ['CNN'])
        self.assertEqual(len(result['sections']), 1)

    def test_invalid_enums_fall_back_to_safe_values(self):
        result = update_news.normalize_analysis({'bias': {'overall_lean': 'Extreme', 'tone_toward_musk': 'Angry'}, 'category': 'Cars'}, sample_cluster())
        self.assertEqual(result['bias']['overall_lean'], '')
        self.assertEqual(result['bias']['tone_toward_musk'], '')
        self.assertEqual(result['category'], '')

    def test_build_package_combines_ai_text_with_deterministic_coverage(self):
        cluster = sample_cluster()
        analysis = update_news.normalize_analysis({
            'title': 'Tesla recalls Cybertruck', 'summary': 'S', 'importance_score': 70,
            'bias': {'overall_lean': 'Center', 'tone_toward_musk': 'Neutral', 'confidence': 'Medium'},
        }, cluster)
        package = update_news.build_package(cluster, analysis, 'ai', 'model-x')
        self.assertEqual(package['coverage']['outlet_count'], 3)
        self.assertEqual(package['coverage']['lean_counts']['Right'], 1)
        self.assertEqual(package['bias']['overall_lean'], 'Center')
        self.assertEqual(package['bias']['lean_basis'], 'ai')
        self.assertEqual(package['confidence'], 'Corroborated')
        self.assertTrue(package['coverage']['headline'])
        self.assertEqual(len(package['sources']), 3)

    def test_fallback_package_still_has_a_complete_card(self):
        cluster = sample_cluster()
        package = update_news.build_package(cluster, update_news.deterministic_analysis(cluster), 'outlet-ratings')
        self.assertEqual(package['bias']['method'], 'outlet-ratings')
        self.assertEqual(package['bias']['lean_basis'], 'outlet-ratings')
        self.assertTrue(package['title'] and package['summary'])
        self.assertEqual(package['bias']['tone_toward_musk'], 'Not assessed')
        self.assertTrue(package['key_points'])

    def test_failed_ai_does_not_block_publishing(self):
        update_news.API_KEY = 'k'
        with patch.object(update_news, 'request_analysis', side_effect=update_news.NvidiaError('server', 'down')):
            results = update_news.analyse_clusters([sample_cluster()])
        self.assertEqual(results[0][1], 'outlet-ratings')

    def test_rejected_key_fails_the_run_loudly(self):
        with patch.object(update_news, 'request_analysis', side_effect=update_news.NvidiaError('auth', 'bad key')):
            with self.assertRaisesRegex(RuntimeError, 'rejected the API key'):
                update_news.analyse_clusters([sample_cluster()])


class ArchiveTests(unittest.TestCase):
    def test_headliner_is_first_and_ranking_prefers_fresh_wide_coverage(self):
        old_big = {'id': 'a' * 16, 'title': 'Old', 'published_at': iso(24 * 20), 'importance_score': 95, 'coverage': {'outlet_count': 10}}
        fresh = {'id': 'b' * 16, 'title': 'Fresh', 'published_at': iso(3), 'importance_score': 60, 'coverage': {'outlet_count': 6}}
        ordered = update_news.order_stories([old_big, fresh])
        self.assertEqual(ordered[0]['id'], 'b' * 16)

    def test_old_stories_cannot_headline_while_a_fresh_one_exists(self):
        stale = {'id': 'c' * 16, 'title': 'Stale', 'published_at': iso(24 * 30), 'importance_score': 100, 'coverage': {'outlet_count': 15}}
        fresh = {'id': 'd' * 16, 'title': 'Fresh', 'published_at': iso(30), 'importance_score': 20, 'coverage': {'outlet_count': 1}}
        self.assertEqual(update_news.order_stories([stale, fresh])[0]['id'], 'd' * 16)

    def test_existing_story_matches_by_url_even_when_the_title_changes(self):
        package = {'title': 'Rewritten headline', 'url': 'https://x.com/1', 'sources': [{'url': 'https://x.com/1'}]}
        existing = [{'id': 'e' * 16, 'title': 'Original headline', 'url': 'https://x.com/1', 'sources': []}]
        self.assertEqual(update_news.find_existing_match(package, existing)['id'], 'e' * 16)


class ReuseTests(unittest.TestCase):
    def test_recent_ai_story_is_reused_unless_coverage_grew_a_lot(self):
        cluster = sample_cluster()
        story = {'analysis_method': 'ai', 'updated_at': iso(5), 'coverage': {'outlet_count': 3}, 'sources': []}
        self.assertTrue(update_news.should_reuse(story, cluster))
        story['coverage']['outlet_count'] = 0
        self.assertFalse(update_news.should_reuse(story, cluster))  # 3 new outlets since analysis

    def test_stale_or_fallback_stories_are_reanalysed(self):
        cluster = sample_cluster()
        self.assertFalse(update_news.should_reuse({'analysis_method': 'ai', 'updated_at': iso(30), 'coverage': {'outlet_count': 3}}, cluster))
        self.assertFalse(update_news.should_reuse({'analysis_method': 'outlet-ratings', 'updated_at': iso(1), 'coverage': {'outlet_count': 3}}, cluster))

    def test_cluster_matches_archived_story_by_url(self):
        cluster = sample_cluster()
        existing = [{'id': 'f' * 16, 'title': 'Different title', 'url': 'https://cnn.com/a', 'sources': []}]
        self.assertEqual(update_news.existing_for_cluster(cluster, existing)['id'], 'f' * 16)


class ScheduleGuardTests(unittest.TestCase):
    ET = ZoneInfo('America/New_York')

    def test_edition_slots_cover_midnight_and_noon_windows(self):
        self.assertEqual(update_news.edition_slot(datetime(2026, 12, 4, 0, 17, tzinfo=self.ET)), '2026-12-04-00')
        self.assertEqual(update_news.edition_slot(datetime(2026, 12, 4, 13, 5, tzinfo=self.ET)), '2026-12-04-12')
        self.assertEqual(update_news.edition_slot(datetime(2026, 12, 4, 7, 0, tzinfo=self.ET)), '')

    def test_delayed_cron_inside_window_still_runs_once(self):
        late = datetime(2026, 12, 4, 1, 40, tzinfo=self.ET)
        self.assertEqual(update_news.should_skip_run('schedule', '', late, []), '')
        self.assertIn('already published', update_news.should_skip_run('schedule', '', late, ['2026-12-04-00']))

    def test_dst_extra_cron_ticks_outside_the_window_are_skipped(self):
        # 04:17 UTC in December is 23:17 the previous evening in New York.
        tick = datetime(2026, 12, 4, 4, 17, tzinfo=timezone.utc).astimezone(self.ET)
        self.assertIn('outside', update_news.should_skip_run('schedule', '', tick, []))

    def test_manual_runs_are_never_skipped_but_worker_cron_is_guarded(self):
        noon = datetime(2026, 12, 4, 12, 3, tzinfo=self.ET)
        self.assertEqual(update_news.should_skip_run('workflow_dispatch', 'owner-console', noon, ['2026-12-04-12']), '')
        self.assertIn('already published', update_news.should_skip_run('workflow_dispatch', 'worker-cron', noon, ['2026-12-04-12']))


class CheckApiTests(unittest.TestCase):
    def test_missing_key_fails_the_check(self):
        update_news.API_KEY = ''
        self.assertEqual(update_news.check_api(), 1)

    def test_rejected_key_fails_the_check(self):
        update_news.API_KEY = 'bad'
        with patch.object(update_news.requests, 'post', return_value=FakeResponse(status=401, text='no')):
            self.assertEqual(update_news.check_api(), 1)

    def test_unavailable_models_warn_but_do_not_block_publishing(self):
        update_news.API_KEY = 'ok'
        with patch.object(update_news.requests, 'post', return_value=FakeResponse(status=503, text='busy')):
            self.assertEqual(update_news.check_api(), 0)


class EndToEndTests(unittest.TestCase):
    def test_index_entry_is_slim_but_keeps_bias_and_coverage(self):
        cluster = sample_cluster()
        package = update_news.build_package(cluster, update_news.deterministic_analysis(cluster), 'outlet-ratings')
        package['article_path'] = 'data/articles/' + package['id'] + '.json'
        entry = update_news._index_entry(package)
        self.assertIn('coverage', entry)
        self.assertIn('bias', entry)
        self.assertNotIn('sections', entry)
        self.assertEqual(json.loads(json.dumps(entry))['id'], package['id'])


if __name__ == '__main__':
    unittest.main()
